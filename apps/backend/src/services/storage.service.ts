import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import { getFirebaseApp, isFirebaseConfigured } from './firebase.service';

export type MediaFolder = 'thumbnails' | 'videos' | 'pdfs' | 'notifications';

/** Folders whose objects may be shown without authentication (course art, push images). */
const PUBLIC_FOLDERS: ReadonlySet<string> = new Set(['thumbnails', 'notifications']);
const ALL_FOLDERS: ReadonlySet<string> = new Set([
  'thumbnails',
  'videos',
  'pdfs',
  'notifications',
  'users',
]);

export const LOCAL_UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

export function isFirebaseStorageEnabled(): boolean {
  return isFirebaseConfigured() && Boolean(env.FIREBASE_STORAGE_BUCKET);
}

function assertStorageAvailable(): void {
  if (!isFirebaseStorageEnabled() && env.NODE_ENV === 'production') {
    throw new AppError(
      'Firebase Storage is not configured on the server.',
      500,
      'STORAGE_NOT_CONFIGURED',
    );
  }
}

function bucket() {
  return getStorage(getFirebaseApp()).bucket(env.FIREBASE_STORAGE_BUCKET);
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 90);
}

function buildFileKey(folder: MediaFolder, fileName: string): string {
  const ext = sanitizeFilename(path.extname(fileName)).slice(0, 12);
  const safeBase = sanitizeFilename(path.basename(fileName, path.extname(fileName)));
  return `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeBase}${ext}`;
}

/** Rejects traversal, absolute paths and unknown top-level folders. */
export function normalizeMediaKey(rawKey: string): string {
  const key = rawKey.trim().replace(/^\/+/, '');
  if (
    !key ||
    key.length > 400 ||
    key.includes('..') ||
    key.includes('\\') ||
    key.includes('\0')
  ) {
    throw new AppError('Invalid media key.', 400, 'INVALID_MEDIA_KEY');
  }
  const folder = key.split('/')[0] ?? '';
  if (!ALL_FOLDERS.has(folder)) {
    throw new AppError('Invalid media key.', 400, 'INVALID_MEDIA_KEY');
  }
  return key;
}

export function isPublicMediaKey(key: string): boolean {
  return PUBLIC_FOLDERS.has(key.split('/')[0] ?? '');
}

export function resolvePublicBaseUrl(): string {
  const configured =
    env.PUBLIC_BASE_URL ??
    process.env.RENDER_EXTERNAL_URL ??
    `http://localhost:${env.PORT}`;
  return configured.replace(/\/$/, '');
}

/**
 * Stable URL for public folders. In Firebase mode it hits a backend redirect
 * that issues a fresh signed URL (so links never expire in the database).
 */
export function resolveMediaUrl(fileKey: string): string {
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(fileKey)) {
    return fileKey.replace(
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i,
      resolvePublicBaseUrl(),
    );
  }
  if (/^https?:\/\//.test(fileKey)) return fileKey;
  if (isFirebaseStorageEnabled()) {
    return `${resolvePublicBaseUrl()}/api/v1/media/public/${fileKey}`;
  }
  return `${resolvePublicBaseUrl()}/uploads/${fileKey}`;
}

