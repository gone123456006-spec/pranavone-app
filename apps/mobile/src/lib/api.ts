import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/auth.store';

export const DEFAULT_API_BASE_URL = 'https://pranavoneapp-api.onrender.com/api/v1';

function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  return DEFAULT_API_BASE_URL;
}

export const API_BASE_URL = resolveApiUrl();

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

interface RetryableRequest extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];
let refreshPromise: Promise<string | null> | null = null;

function processQueue(error: unknown, token: string | null): void {
  for (const item of failedQueue) {
    if (error || !token) {
      item.reject(error);
    } else {
      item.resolve(token);
    }
  }
  failedQueue = [];
}

/**
 * Single-flight automatic token renewal using the persistent non-expiring refresh token.
 * STRICT RULE: Never clears session or logs the user out on any error.
 */
export async function silentRefreshMobileTokens(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const res = await axios.post(
        `${API_BASE_URL}/auth/refresh`,
        { refreshToken },
        { timeout: 15000 },
      );
      const { accessToken: nextAccess, refreshToken: nextRefresh } = res.data
        .data as {
        accessToken: string;
        refreshToken: string;
      };
      await useAuthStore.getState().setTokens(nextAccess, nextRefresh);
      processQueue(null, nextAccess);
      return nextAccess;
    } catch (refreshError) {
      processQueue(refreshError, null);
      // STRICT RULE: Never clearSession() automatically on refresh failures,
      // offline state, 401/403, 5xx, or server restarts.
      return null;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequest | undefined;
    if (!originalRequest || error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error);
    }

    if (
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/logout')
    ) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then((newToken) => {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      });
    }

    originalRequest._retry = true;
    const renewedToken = await silentRefreshMobileTokens();
    if (renewedToken) {
      originalRequest.headers.Authorization = `Bearer ${renewedToken}`;
      return api(originalRequest);
    }

    // Never auto-logout: reject only this request so caller handles gracefully.
    return Promise.reject(error);
  },
);
