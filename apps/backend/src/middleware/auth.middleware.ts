import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { Session, User, type IUser, type UserRole } from '../models';
import { devAuthStore } from '../services/dev-store.service';
import { verifyAccessToken } from '../utils/jwt';
import { AppError } from './error.middleware';

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  auth?: {
    userId: string;
    role: UserRole;
    sessionId: string;
  };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.access_token as string | undefined;
  return cookieToken ?? null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, private',
    );
    res.setHeader('Pragma', 'no-cache');

    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const payload = verifyAccessToken(token);
    if (env.NODE_ENV === 'development' && mongoose.connection.readyState !== 1) {
      if (devAuthStore.sessions.get(payload.sessionId)?.revoked) {
        throw new AppError('Session was logged out.', 401, 'SESSION_REVOKED');
      }
    } else if (
      mongoose.connection.readyState === 1 &&
      mongoose.Types.ObjectId.isValid(payload.sessionId)
    ) {
      const sess = await Session.findById(payload.sessionId).select('revoked').lean();
      if (sess?.revoked) {
        throw new AppError('Session was logged out.', 401, 'SESSION_REVOKED');
      }
    }
    const user =
      env.NODE_ENV === 'development' && mongoose.connection.readyState !== 1
        ? (devAuthStore.users.get(payload.sub) as unknown as IUser | undefined)
        : await User.findById(payload.sub);

    if (!user || !user.isActive || user.accountStatus !== 'active') {
      throw new AppError('User account unavailable', 401, 'UNAUTHORIZED');
    }

    req.user = user;
    req.auth = {
      userId: String(user._id),
      role: user.role,
      sessionId: payload.sessionId,
    };
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid authentication token', 401, 'INVALID_TOKEN'));
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      next(new AppError('Insufficient permissions', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