/** Extracts our object key from a stored URL produced by resolveMediaUrl. */
export function extractMediaKey(urlOrKey?: string): string | null {
  if (!urlOrKey) return null;
  const value = urlOrKey.trim();
  if (!value) return null;
  if (!/^https?:\/\//.test(value)) return value.replace(/^\/+/, '');
  const markers = ['/api/v1/media/public/', '/uploads/'];
  for (const marker of markers) {
    const idx = value.indexOf(marker);
    if (idx >= 0) {
      return decodeURIComponent(value.slice(idx + marker.length).split('?')[0] ?? '');
    }
  }
  return null;
}

export async function createPresignedUpload(params: {
  folder: MediaFolder;
  fileName: string;
  contentType: string;
}): Promise<{
  mode: 'firebase' | 'local';
  uploadUrl: string;
  fileKey: string;
  publicUrl: string;
}> {
  assertStorageAvailable();
  const fileKey = buildFileKey(params.folder, params.fileName);
  const publicUrl = isPublicMediaKey(fileKey) ? resolveMediaUrl(fileKey) : '';

  if (isFirebaseStorageEnabled()) {
    const [uploadUrl] = await bucket()
      .file(fileKey)
      .getSignedUrl({
        version: 'v4',
        action: 'write',
        expires: Date.now() + 60 * 60 * 1000,
        contentType: params.contentType,
      });
    return { mode: 'firebase', uploadUrl, fileKey, publicUrl };
  }

  return {
    mode: 'local',
    uploadUrl: `${resolvePublicBaseUrl()}/api/v1/admin/storage/upload`,
    fileKey,
    publicUrl,
  };
}

export async function uploadBufferToObjectStore(params: {
  folder: MediaFolder;
  fileName: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{ fileKey: string; publicUrl: string; sizeBytes: number }> {
  assertStorageAvailable();
  const fileKey = buildFileKey(params.folder, params.fileName);
  const publicUrl = isPublicMediaKey(fileKey) ? resolveMediaUrl(fileKey) : '';

  if (isFirebaseStorageEnabled()) {
    await bucket()
      .file(fileKey)
      .save(params.buffer, {
        resumable: params.buffer.byteLength > 8 * 1024 * 1024,
        contentType: params.contentType,
        metadata: { cacheControl: 'private, max-age=31536000, immutable' },
      });
    return { fileKey, publicUrl, sizeBytes: params.buffer.byteLength };
  }

  const fullPath = path.join(LOCAL_UPLOADS_ROOT, fileKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);
  return { fileKey, publicUrl, sizeBytes: params.buffer.byteLength };
}

interface MediaStreamTokenPayload {
  key: string;
  sub: string;
  type: 'media';
}

function mediaSecret(): string {
  return `${env.JWT_ACCESS_SECRET ?? 'dev-only-access-secret-change-in-env'}:media`;
}

interface SignedUrlCacheEntry {
  url: string;
  expiresAt: Date;
  cacheUntilMs: number;
}

const signedReadUrlCache = new Map<string, SignedUrlCacheEntry>();

function pruneSignedUrlCache(): void {
  if (signedReadUrlCache.size < 400) return;
  const now = Date.now();
  for (const [k, v] of signedReadUrlCache.entries()) {
    if (now >= v.cacheUntilMs) {
      signedReadUrlCache.delete(k);
    }
  }
}

/**
 * Short-lived read URL for a private object.
 * Firebase: V4 signed GCS URL (cached up to 15m so ExoPlayer disk cache stays warm).
 * Local dev: signed backend stream URL bound to the requesting user.
 */
export async function getSignedReadUrl(
  rawKey: string,
  userId: string,
  ttlSeconds = env.MEDIA_URL_TTL_SECONDS,
): Promise<{ url: string; expiresAt: Date }> {
  assertStorageAvailable();
  const key = normalizeMediaKey(rawKey);
  const now = Date.now();
  const expiresAt = new Date(now + ttlSeconds * 1000);

  if (isFirebaseStorageEnabled()) {
    const cacheKey = `${key}:${ttlSeconds}`;
    const cached = signedReadUrlCache.get(cacheKey);
    if (cached && now < cached.cacheUntilMs) {
      return { url: cached.url, expiresAt: cached.expiresAt };
    }

    const [url] = await bucket().file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
    });
    const reuseWindowMs = Math.min(ttlSeconds * 500, 45 * 60 * 1000);
    pruneSignedUrlCache();
    signedReadUrlCache.set(cacheKey, {
      url,
      expiresAt,
      cacheUntilMs: now + Math.max(30_000, reuseWindowMs),
    });
    return { url, expiresAt };
  }

  const token = jwt.sign(
    { key, sub: userId, type: 'media' } satisfies MediaStreamTokenPayload,
    mediaSecret(),
    { expiresIn: ttlSeconds },
  );
  return {
    url: `${resolvePublicBaseUrl()}/api/v1/media/stream?token=${encodeURIComponent(token)}`,
    expiresAt,
  };
}

export function verifyMediaStreamToken(token: string): MediaStreamTokenPayload {
  try {
    const decoded = jwt.verify(token, mediaSecret()) as MediaStreamTokenPayload;
    if (decoded.type !== 'media' || !decoded.key) throw new Error('bad type');
    return { ...decoded, key: normalizeMediaKey(decoded.key) };
  } catch {
    throw new AppError('Media link expired or invalid.', 401, 'INVALID_MEDIA_TOKEN');
  }
}

export function resolveLocalMediaPath(key: string): string {
  const fullPath = path.resolve(LOCAL_UPLOADS_ROOT, normalizeMediaKey(key));
  if (!fullPath.startsWith(`${LOCAL_UPLOADS_ROOT}${path.sep}`)) {
    throw new AppError('Invalid media key.', 400, 'INVALID_MEDIA_KEY');
  }
  return fullPath;
}

export async function deleteMediaObject(rawKey?: string): Promise<void> {
  const key = extractMediaKey(rawKey);
  if (!key) return;
  try {
    const safeKey = normalizeMediaKey(key);
    if (isFirebaseStorageEnabled()) {
      await bucket().file(safeKey).delete({ ignoreNotFound: true });
      return;
    }
    await fs.rm(resolveLocalMediaPath(safeKey), { force: true });
  } catch {
    // Deletion is best-effort; DB references are already removed.
  }
}

function buildStagingChunkKey(stagingPrefix: string, chunkIndex: number): string {
  const safePrefix = stagingPrefix.replace(/[^a-zA-Z0-9/_-]/g, '_').replace(/^\/+|\/+$/g, '');
  return `${safePrefix}/part_${String(chunkIndex).padStart(6, '0')}`;
}

export async function saveStagingChunkBuffer(params: {
  stagingPrefix: string;
  chunkIndex: number;
  buffer: Buffer;
}): Promise<string> {
  assertStorageAvailable();
  const key = buildStagingChunkKey(params.stagingPrefix, params.chunkIndex);

  if (isFirebaseStorageEnabled()) {
    await bucket().file(key).save(params.buffer, {
      resumable: false,
      contentType: 'application/octet-stream',
    });
    return key;
  }

  const fullPath = path.resolve(LOCAL_UPLOADS_ROOT, key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);
  return key;
}

export async function listStagingChunkIndices(stagingPrefix: string): Promise<number[]> {
  assertStorageAvailable();
  const safePrefix = stagingPrefix.replace(/[^a-zA-Z0-9/_-]/g, '_').replace(/^\/+|\/+$/g, '');
  const prefixWithSlash = `${safePrefix}/part_`;

  if (isFirebaseStorageEnabled()) {
    const [files] = await bucket().getFiles({ prefix: prefixWithSlash });
    const indices: number[] = [];
    for (const f of files) {
      const match = f.name.match(/part_(\d+)$/);
      if (match?.[1]) {
        const idx = Number.parseInt(match[1], 10);
        if (Number.isInteger(idx) && idx >= 0) indices.push(idx);
      }
    }
    return indices.sort((a, b) => a - b);
  }

  const dirPath = path.resolve(LOCAL_UPLOADS_ROOT, safePrefix);
  try {
    const entries = await fs.readdir(dirPath);
    const indices: number[] = [];
    for (const entry of entries) {
      const match = entry.match(/^part_(\d+)$/);
      if (match?.[1]) {
        const idx = Number.parseInt(match[1], 10);
        if (Number.isInteger(idx) && idx >= 0) indices.push(idx);
      }
    }
    return indices.sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function composeStagingChunksToVideo(params: {
  stagingPrefix: string;
  totalChunks: number;
  fileName: string;
  contentType: string;
}): Promise<{ fileKey: string; sizeBytes: number }> {
  assertStorageAvailable();
  const finalKey = buildFileKey('videos', params.fileName);

  if (isFirebaseStorageEnabled()) {
    const gcsBucket = bucket();
    let currentSources = Array.from({ length: params.totalChunks }, (_, i) =>
      gcsBucket.file(buildStagingChunkKey(params.stagingPrefix, i)),
    );

    if (currentSources.length === 0) {
      throw new AppError('No uploaded video chunks found.', 400, 'NO_CHUNKS');
    }

    if (currentSources.length === 1) {
      const destFile = gcsBucket.file(finalKey);
      await currentSources[0]!.copy(destFile);
    } else {
      let pass = 0;
      while (currentSources.length > 32) {
        const nextLevel = [];
        for (let i = 0; i < currentSources.length; i += 32) {
          const slice = currentSources.slice(i, i + 32);
          if (slice.length === 1) {
            nextLevel.push(slice[0]!);
          } else {
            const tmpKey = `${params.stagingPrefix}/compose_p${pass}_${nextLevel.length}`;
            const tmpFile = gcsBucket.file(tmpKey);
            await gcsBucket.combine(slice, tmpFile);
            nextLevel.push(tmpFile);
          }
        }
        currentSources = nextLevel;
        pass += 1;
      }

      const destFile = gcsBucket.file(finalKey);
      await gcsBucket.combine(currentSources, destFile);
    }

    const destFile = gcsBucket.file(finalKey);
    await destFile.setMetadata({
      contentType: params.contentType || 'video/mp4',
      cacheControl: 'private, max-age=31536000, immutable',
    });
    const [meta] = await destFile.getMetadata();
    const sizeBytes = Number(meta.size ?? 0);
    return { fileKey: finalKey, sizeBytes };
  }

  const destPath = path.resolve(LOCAL_UPLOADS_ROOT, finalKey);
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  const fh = await fs.open(destPath, 'w');
  let totalSize = 0;
  try {
    for (let i = 0; i < params.totalChunks; i += 1) {
      const partPath = path.resolve(
        LOCAL_UPLOADS_ROOT,
        buildStagingChunkKey(params.stagingPrefix, i),
      );
      const buf = await fs.readFile(partPath);
      await fh.write(buf);
      totalSize += buf.byteLength;
    }
  } finally {
    await fh.close();
  }
  return { fileKey: finalKey, sizeBytes: totalSize };
}

export async function cleanupStagingPrefix(stagingPrefix: string): Promise<void> {
  const safePrefix = stagingPrefix.replace(/[^a-zA-Z0-9/_-]/g, '_').replace(/^\/+|\/+$/g, '');
  if (!safePrefix) return;

  try {
    if (isFirebaseStorageEnabled()) {
      const [files] = await bucket().getFiles({ prefix: `${safePrefix}/` });
      await Promise.all(
        files.map((f) => f.delete({ ignoreNotFound: true }).catch(() => {})),
      );
      return;
    }
    const dirPath = path.resolve(LOCAL_UPLOADS_ROOT, safePrefix);
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Cleanup is best-effort and never blocks job completion.
  }
}
