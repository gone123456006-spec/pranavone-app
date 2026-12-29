import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import {
  AuditLog,
  Session,
  User,
  type AdminRole,
  type ITeacherProfile,
  type IUser,
  type TeacherVerificationStatus,
} from '../models';
import { devAuthStore } from '../services/dev-store.service';
import { verifyAccessToken } from '../utils/jwt';
import { AppError } from './error.middleware';

export interface AdminRequest extends Request {
  adminUser?: {
    id: string;
    email: string;
    name: string;
    userRole: 'admin' | 'teacher';
    adminRole: AdminRole;
    avatarUrl?: string;
    teacherProfile?: ITeacherProfile;
    profileCompleted: boolean;
    teacherVerificationStatus: TeacherVerificationStatus;
    sessionId: string;
  };
}

export function isMongoConnected(): boolean {
  return !(env.NODE_ENV === 'development' && mongoose.connection.readyState !== 1);
}

/** True when the signed-in studio user is a Teacher (strictly isolated to own data). */
export function isTeacherScoped(req: AdminRequest): boolean {
  return (
    req.adminUser?.userRole === 'teacher' ||
    req.adminUser?.adminRole === 'teacher'
  );
}

/**
 * Returns the teacher ID to scope queries by:
 * - For Teachers: ALWAYS their own verified `req.adminUser.id` (cannot spoof via query param).
 * - For Super Admins: optional `teacherId` query param when viewing a specific teacher workspace in Meta Ads Manager style, or `null` for All Accounts.
 */
export function getEffectiveTeacherScopeId(req: AdminRequest): string | null {
  if (!req.adminUser) return null;
  if (isTeacherScoped(req)) {
    return req.adminUser.id;
  }
  const requested = String(req.query.teacherId ?? '').trim();
  if (requested && requested !== 'all') {
    return requested;
  }
  return null;
}

function extractAdminToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.admin_access_token as string | undefined;
  return cookieToken ?? null;
}

export async function requireAdminAuth(
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, private',
    );
    const token = extractAdminToken(req);
    if (!token) {
      throw new AppError('Admin authentication required.', 401, 'ADMIN_UNAUTHORIZED');
    }

    const payload = verifyAccessToken(token);
    if (payload.role !== 'admin' && payload.role !== 'teacher') {
      throw new AppError('Admin or Teacher access required.', 403, 'FORBIDDEN');
    }

    if (!isMongoConnected()) {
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

    if (isMongoConnected()) {
      const user: IUser | null = await User.findById(payload.sub);
      if (
        !user ||
        !user.isActive ||
        user.accountStatus !== 'active' ||
        (user.role !== 'admin' && user.role !== 'teacher')
      ) {
        throw new AppError('Account inactive or unauthorized.', 401, 'ADMIN_UNAUTHORIZED');
      }
      const resolvedAdminRole: AdminRole =
        user.role === 'teacher' ? 'teacher' : user.adminRole ?? 'super_admin';
      req.adminUser = {
        id: String(user._id),
        email: user.email ?? '',
        name: user.name ?? (user.role === 'teacher' ? 'Instructor' : 'Administrator'),
        userRole: user.role,
        adminRole: resolvedAdminRole,
        avatarUrl: user.teacherProfile?.avatarUrl,
        teacherProfile: user.teacherProfile,
        profileCompleted: Boolean(user.profileCompleted),
        teacherVerificationStatus:
          user.role === 'teacher'
            ? (user.teacherVerificationStatus ?? 'pending')
            : 'approved',
        sessionId: payload.sessionId,
      };
    } else {
      const devUser = devAuthStore.users.get(payload.sub);
      if (
        !devUser ||
        !devUser.isActive ||
        devUser.accountStatus !== 'active' ||
        (devUser.role !== 'admin' && devUser.role !== 'teacher')
      ) {
        throw new AppError('Account inactive or unauthorized.', 401, 'ADMIN_UNAUTHORIZED');
      }
      const resolvedAdminRole: AdminRole =
        devUser.role === 'teacher' ? 'teacher' : devUser.adminRole ?? 'super_admin';
      req.adminUser = {
        id: devUser._id,
        email: devUser.email ?? '',
        name: devUser.name ?? (devUser.role === 'teacher' ? 'Instructor' : 'Administrator'),
        userRole: devUser.role,
        adminRole: resolvedAdminRole,
        avatarUrl: devUser.teacherProfile?.avatarUrl,
        teacherProfile: devUser.teacherProfile,
        profileCompleted: Boolean(devUser.profileCompleted),
        teacherVerificationStatus:
          devUser.role === 'teacher'
            ? (devUser.teacherVerificationStatus ?? 'pending')
            : 'approved',
        sessionId: payload.sessionId,
      };
    }

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid authentication token.', 401, 'INVALID_ADMIN_TOKEN'));
  }
}

export function requireAdminRoles(...allowedRoles: AdminRole[]) {
  return (req: AdminRequest, _res: Response, next: NextFunction): void => {
    const role = req.adminUser?.adminRole;
    if (!role) {
      next(new AppError('Admin authentication required.', 401, 'ADMIN_UNAUTHORIZED'));
      return;
    }
    if (role === 'super_admin' || allowedRoles.includes(role)) {
      next();
      return;
    }
    next(
      new AppError(
        `Role "${role}" does not have permission for this module.`,
        403,
        'ADMIN_FORBIDDEN',
      ),
    );
  };
}

/**
 * Blocks unverified teachers from creating/managing courses or starting live classes
 * until Main Admin approves their teacher account.
 */
export function requireVerifiedTeacher(
  req: AdminRequest,
  _res: Response,
  next: NextFunction,
): void {
  if (
    isTeacherScoped(req) &&
    req.adminUser?.teacherVerificationStatus !== 'approved'
  ) {
    next(
      new AppError(
        'Your teacher account is pending verification by the administrator.',
        403,
        'TEACHER_NOT_VERIFIED',
      ),
    );
    return;
  }
  next();
}

export async function recordAdminAudit(
  req: AdminRequest,
  action: string,
  resourceType: string,
  resourceId?: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (!req.adminUser) return;
  const ipAddress = req.ip ?? '';

  if (isMongoConnected()) {
    await AuditLog.create({
      actorId: req.adminUser.id,
      actorRole: req.adminUser.userRole,
      action,
      resourceType,
      resourceId,
      metadata: {
        ...metadata,
        adminRole: req.adminUser.adminRole,
        actorEmail: req.adminUser.email,
      },
      ipAddress,
      userAgent: req.headers['user-agent']?.slice(0, 250),
    }).catch(() => {});
  } else {
    devAuthStore.auditLogs.unshift({
      _id: devAuthStore.newId(),
      actorId: req.adminUser.id,
      actorRole: req.adminUser.userRole,
      actorAdminRole: req.adminUser.adminRole,
      actorName: req.adminUser.name,
      action,
      resourceType,
      resourceId,
      metadata,
      ipAddress,
      createdAt: new Date(),
    });
  }
}
