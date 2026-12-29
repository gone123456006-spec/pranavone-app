import type { Request, Response } from 'express';
import { env } from '../config/env';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  listActiveUserSessions,
  revokeAllUserSessions,
  revokeCurrentSession,
  revokeUserSessionById,
  rotateRefreshSession,
  sendOtpForPhone,
  verifyFirebaseAndLogin,
  verifyOtpAndLogin,
} from '../services/auth.service';

const REFRESH_COOKIE_MAX_AGE = 10 * 365 * 24 * 60 * 60 * 1000;
const ACCESS_COOKIE_MAX_AGE = 15 * 60 * 1000;

function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
): void {
  const isProd = env.NODE_ENV === 'production';
  res.cookie('access_token', accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: ACCESS_COOKIE_MAX_AGE,
  });
  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: REFRESH_COOKIE_MAX_AGE,
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie('access_token');
  res.clearCookie('refresh_token');
}

export async function sendOtpHandler(req: Request, res: Response): Promise<void> {
  const { phone } = req.body as { phone: string };
  const result = await sendOtpForPhone(phone);
  res.status(200).json({
    success: true,
    message: 'If the phone number is valid, an OTP has been sent.',
    data: result,
  });
}

export async function verifyOtpHandler(req: Request, res: Response): Promise<void> {
  const { phone, code, deviceId, deviceName, platform } = req.body as {
    phone: string;
    code: string;
    deviceId: string;
    deviceName?: string;
    platform?: string;
  };

  const result = await verifyOtpAndLogin(phone, code, {
    deviceId,
    deviceName,
    platform,
    ip: req.ip,
  });

  setAuthCookies(res, result.accessToken, result.refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      isNewUser: result.isNewUser,
      profileCompleted: result.profileCompleted,
      user: {
        id: String(result.user._id),
        phone: result.user.phone,
        name: result.user.name,
        role: result.user.role,
        profileCompleted: result.user.profileCompleted,
      },
    },
  });
}

export async function verifyFirebaseTokenHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { idToken, deviceId, deviceName, platform } = req.body as {
    idToken: string;
    deviceId: string;
    deviceName?: string;
    platform?: string;
  };

  const result = await verifyFirebaseAndLogin(idToken, {
    deviceId,
    deviceName,
    platform,
    ip: req.ip,
  });

  setAuthCookies(res, result.accessToken, result.refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      isNewUser: result.isNewUser,
      profileCompleted: result.profileCompleted,
      user: {
        id: String(result.user._id),
        phone: result.user.phone,
        name: result.user.name,
        role: result.user.role,
        profileCompleted: result.user.profileCompleted,
      },
    },
  });
}

export async function refreshHandler(req: Request, res: Response): Promise<void> {
  const bodyToken = (req.body as { refreshToken?: string }).refreshToken;
  const cookieToken = req.cookies?.refresh_token as string | undefined;
  const token = bodyToken ?? cookieToken;

  if (!token) {
    throw new AppError('Refresh token is required.', 401, 'UNAUTHORIZED');
  }

  const result = await rotateRefreshSession(token, { ip: req.ip });
  setAuthCookies(res, result.accessToken, result.refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      profileCompleted: result.profileCompleted,
    },
  });
}

export async function logoutHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  await revokeCurrentSession(req.auth.userId, req.auth.sessionId);
  clearAuthCookies(res);
  res.status(200).json({ success: true, message: 'Logged out successfully.' });
}

export async function logoutAllHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  await revokeAllUserSessions(req.auth.userId);
  clearAuthCookies(res);
  res.status(200).json({
    success: true,
    message: 'Logged out from all devices.',
  });
}

export async function listSessionsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  const sessions = await listActiveUserSessions(req.auth.userId);
  res.status(200).json({
    success: true,
    data: sessions.map((s) => ({
      id: String(s._id),
      deviceId: s.deviceId,
      deviceName: s.deviceName,
      platform: s.platform,
      lastUsedAt: s.lastUsedAt,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      isCurrent: String(s._id) === req.auth?.sessionId,
    })),
  });
}

export async function revokeSessionHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  const sessionId = String(req.params.sessionId ?? '');
  if (!sessionId) {
    throw new AppError('Session ID is required.', 400, 'VALIDATION_ERROR');
  }

  const revoked = await revokeUserSessionById(req.auth.userId, sessionId);
  if (!revoked) {
    throw new AppError('Session not found.', 404, 'SESSION_NOT_FOUND');
  }

  res.status(200).json({
    success: true,
    message: 'Device session revoked.',
  });
}
