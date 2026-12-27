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
    if (idx >= 0 && value.startsWith(resolvePublicBaseUrl())) {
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
        expires: Date.now() + 15 * 60 * 1000,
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

/**
 * Short-lived read URL for a private object.
 * Firebase: V4 signed GCS URL (supports HTTP range for video seeking).
 * Local dev: signed backend stream URL bound to the requesting user.
 */
export async function getSignedReadUrl(
  rawKey: string,
  userId: string,
  ttlSeconds = env.MEDIA_URL_TTL_SECONDS,
): Promise<{ url: string; expiresAt: Date }> {
  assertStorageAvailable();
  const key = normalizeMediaKey(rawKey);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  if (isFirebaseStorageEnabled()) {
    const [url] = await bucket().file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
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
