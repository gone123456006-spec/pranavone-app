import axios, { type InternalAxiosRequestConfig } from 'axios';
import {
  ADMIN_PROFILE_KEY,
  ADMIN_REFRESH_TOKEN_KEY,
  ADMIN_SELECTED_TEACHER_KEY,
  ADMIN_TOKEN_KEY,
  type AdminProfile,
  useAdminStore,
} from '@/store/admin.store';
import { compressImageFile, compressVideoFile } from './media-compress';

export const ADMIN_API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'https://pranavoneapp-api.onrender.com/api/v1';

const ADMIN_API_ORIGIN = ADMIN_API_BASE.replace(/\/api\/v1\/?$/i, '');
const MEDIA_URL_KEYS = new Set([
  'thumbnailUrl',
  'videoUrl',
  'avatarUrl',
  'fileUrl',
  'imageUrl',
  'publicUrl',
  'finalVideoUrl',
  'url',
]);

export function normalizeAdminMediaUrl(url: string): string {
  if (!url) return url;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url)) {
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, ADMIN_API_ORIGIN);
  }
  return url;
}

function normalizeResponseMediaUrls(value: unknown): unknown {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      value[i] = normalizeResponseMediaUrls(value[i]);
    }
    return value;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const [key, val] of Object.entries(record)) {
      if (typeof val === 'string' && MEDIA_URL_KEYS.has(key)) {
        record[key] = normalizeAdminMediaUrl(val);
      } else if (val && typeof val === 'object') {
        record[key] = normalizeResponseMediaUrls(val);
      }
    }
  }
  return value;
}

export const adminApi = axios.create({
  baseURL: ADMIN_API_BASE,
  withCredentials: true,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Automatically renews the admin/teacher access token using the persistent
 * non-expiring refresh token (single-flight deduped across parallel requests).
 * STRICT RULE: Never removes tokens, clears session, or redirects to /login on failure.
 */
export async function refreshAdminAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const storedRefreshToken = window.localStorage.getItem(ADMIN_REFRESH_TOKEN_KEY);
      const res = await axios.post(
        `${ADMIN_API_BASE}/admin/auth/refresh`,
        storedRefreshToken ? { refreshToken: storedRefreshToken } : {},
        {
          withCredentials: true,
          timeout: 15000,
          headers: { 'Content-Type': 'application/json' },
        },
      );
      const data = res.data?.data as
        | { accessToken?: string; refreshToken?: string; admin?: AdminProfile }
        | undefined;
      if (!data?.accessToken) return null;

      window.localStorage.setItem(ADMIN_TOKEN_KEY, data.accessToken);
      if (data.refreshToken) {
        window.localStorage.setItem(ADMIN_REFRESH_TOKEN_KEY, data.refreshToken);
      }
      if (data.admin) {
        try {
          window.localStorage.setItem(ADMIN_PROFILE_KEY, JSON.stringify(data.admin));
        } catch {
          // Ignore quota errors
        }
        useAdminStore
          .getState()
          .setAdmin(data.admin, data.accessToken, data.refreshToken);
      }
      return data.accessToken;
    } catch {
      // Never auto-logout on refresh errors, offline state, or server restarts.
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

adminApi.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem(ADMIN_TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const selectedTeacher = window.localStorage.getItem(ADMIN_SELECTED_TEACHER_KEY);
    const reqUrl = String(config.url ?? '');
    if (
      selectedTeacher &&
      selectedTeacher !== 'all' &&
      (config.method ?? 'get').toLowerCase() === 'get' &&
      (reqUrl.startsWith('/admin/dashboard') ||
        reqUrl.startsWith('/admin/courses') ||
        reqUrl.startsWith('/admin/students'))
    ) {
      config.params = {
        ...(typeof config.params === 'object' && config.params !== null
          ? config.params
          : {}),
        teacherId: selectedTeacher,
      };
    }
  }
  return config;
});

adminApi.interceptors.response.use(
  (response) => {
    if (response.data && typeof response.data === 'object') {
      normalizeResponseMediaUrls(response.data);
    }
    return response;
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) {
      return Promise.reject(error);
    }
    const originalRequest = error.config as RetryableConfig | undefined;
    const reqUrl = String(originalRequest?.url ?? '');
    const isAuthEndpoint =
      reqUrl.includes('/admin/auth/login') ||
      reqUrl.includes('/admin/auth/verify-credentials') ||
      reqUrl.includes('/admin/auth/complete-google') ||
      reqUrl.includes('/admin/auth/register') ||
      reqUrl.includes('/admin/auth/google') ||
      reqUrl.includes('/admin/auth/refresh') ||
      reqUrl.includes('/admin/auth/logout');

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      originalRequest._retry = true;
      const renewedToken = await refreshAdminAccessToken();
      if (renewedToken) {
        originalRequest.headers.Authorization = `Bearer ${renewedToken}`;
        return adminApi(originalRequest);
      }
    }

    // STRICT RULE: Never clear tokens or redirect to /login automatically.
    return Promise.reject(error);
  },
);

