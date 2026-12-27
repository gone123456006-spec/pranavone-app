import type { Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  getSignedReadUrl,
  isFirebaseStorageEnabled,
  isPublicMediaKey,
  normalizeMediaKey,
  resolveLocalMediaPath,
  verifyMediaStreamToken,
} from '../services/storage.service';
import { TtlCache } from '../utils/cache';

// Signed URLs for public art are reused until shortly before they expire.
const PUBLIC_URL_TTL_SECONDS = 6 * 60 * 60;
const publicUrlCache = new TtlCache<string>(5000);

/** GET /media/public/<folder>/<file> — thumbnails & notification images only. */
export async function publicMediaRedirectHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const segments = (req.params as { key?: string[] | string }).key;
  const rawKey = Array.isArray(segments) ? segments.join('/') : String(segments ?? '');
  const key = normalizeMediaKey(rawKey);
  if (!isPublicMediaKey(key)) {
    throw new AppError('Media not found.', 404, 'NOT_FOUND');
  }

  if (!isFirebaseStorageEnabled()) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolveLocalMediaPath(key), (err) => {
      if (err && !res.headersSent) res.status(404).json({ success: false });
    });
    return;
  }

  let url = publicUrlCache.get(key);
  if (!url) {
    const signed = await getSignedReadUrl(key, 'public', PUBLIC_URL_TTL_SECONDS);
    url = signed.url;
    publicUrlCache.set(key, url, (PUBLIC_URL_TTL_SECONDS - 600) * 1000);
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.redirect(302, url);
}

/** GET /media/stream?token=… — local-dev private media with HTTP range support. */
export async function mediaStreamHandler(req: Request, res: Response): Promise<void> {
  const token = String(req.query.token ?? '');
  if (!token) throw new AppError('Media token required.', 401, 'INVALID_MEDIA_TOKEN');
  const payload = verifyMediaStreamToken(token);

  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(resolveLocalMediaPath(payload.key), { acceptRanges: true }, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ success: false, message: 'Media not found.' });
    }
  });
}
