import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import type { UserRole } from '../models/user.model';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  sessionId: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  sessionId: string;
  jti: string;
  type: 'refresh';
}

function getSecret(kind: 'access' | 'refresh'): string {
  const configured =
    kind === 'access' ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET;
  if (configured) return configured;

  if (env.NODE_ENV === 'production') {
    throw new AppError(
      `Missing JWT_${kind.toUpperCase()}_SECRET configuration`,
      500,
      'CONFIG_ERROR',
    );
  }
  return `dev-only-${kind}-secret-change-in-env`;
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'access' }, getSecret('access'), {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, getSecret('access')) as AccessTokenPayload;
  if (decoded.type !== 'access' || !decoded.sub) {
    throw new AppError('Invalid access token', 401, 'INVALID_TOKEN');
  }
  return decoded;
}

export function signRefreshToken(
  payload: Omit<RefreshTokenPayload, 'type'>,
): string {
  return jwt.sign({ ...payload, type: 'refresh' }, getSecret('refresh'), {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, getSecret('refresh')) as RefreshTokenPayload;
  if (decoded.type !== 'refresh' || !decoded.sub || !decoded.sessionId) {
    throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }
  return decoded;
}

export interface AdminMfaChallengePayload {
  sub: string;
  type: 'admin_google_mfa';
}

export function signAdminMfaChallengeToken(sub: string): string {
  return jwt.sign({ sub, type: 'admin_google_mfa' }, getSecret('access'), {
    expiresIn: '5m',
  });
}

export function verifyAdminMfaChallengeToken(
  token: string,
): AdminMfaChallengePayload {
  try {
    const decoded = jwt.verify(
      token,
      getSecret('access'),
    ) as AdminMfaChallengePayload;
    if (decoded.type !== 'admin_google_mfa' || !decoded.sub) {
      throw new AppError('Invalid verification session.', 401, 'INVALID_MFA_TOKEN');
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'Verification session expired. Please sign in again.',
      401,
      'MFA_EXPIRED',
    );
  }
}