export type UploadFolder = 'thumbnails' | 'videos' | 'pdfs' | 'notifications';

export async function uploadMediaFile(
  rawFile: File,
  folder: UploadFolder,
  onProgress?: (pct: number) => void,
  onStatus?: (label: string) => void,
  signal?: AbortSignal,
  skipVideoCompression = false,
): Promise<{
  fileKey: string;
  publicUrl: string;
  sizeBytes: number;
  originalSizeBytes: number;
  savedPercent: number;
}> {
  let compression = {
    file: rawFile,
    originalBytes: rawFile.size,
    compressedBytes: rawFile.size,
    savedPercent: 0,
    wasCompressed: false,
  };

  const shouldCompressVideo = folder === 'videos' && !skipVideoCompression;
  let progressFloor = 0;

  if (folder === 'thumbnails' || folder === 'notifications') {
    onStatus?.('Uploading image...');
    compression = await compressImageFile(rawFile);
  } else if (shouldCompressVideo) {
    onStatus?.('Uploading video (0%)...');
    compression = await compressVideoFile(
      rawFile,
      (pct) => {
        const scaled = Math.min(30, Math.round((pct / 100) * 30));
        onProgress?.(scaled);
        onStatus?.(`Uploading video (${scaled}%)...`);
      },
      undefined,
      signal,
    );
    if (compression.wasCompressed) {
      progressFloor = 30;
      onProgress?.(progressFloor);
    }
  }
  const file = compression.file;
  const contentType = (
    file.type ||
    (folder === 'videos'
      ? 'video/mp4'
      : folder === 'pdfs'
        ? 'application/pdf'
        : 'application/octet-stream')
  ).trim();
  const mapUploadPct = (rawPct: number) =>
    Math.min(99, Math.round(progressFloor + (rawPct / 100) * (99 - progressFloor)));
  onStatus?.(
    folder === 'videos' ? `Uploading video (${progressFloor}%)...` : 'Uploading (0%)...',
  );

  const MAX_UPLOAD_ATTEMPTS = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_UPLOAD_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) {
      throw new Error('Upload cancelled');
    }
    try {
      // Request a fresh presigned URL on each attempt so retries never hit an expired signature
      const presignRes = await adminApi.post(
        '/admin/storage/presign',
        {
          folder,
          fileName: file.name,
          contentType,
        },
        { signal },
      );

      const presignData = presignRes.data.data as {
        mode: 'firebase' | 'local';
        uploadUrl: string;
        fileKey: string;
        publicUrl: string;
      };

      if (presignData.mode === 'firebase') {
        await axios.put(presignData.uploadUrl, file, {
          headers: { 'Content-Type': contentType },
          withCredentials: false,
          timeout: 0,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          signal,
          onUploadProgress: (evt) => {
            if (evt.total && onProgress) {
              const rawPct = Math.round((evt.loaded / evt.total) * 100);
              const scaled = mapUploadPct(rawPct);
              onProgress(scaled);
              if (folder === 'videos') {
                onStatus?.(`Uploading video (${scaled}%)...`);
              }
            }
          },
        });
        onProgress?.(100);
        return {
          fileKey: presignData.fileKey,
          publicUrl: presignData.publicUrl,
          sizeBytes: file.size,
          originalSizeBytes: compression.originalBytes,
          savedPercent: compression.savedPercent,
        };
      }

      // Multipart upload through backend storage handler
      const form = new FormData();
      form.append('folder', folder);
      form.append('file', file);

      const uploadRes = await adminApi.post('/admin/storage/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        signal,
        onUploadProgress: (evt) => {
          if (evt.total && onProgress) {
            const rawPct = Math.round((evt.loaded / evt.total) * 100);
            const scaled = mapUploadPct(rawPct);
            onProgress(scaled);
            if (folder === 'videos') {
              onStatus?.(`Uploading video (${scaled}%)...`);
            }
          }
        },
      });
      onProgress?.(100);

      const data = uploadRes.data.data as {
        fileKey: string;
        publicUrl: string;
        sizeBytes: number;
      };
      return {
        ...data,
        originalSizeBytes: compression.originalBytes,
        savedPercent: compression.savedPercent,
      };
    } catch (err) {
      lastError = err;
      if (signal?.aborted || (axios.isCancel && axios.isCancel(err))) {
        throw new Error('Upload cancelled');
      }
      const isNetworkOrServer =
        axios.isAxiosError(err) &&
        (!err.response || err.response.status >= 500 || err.response.status === 408);
      if (!isNetworkOrServer || attempt === MAX_UPLOAD_ATTEMPTS) {
        break;
      }
      onStatus?.(`Connection dropped, retrying (${attempt + 1}/${MAX_UPLOAD_ATTEMPTS})...`);
      await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
    }
  }

  throw lastError ?? new Error('Upload failed due to a network error.');
}

export async function getAdminSignedMediaUrl(fileKey: string): Promise<string> {
  const res = await adminApi.get('/admin/storage/signed-read', {
    params: { key: fileKey },
  });
  return (res.data.data as { url: string }).url;
}
