import type { CorsOptions } from 'cors';
import { env } from './env';

/**
 * Resolves CORS origins from comma-separated `CORS_ORIGIN`.
 * Supports `*` wildcard alongside explicit origins and native mobile requests (no `Origin` header).
 */
export function buildCorsOptions(): CorsOptions {
  const configured = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (configured.includes('*') || configured.length === 0) {
    return {
      origin: true,
      credentials: true,
    };
  }

  return {
    origin: (origin, callback) => {
      // Mobile apps, curl, and server-to-server health pings do not send an Origin header.
      const normalized = origin ? origin.replace(/\/+$/, '') : '';
      if (!normalized || configured.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  };
}
