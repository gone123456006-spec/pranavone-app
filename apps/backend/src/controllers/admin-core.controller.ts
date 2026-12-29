import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import {
  type AdminRequest,
  getEffectiveTeacherScopeId,
  isMongoConnected,
  recordAdminAudit,
} from '../middleware/admin.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  AppConfig,
  AuditLog,
  Course,
  Enrollment,
  Lesson,
  NotificationCampaign,
  Session,
  StudentProfile,
  User,
  type AdminRole,
} from '../models';
import {
  issuePersistentAdminSession,
  revokeAdminSession,
  rotateAdminRefreshSession,
} from '../services/auth.service';
import { devAuthStore } from '../services/dev-store.service';
import { firebaseVerifier } from '../services/firebase.service';
import {
  signAdminMfaChallengeToken,
  verifyAdminMfaChallengeToken,
} from '../utils/jwt';

const ADMIN_COOKIE = 'admin_access_token';
const ADMIN_REFRESH_COOKIE = 'admin_refresh_token';
const ADMIN_COOKIE_MAX_AGE = 10 * 365 * 24 * 60 * 60 * 1000;

function setAdminAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
): void {
  const isProd = env.NODE_ENV === 'production';
  res.cookie(ADMIN_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: ADMIN_COOKIE_MAX_AGE,
  });
  res.cookie(ADMIN_REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: ADMIN_COOKIE_MAX_AGE,
  });
}

function compareSemver(a = '0.0.0', b = '0.0.0'): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function ensureBootstrapSuperAdmin(): Promise<void> {
  const email = (env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in').toLowerCase();
  const initialPassword = env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027';

  if (isMongoConnected()) {
    const existingAdminCount = await User.countDocuments({ role: 'admin' });
    if (existingAdminCount > 0) return;
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    await User.create({
      email,
      passwordHash,
      name: 'Super Admin',
      role: 'admin',
      adminRole: 'super_admin',
      accountStatus: 'active',
      isActive: true,
      isPhoneVerified: true,
      profileCompleted: true,
    });
    return;
  }

  const hasDevAdmin = Array.from(devAuthStore.users.values()).some(
    (u) => u.role === 'admin',
  );
  if (!hasDevAdmin) {
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    const id = devAuthStore.newId();
    devAuthStore.users.set(id, {
      _id: id,
      email,
      passwordHash,
      name: 'Super Admin',
      role: 'admin',
      adminRole: 'super_admin',
      accountStatus: 'active',
      isPhoneVerified: true,
      isActive: true,
      isOnboarded: true,
      profileCompleted: true,
      lastLoginAt: new Date(),
      createdAt: new Date(),
    });
  }
}

export const adminLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6).max(128),
});

export const teacherRegisterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1500).optional(),
  subjects: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  experienceYears: z.number().min(0).max(60).optional(),
  qualification: z.string().trim().max(160).optional(),
  city: z.string().trim().max(80).optional(),
  avatarUrl: z.string().trim().max(500).optional(),
});

export const updateTeacherProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  avatarUrl: z.string().trim().max(500).optional(),
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1500).optional(),
  subjects: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  experienceYears: z.number().min(0).max(60).optional(),
  qualification: z.string().trim().max(160).optional(),
  city: z.string().trim().max(80).optional(),
});

export async function teacherRegisterHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const payload = req.body as z.infer<typeof teacherRegisterSchema>;
  const normalizedEmail = payload.email.toLowerCase();
  const passwordHash = await bcrypt.hash(payload.password, 10);
  const teacherProfile = {
    avatarUrl: payload.avatarUrl || '',
    headline: payload.headline || 'Educator on Pranavone',
    bio: payload.bio || '',
    subjects: payload.subjects ?? [],
    experienceYears: payload.experienceYears ?? 0,
    qualification: payload.qualification || '',
    city: payload.city || '',
  };

  if (isMongoConnected()) {
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError(
        'An account with this email already exists.',
        409,
        'EMAIL_EXISTS',
      );
    }

    const created = await User.create({
      name: payload.name,
      email: normalizedEmail,
      passwordHash,
      role: 'teacher',
      adminRole: 'teacher',
      accountStatus: 'active',
      isActive: true,
      isPhoneVerified: true,
      isOnboarded: true,
      profileCompleted: true,
      teacherVerificationStatus: 'pending',
      teacherProfile,
      lastLoginAt: new Date(),
    });

    const { accessToken, refreshToken } = await issuePersistentAdminSession(
      { id: String(created._id), role: 'teacher' },
      { deviceId: 'admin-web', platform: 'web', ip: req.ip },
    );

    setAdminAuthCookies(res, accessToken, refreshToken);

    res.status(201).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        admin: {
          id: String(created._id),
          email: created.email,
          name: created.name,
          userRole: 'teacher',
          adminRole: 'teacher',
          profileCompleted: true,
          teacherVerificationStatus: 'pending',
          avatarUrl: created.teacherProfile?.avatarUrl ?? '',
          teacherProfile: created.teacherProfile,
        },
      },
    });
    return;
  }

  const exists = Array.from(devAuthStore.users.values()).some(
    (u) => u.email === normalizedEmail,
  );
  if (exists) {
    throw new AppError(
      'An account with this email already exists.',
      409,
      'EMAIL_EXISTS',
    );
  }

  const id = devAuthStore.newId();
  const now = new Date();
  devAuthStore.users.set(id, {
    _id: id,
    name: payload.name,
    email: normalizedEmail,
    passwordHash,
    role: 'teacher',
    adminRole: 'teacher',
    accountStatus: 'active',
    isPhoneVerified: true,
    isActive: true,
    isOnboarded: true,
    profileCompleted: true,
    teacherVerificationStatus: 'pending',
    teacherProfile,
    lastLoginAt: now,
    createdAt: now,
  });

  const { accessToken, refreshToken } = await issuePersistentAdminSession(
    { id, role: 'teacher' },
    { deviceId: 'admin-web', platform: 'web', ip: req.ip },
  );

  setAdminAuthCookies(res, accessToken, refreshToken);

  res.status(201).json({
    success: true,
    data: {
      accessToken,
      refreshToken,
      admin: {
        id,
        email: normalizedEmail,
        name: payload.name,
        userRole: 'teacher',
        adminRole: 'teacher',
        profileCompleted: true,
        teacherVerificationStatus: 'pending',
        avatarUrl: teacherProfile.avatarUrl,
        teacherProfile,
      },
    },
  });
}

export const teacherGoogleAuthSchema = z.object({
  idToken: z.string().trim().min(20),
});

export async function teacherGoogleAuthHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { idToken } = req.body as z.infer<typeof teacherGoogleAuthSchema>;
  const verified = await firebaseVerifier.verifyIdToken(idToken);
  const normalizedEmail = verified.email?.trim().toLowerCase();

  if (!normalizedEmail) {
    throw new AppError(
      'Google account must have a verified email address.',
      400,
      'GOOGLE_EMAIL_REQUIRED',
    );
  }

  const displayName =
    verified.name?.trim() ||
    normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ') ||
    'Pranavone Educator';
  const googleAvatar = verified.picture?.trim() || '';

  if (isMongoConnected()) {
    let user = await User.findOne({
      $or: [{ email: normalizedEmail }, { firebaseUid: verified.uid }],
    });
    let isNewAccount = false;

    if (user) {
      if (user.role === 'student') {
        throw new AppError(
          'This email belongs to a student account. Please sign in with a teacher or admin Google account.',
          403,
          'STUDENT_ACCOUNT_CONFLICT',
        );
      }
      if (!user.isActive || user.accountStatus !== 'active') {
        throw new AppError(
          'This teacher/admin account is inactive or suspended.',
          403,
          'ACCOUNT_INACTIVE',
        );
      }
      user.firebaseUid = user.firebaseUid || verified.uid;
      user.lastLoginAt = new Date();
      if (googleAvatar && !user.teacherProfile?.avatarUrl) {
        user.teacherProfile = {
          ...(user.teacherProfile ?? {}),
          subjects: user.teacherProfile?.subjects ?? [],
          avatarUrl: googleAvatar,
        };
      }
      await user.save();
    } else {
      isNewAccount = true;
      user = await User.create({
        name: displayName,
        email: normalizedEmail,
        firebaseUid: verified.uid,
        role: 'teacher',
        adminRole: 'teacher',
        accountStatus: 'active',
        isActive: true,
        isPhoneVerified: true,
        isOnboarded: true,
        profileCompleted: false,
        teacherVerificationStatus: 'pending',
        teacherProfile: {
          avatarUrl: googleAvatar,
          headline: '',
          bio: '',
          subjects: [],
          experienceYears: 0,
          qualification: '',
          city: '',
        },
        lastLoginAt: new Date(),
      });
    }

    const userRole = user.role === 'teacher' ? 'teacher' : 'admin';
    const resolvedAdminRole: AdminRole =
      userRole === 'teacher' ? 'teacher' : user.adminRole ?? 'super_admin';
    const { accessToken, refreshToken } = await issuePersistentAdminSession(
      { id: String(user._id), role: userRole },
      { deviceId: 'admin-web', platform: 'web', ip: req.ip },
    );

    setAdminAuthCookies(res, accessToken, refreshToken);

    res.status(isNewAccount ? 201 : 200).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        isNewAccount,
        admin: {
          id: String(user._id),
          email: user.email,
          name: user.name ?? displayName,
          userRole,
          adminRole: resolvedAdminRole,
          profileCompleted: Boolean(user.profileCompleted),
          teacherVerificationStatus:
            userRole === 'teacher'
              ? (user.teacherVerificationStatus ?? 'pending')
              : 'approved',
          avatarUrl: user.teacherProfile?.avatarUrl ?? googleAvatar,
          teacherProfile: user.teacherProfile,
        },
      },
    });
    return;
  }

  // Dev in-memory store
  let devUser = Array.from(devAuthStore.users.values()).find(
    (u) => u.email?.toLowerCase() === normalizedEmail,
  );
  let isNewAccount = false;

  if (devUser) {
    if (devUser.role === 'student') {
      throw new AppError(
        'This email belongs to a student account. Please sign in with a teacher or admin Google account.',
        403,
        'STUDENT_ACCOUNT_CONFLICT',
      );
    }
    if (!devUser.isActive || devUser.accountStatus !== 'active') {
      throw new AppError(
        'This teacher/admin account is inactive or suspended.',
        403,
        'ACCOUNT_INACTIVE',
      );
    }
    devUser.firebaseUid = devUser.firebaseUid || verified.uid;
    devUser.lastLoginAt = new Date();
    if (googleAvatar && !devUser.teacherProfile?.avatarUrl) {
      devUser.teacherProfile = {
        ...(devUser.teacherProfile ?? {}),
        subjects: devUser.teacherProfile?.subjects ?? [],
        avatarUrl: googleAvatar,
      };
    }
  } else {
    isNewAccount = true;
    const id = devAuthStore.newId();
    const now = new Date();
    devUser = {
      _id: id,
      name: displayName,
      email: normalizedEmail,
      firebaseUid: verified.uid,
      role: 'teacher',
      adminRole: 'teacher',
      accountStatus: 'active',
      isPhoneVerified: true,
      isActive: true,
      isOnboarded: true,
      profileCompleted: false,
      teacherVerificationStatus: 'pending',
      teacherProfile: {
        avatarUrl: googleAvatar,
        headline: '',
        bio: '',
        subjects: [],
        experienceYears: 0,
        qualification: '',
        city: '',
      },
      lastLoginAt: now,
      createdAt: now,
    };
    devAuthStore.users.set(id, devUser);
  }

  const userRole = devUser.role === 'teacher' ? 'teacher' : 'admin';
  const resolvedAdminRole: AdminRole =
    userRole === 'teacher' ? 'teacher' : devUser.adminRole ?? 'super_admin';
  const { accessToken, refreshToken } = await issuePersistentAdminSession(
    { id: devUser._id, role: userRole },
    { deviceId: 'admin-web', platform: 'web', ip: req.ip },
  );

  setAdminAuthCookies(res, accessToken, refreshToken);

  res.status(isNewAccount ? 201 : 200).json({
    success: true,
    data: {
      accessToken,
      refreshToken,
      isNewAccount,
      admin: {
        id: devUser._id,
        email: devUser.email,
        name: devUser.name ?? displayName,
        userRole,
        adminRole: resolvedAdminRole,
        profileCompleted: Boolean(devUser.profileCompleted),
        teacherVerificationStatus:
          userRole === 'teacher'
            ? (devUser.teacherVerificationStatus ?? 'pending')
            : 'approved',
        avatarUrl: devUser.teacherProfile?.avatarUrl ?? googleAvatar,
        teacherProfile: devUser.teacherProfile,
      },
    },
  });
}

export const adminCompleteGoogleSchema = z.object({
  challengeToken: z.string().trim().min(20),
  idToken: z.string().trim().min(20),
});

export async function adminVerifyCredentialsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  await ensureBootstrapSuperAdmin();
  const { email, password } = req.body as z.infer<typeof adminLoginSchema>;
  const normalizedEmail = email.toLowerCase();

  if (isMongoConnected()) {
    const user = await User.findOne({
      email: normalizedEmail,
      role: 'admin',
    }).select('+passwordHash');

    if (
      !user ||
      !user.passwordHash ||
      !user.isActive ||
      user.accountStatus !== 'active'
    ) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const challengeToken = signAdminMfaChallengeToken(String(user._id));
    res.status(200).json({
      success: true,
      data: {
        challengeToken,
        email: user.email,
        name: user.name ?? 'Administrator',
      },
    });
    return;
  }

  const devAdmin = Array.from(devAuthStore.users.values()).find(
    (u) => u.role === 'admin' && u.email === normalizedEmail,
  );
  if (
    !devAdmin ||
    !devAdmin.passwordHash ||
    !devAdmin.isActive ||
    devAdmin.accountStatus !== 'active'
  ) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const ok = await bcrypt.compare(password, devAdmin.passwordHash);
  if (!ok) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const challengeToken = signAdminMfaChallengeToken(devAdmin._id);
  res.status(200).json({
    success: true,
    data: {
      challengeToken,
      email: devAdmin.email,
      name: devAdmin.name ?? 'Administrator',
    },
  });
}

export async function adminCompleteGoogleHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { challengeToken, idToken } = req.body as z.infer<
    typeof adminCompleteGoogleSchema
  >;
  const challenge = verifyAdminMfaChallengeToken(challengeToken);
  const verified = await firebaseVerifier.verifyIdToken(idToken);
  const googleAvatar = verified.picture?.trim() || '';

  if (isMongoConnected()) {
    const user = await User.findById(challenge.sub);
    if (
      !user ||
      user.role !== 'admin' ||
      !user.isActive ||
      user.accountStatus !== 'active'
    ) {
      throw new AppError('Administrator account unavailable.', 401, 'ADMIN_UNAUTHORIZED');
    }
    if (user.adminGoogleUid && user.adminGoogleUid !== verified.uid) {
      throw new AppError(
        'This Google account is not authorized for this administrator.',
        403,
        'ADMIN_GOOGLE_MISMATCH',
      );
    }

    user.adminGoogleUid = verified.uid;
    user.lastLoginAt = new Date();
    if (googleAvatar && !user.teacherProfile?.avatarUrl) {
      user.teacherProfile = {
        ...(user.teacherProfile ?? {}),
        subjects: user.teacherProfile?.subjects ?? [],
        avatarUrl: googleAvatar,
      };
    }
    await user.save();

    const resolvedAdminRole: AdminRole = user.adminRole ?? 'super_admin';
    const { accessToken, refreshToken } = await issuePersistentAdminSession(
      { id: String(user._id), role: 'admin' },
      { deviceId: 'admin-web', platform: 'web', ip: req.ip },
    );

    setAdminAuthCookies(res, accessToken, refreshToken);

    res.status(200).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        admin: {
          id: String(user._id),
          email: user.email,
          name: user.name ?? 'Super Admin',
          userRole: 'admin',
          adminRole: resolvedAdminRole,
          profileCompleted: true,
          avatarUrl: user.teacherProfile?.avatarUrl ?? googleAvatar,
          teacherProfile: user.teacherProfile,
        },
      },
    });
    return;
  }

  const devAdmin = devAuthStore.users.get(challenge.sub);
  if (
    !devAdmin ||
    devAdmin.role !== 'admin' ||
    !devAdmin.isActive ||
    devAdmin.accountStatus !== 'active'
  ) {
    throw new AppError('Administrator account unavailable.', 401, 'ADMIN_UNAUTHORIZED');
  }
  if (devAdmin.adminGoogleUid && devAdmin.adminGoogleUid !== verified.uid) {
    throw new AppError(
      'This Google account is not authorized for this administrator.',
      403,
      'ADMIN_GOOGLE_MISMATCH',
    );
  }

  devAdmin.adminGoogleUid = verified.uid;
  devAdmin.lastLoginAt = new Date();
  if (googleAvatar && !devAdmin.teacherProfile?.avatarUrl) {
    devAdmin.teacherProfile = {
      ...(devAdmin.teacherProfile ?? {}),
      subjects: devAdmin.teacherProfile?.subjects ?? [],
      avatarUrl: googleAvatar,
    };
  }

  const resolvedAdminRole: AdminRole = devAdmin.adminRole ?? 'super_admin';
  const { accessToken, refreshToken } = await issuePersistentAdminSession(
    { id: devAdmin._id, role: 'admin' },
    { deviceId: 'admin-web', platform: 'web', ip: req.ip },
  );

  setAdminAuthCookies(res, accessToken, refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken,
      refreshToken,
      admin: {
        id: devAdmin._id,
        email: devAdmin.email,
        name: devAdmin.name ?? 'Super Admin',
        userRole: 'admin',
        adminRole: resolvedAdminRole,
        profileCompleted: true,
        avatarUrl: devAdmin.teacherProfile?.avatarUrl ?? googleAvatar,
        teacherProfile: devAdmin.teacherProfile,
      },
    },
  });
}

export async function adminLoginHandler(
  req: Request,
  res: Response,
): Promise<void> {
  await ensureBootstrapSuperAdmin();
  const { email, password } = req.body as z.infer<typeof adminLoginSchema>;
  const normalizedEmail = email.toLowerCase();

  if (isMongoConnected()) {
    const user = await User.findOne({
      email: normalizedEmail,
      role: { $in: ['admin', 'teacher'] },
    }).select('+passwordHash');

    if (!user || !user.passwordHash || !user.isActive || user.accountStatus !== 'active') {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const userRole = user.role === 'teacher' ? 'teacher' : 'admin';
    const resolvedAdminRole: AdminRole =
      userRole === 'teacher' ? 'teacher' : user.adminRole ?? 'super_admin';
    const { accessToken, refreshToken } = await issuePersistentAdminSession(
      { id: String(user._id), role: userRole },
      { deviceId: 'admin-web', platform: 'web', ip: req.ip },
    );

    setAdminAuthCookies(res, accessToken, refreshToken);

    res.status(200).json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        admin: {
          id: String(user._id),
          email: user.email,
          name: user.name ?? (userRole === 'teacher' ? 'Instructor' : 'Super Admin'),
          userRole,
          adminRole: resolvedAdminRole,
          avatarUrl: user.teacherProfile?.avatarUrl ?? '',
          teacherProfile: user.teacherProfile,
        },
      },
    });
    return;
  }

  const devAdmin = Array.from(devAuthStore.users.values()).find(
    (u) =>
      (u.role === 'admin' || u.role === 'teacher') &&
      u.email === normalizedEmail,
  );
  if (
    !devAdmin ||
    !devAdmin.passwordHash ||
    !devAdmin.isActive ||
    devAdmin.accountStatus !== 'active'
  ) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const ok = await bcrypt.compare(password, devAdmin.passwordHash);
  if (!ok) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  devAdmin.lastLoginAt = new Date();
  const userRole = devAdmin.role === 'teacher' ? 'teacher' : 'admin';
  const resolvedAdminRole: AdminRole =
    userRole === 'teacher' ? 'teacher' : devAdmin.adminRole ?? 'super_admin';
  const { accessToken, refreshToken } = await issuePersistentAdminSession(
    { id: devAdmin._id, role: userRole },
    { deviceId: 'admin-web', platform: 'web', ip: req.ip },
  );

  setAdminAuthCookies(res, accessToken, refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken,
      refreshToken,
      admin: {
        id: devAdmin._id,
        email: devAdmin.email,
        name: devAdmin.name ?? (userRole === 'teacher' ? 'Instructor' : 'Super Admin'),
        userRole,
        adminRole: resolvedAdminRole,
        avatarUrl: devAdmin.teacherProfile?.avatarUrl ?? '',
        teacherProfile: devAdmin.teacherProfile,
      },
    },
  });
}

export async function getMyProfileHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  res.status(200).json({ success: true, data: req.adminUser });
}

export async function updateMyProfileHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const payload = req.body as z.infer<typeof updateTeacherProfileSchema>;
  const existingProfile = req.adminUser.teacherProfile ?? { subjects: [] };
  const nextProfile = {
    ...existingProfile,
    ...(payload.avatarUrl !== undefined ? { avatarUrl: payload.avatarUrl } : {}),
    ...(payload.headline !== undefined ? { headline: payload.headline } : {}),
    ...(payload.bio !== undefined ? { bio: payload.bio } : {}),
    ...(payload.subjects !== undefined ? { subjects: payload.subjects } : {}),
    ...(payload.experienceYears !== undefined
      ? { experienceYears: payload.experienceYears }
      : {}),
    ...(payload.qualification !== undefined
      ? { qualification: payload.qualification }
      : {}),
    ...(payload.city !== undefined ? { city: payload.city } : {}),
  };

  const nextVerificationStatus =
    req.adminUser.userRole === 'teacher' &&
    req.adminUser.teacherVerificationStatus === 'rejected'
      ? 'pending'
      : req.adminUser.teacherVerificationStatus;

  if (isMongoConnected()) {
    const updated = await User.findByIdAndUpdate(
      req.adminUser.id,
      {
        $set: {
          ...(payload.name ? { name: payload.name } : {}),
          profileCompleted: true,
          ...(req.adminUser.userRole === 'teacher'
            ? { teacherVerificationStatus: nextVerificationStatus }
            : {}),
          teacherProfile: nextProfile,
        },
      },
      { new: true },
    )
      .select('-passwordHash')
      .lean();
    if (!updated) throw new AppError('Account not found.', 404, 'NOT_FOUND');

    await recordAdminAudit(req, 'UPDATE_TEACHER_PROFILE', 'teacher_profile', req.adminUser.id);
    res.status(200).json({
      success: true,
      data: {
        id: String(updated._id),
        email: updated.email ?? '',
        name: updated.name ?? req.adminUser.name,
        userRole: updated.role === 'teacher' ? 'teacher' : 'admin',
        adminRole: updated.role === 'teacher' ? 'teacher' : updated.adminRole ?? 'super_admin',
        profileCompleted: true,
        teacherVerificationStatus:
          updated.role === 'teacher'
            ? (updated.teacherVerificationStatus ?? 'pending')
            : 'approved',
        avatarUrl: updated.teacherProfile?.avatarUrl ?? '',
        teacherProfile: updated.teacherProfile,
      },
    });
    return;
  }

  const devUser = devAuthStore.users.get(req.adminUser.id);
  if (!devUser) throw new AppError('Account not found.', 404, 'NOT_FOUND');
  if (payload.name) devUser.name = payload.name;
  devUser.profileCompleted = true;
  if (devUser.role === 'teacher') {
    devUser.teacherVerificationStatus = nextVerificationStatus;
  }
  devUser.teacherProfile = nextProfile;

  await recordAdminAudit(req, 'UPDATE_TEACHER_PROFILE', 'teacher_profile', req.adminUser.id);
  res.status(200).json({
    success: true,
    data: {
      id: devUser._id,
      email: devUser.email ?? '',
      name: devUser.name ?? req.adminUser.name,
      userRole: devUser.role === 'teacher' ? 'teacher' : 'admin',
      adminRole: devUser.role === 'teacher' ? 'teacher' : devUser.adminRole ?? 'super_admin',
      profileCompleted: true,
      teacherVerificationStatus:
        devUser.role === 'teacher'
          ? (devUser.teacherVerificationStatus ?? 'pending')
          : 'approved',
      avatarUrl: devUser.teacherProfile?.avatarUrl ?? '',
      teacherProfile: devUser.teacherProfile,
    },
  });
}

export async function listTeachersHandler(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  if (isMongoConnected()) {
    const [teachers, courses, lessons, enrollments] = await Promise.all([
      User.find({ role: 'teacher' }).select('-passwordHash').sort({ createdAt: -1 }).lean(),
      Course.find({ status: { $ne: 'archived' } })
        .select('title status courseType targetClass price enrollmentCount liveSession createdBy teacherIds createdAt')
        .lean(),
      Lesson.find().select('courseId').lean(),
      Enrollment.find().select('courseId userId').lean(),
    ]);

    const items = teachers.map((t) => {
      const tid = String(t._id);
      const ownedCourses = courses.filter(
        (c) =>
          String(c.createdBy) === tid ||
          (c.teacherIds ?? []).some((id) => String(id) === tid),
      );
      const ownedCourseIdSet = new Set(ownedCourses.map((c) => String(c._id)));
      const lessonsCount = lessons.filter((l) =>
        ownedCourseIdSet.has(String(l.courseId)),
      ).length;
      const enrolledStudents = new Set(
        enrollments
          .filter((e) => ownedCourseIdSet.has(String(e.courseId)))
          .map((e) => String(e.userId)),
      );
      return {
        id: tid,
        name: t.name ?? 'Teacher',
        email: t.email ?? '',
        avatarUrl: t.teacherProfile?.avatarUrl ?? '',
        headline: t.teacherProfile?.headline ?? '',
        bio: t.teacherProfile?.bio ?? '',
        subjects: t.teacherProfile?.subjects ?? [],
        experienceYears: t.teacherProfile?.experienceYears ?? 0,
        qualification: t.teacherProfile?.qualification ?? '',
        city: t.teacherProfile?.city ?? '',
        profileCompleted: Boolean(t.profileCompleted),
        teacherVerificationStatus: t.teacherVerificationStatus ?? 'pending',
        isActive: Boolean(t.isActive),
        accountStatus: t.accountStatus,
        authProvider: t.firebaseUid ? 'google' : 'email',
        courseCount: ownedCourses.length,
        liveCourseCount: ownedCourses.filter((c) => c.liveSession?.isLive).length,
        lessonsCount,
        enrolledStudentsCount: enrolledStudents.size,
        lastLoginAt: t.lastLoginAt ?? t.createdAt,
        createdAt: t.createdAt,
        courses: ownedCourses.map((c) => ({
          id: String(c._id),
          title: c.title,
          status: c.status,
          courseType: c.courseType,
          targetClass: c.targetClass,
          price: c.price,
          enrollmentCount: c.enrollmentCount ?? 0,
          isLive: Boolean(c.liveSession?.isLive),
        })),
      };
    });
    res.status(200).json({ success: true, data: items });
    return;
  }

  const courses = Array.from(devAuthStore.courses.values()).filter(
    (c) => c.status !== 'archived',
  );
  const lessons = Array.from(devAuthStore.lessons.values());
  const enrollments = Array.from(devAuthStore.enrollments.values());

  const items = Array.from(devAuthStore.users.values())
    .filter((u) => u.role === 'teacher')
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    .map((t) => {
      const ownedCourses = courses.filter((c) => c.createdBy === t._id);
      const ownedCourseIdSet = new Set(ownedCourses.map((c) => c._id));
      const lessonsCount = lessons.filter((l) => ownedCourseIdSet.has(l.courseId)).length;
      const enrolledStudents = new Set(
        enrollments
          .filter((e) => ownedCourseIdSet.has(e.courseId))
          .map((e) => e.userId),
      );
      return {
        id: t._id,
        name: t.name ?? 'Teacher',
        email: t.email ?? '',
        avatarUrl: t.teacherProfile?.avatarUrl ?? '',
        headline: t.teacherProfile?.headline ?? '',
        bio: t.teacherProfile?.bio ?? '',
        subjects: t.teacherProfile?.subjects ?? [],
        experienceYears: t.teacherProfile?.experienceYears ?? 0,
        qualification: t.teacherProfile?.qualification ?? '',
        city: t.teacherProfile?.city ?? '',
        profileCompleted: Boolean(t.profileCompleted),
        teacherVerificationStatus: t.teacherVerificationStatus ?? 'pending',
        isActive: Boolean(t.isActive),
        accountStatus: t.accountStatus,
        authProvider: t.firebaseUid ? 'google' : 'email',
        courseCount: ownedCourses.length,
        liveCourseCount: ownedCourses.filter((c) => c.liveSession?.isLive).length,
        lessonsCount,
        enrolledStudentsCount: enrolledStudents.size,
        lastLoginAt: t.lastLoginAt,
        createdAt: t.createdAt ?? t.lastLoginAt,
        courses: ownedCourses.map((c) => ({
          id: c._id,
          title: c.title,
          status: c.status,
          courseType: c.courseType,
          targetClass: c.targetClass,
          price: c.price,
          enrollmentCount: c.enrollmentCount ?? 0,
          isLive: Boolean(c.liveSession?.isLive),
        })),
      };
    });
  res.status(200).json({ success: true, data: items });
}

export const updateTeacherStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

export async function updateTeacherStatusHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const { status } = req.body as z.infer<typeof updateTeacherStatusSchema>;
  const isActive = status === 'active';

  if (isMongoConnected()) {
    const updated = await User.findOneAndUpdate(
      { _id: id, role: 'teacher' },
      { $set: { accountStatus: status, isActive } },
      { new: true },
    )
      .select('-passwordHash')
      .lean();
    if (!updated) throw new AppError('Teacher account not found.', 404, 'NOT_FOUND');
    await recordAdminAudit(req, 'UPDATE_TEACHER_STATUS', 'teacher', id, { status });
    res.status(200).json({
      success: true,
      data: { id: String(updated._id), accountStatus: updated.accountStatus, isActive },
    });
    return;
  }

  const devUser = devAuthStore.users.get(id);
  if (!devUser || devUser.role !== 'teacher') {
    throw new AppError('Teacher account not found.', 404, 'NOT_FOUND');
  }
  devUser.accountStatus = status;
  devUser.isActive = isActive;
  await recordAdminAudit(req, 'UPDATE_TEACHER_STATUS', 'teacher', id, { status });
  res.status(200).json({
    success: true,
    data: { id: devUser._id, accountStatus: devUser.accountStatus, isActive },
  });
}

export const verifyTeacherSchema = z.object({
  verificationStatus: z.enum(['approved', 'rejected', 'pending']),
});

export async function verifyTeacherHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const { verificationStatus } = req.body as z.infer<typeof verifyTeacherSchema>;

  if (isMongoConnected()) {
    const updated = await User.findOneAndUpdate(
      { _id: id, role: 'teacher' },
      { $set: { teacherVerificationStatus: verificationStatus } },
      { new: true },
    )
      .select('-passwordHash')
      .lean();
    if (!updated) throw new AppError('Teacher account not found.', 404, 'NOT_FOUND');
    await recordAdminAudit(req, 'VERIFY_TEACHER', 'teacher', id, {
      verificationStatus,
    });
    res.status(200).json({
      success: true,
      data: {
        id: String(updated._id),
        teacherVerificationStatus: updated.teacherVerificationStatus,
      },
    });
    return;
  }

  const devUser = devAuthStore.users.get(id);
  if (!devUser || devUser.role !== 'teacher') {
    throw new AppError('Teacher account not found.', 404, 'NOT_FOUND');
  }
  devUser.teacherVerificationStatus = verificationStatus;
  await recordAdminAudit(req, 'VERIFY_TEACHER', 'teacher', id, {
    verificationStatus,
  });
  res.status(200).json({
    success: true,
    data: {
      id: devUser._id,
      teacherVerificationStatus: devUser.teacherVerificationStatus,
    },
  });
}

export async function adminRefreshHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const bodyToken = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
  const cookieToken = req.cookies?.[ADMIN_REFRESH_COOKIE] as string | undefined;
  const token = bodyToken || cookieToken;

  if (!token) {
    throw new AppError('Refresh token is required.', 401, 'ADMIN_UNAUTHORIZED');
  }

  const result = await rotateAdminRefreshSession(token, { ip: req.ip });
  setAdminAuthCookies(res, result.accessToken, result.refreshToken);

  res.status(200).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      admin: result.admin,
    },
  });
}

export async function adminLogoutHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (req.adminUser) {
    await revokeAdminSession(req.adminUser.id, req.adminUser.sessionId).catch(
      () => {},
    );
  }
  await recordAdminAudit(req, 'ADMIN_LOGOUT', 'admin_session');
  res.clearCookie(ADMIN_COOKIE);
  res.clearCookie(ADMIN_REFRESH_COOKIE);
  res.status(200).json({ success: true });
}

export async function adminMeHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Admin authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  res.status(200).json({ success: true, data: req.adminUser });
}

export async function getDashboardHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const teacherScopeId = getEffectiveTeacherScopeId(req);

  if (isMongoConnected()) {
    const courseQuery: Record<string, unknown> = { status: { $ne: 'archived' } };
    if (teacherScopeId) {
      courseQuery.$or = [
        { createdBy: teacherScopeId },
        { teacherIds: teacherScopeId },
      ];
    }
    const courses = await Course.find(courseQuery)
      .sort({ enrollmentCount: -1 })
      .lean();
    const scopedCourseIds = courses.map((c) => c._id);

    const [enrollments, lessons, campaigns, appCfg] = await Promise.all([
      teacherScopeId
        ? Enrollment.find({ courseId: { $in: scopedCourseIds } }).lean()
        : Enrollment.find().lean(),
      teacherScopeId
        ? Lesson.find({ courseId: { $in: scopedCourseIds } }).lean()
        : Lesson.find().lean(),
      teacherScopeId
        ? NotificationCampaign.find({ createdBy: teacherScopeId })
            .sort({ createdAt: -1 })
            .limit(8)
            .lean()
        : NotificationCampaign.find().sort({ createdAt: -1 }).limit(8).lean(),
      AppConfig.findOneAndUpdate(
        { singletonKey: 'global' },
        { $setOnInsert: { singletonKey: 'global' } },
        { new: true, upsert: true },
      ).lean(),
    ]);

    const enrolledStudentIds = Array.from(
      new Set(enrollments.map((e) => String(e.userId))),
    );

    const [students, sessions] = await Promise.all([
      teacherScopeId
        ? User.find({ role: 'student', _id: { $in: enrolledStudentIds } })
            .sort({ createdAt: -1 })
            .lean()
        : User.find({ role: 'student' }).sort({ createdAt: -1 }).lean(),
      teacherScopeId
        ? Session.find({ userId: { $in: enrolledStudentIds } })
            .sort({ lastUsedAt: -1 })
            .limit(20)
            .populate('userId', 'name phone email')
            .lean()
        : Session.find()
            .sort({ lastUsedAt: -1 })
            .limit(20)
            .populate('userId', 'name phone email')
            .lean(),
    ]);

    const totalStudents = students.length;
    const activeStudents = students.filter(
      (s) => s.isActive && s.accountStatus === 'active',
    ).length;
    const inactiveStudents = totalStudents - activeStudents;
    const loggedInToday = students.filter(
      (s) => s.lastLoginAt && new Date(s.lastLoginAt) >= todayStart,
    ).length;

    const totalCourses = courses.length;
    const ongoingCourses = courses.filter((c) => c.courseType === 'Ongoing').length;
    const recordedCourses = courses.filter((c) => c.courseType === 'Recorded').length;
    const totalVideos = lessons.filter((l) => Boolean(l.videoUrl || l.videoKey)).length;
    const totalPdfs = lessons.reduce(
      (acc, l) => acc + (l.pdfResources?.length ?? (l.pdfKey ? 1 : 0)),
      0,
    );

    const dailySeries = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - idx));
      const dayStr = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
      const count = students.filter((s) => {
        const cd = new Date(s.createdAt);
        return (
          cd.getFullYear() === d.getFullYear() &&
          cd.getMonth() === d.getMonth() &&
          cd.getDate() === d.getDate()
        );
      }).length;
      const logins = students.filter((s) => {
        if (!s.lastLoginAt) return false;
        const ld = new Date(s.lastLoginAt);
        return (
          ld.getFullYear() === d.getFullYear() &&
          ld.getMonth() === d.getMonth() &&
          ld.getDate() === d.getDate()
        );
      }).length;
      return { label: dayStr, registrations: count, activeUsers: logins };
    });

    const weeklySeries = Array.from({ length: 4 }, (_, idx) => {
      const end = new Date();
      end.setDate(end.getDate() - (3 - idx) * 7);
      const start = new Date(end);
      start.setDate(end.getDate() - 7);
      const count = students.filter((s) => {
        const cd = new Date(s.createdAt);
        return cd >= start && cd <= end;
      }).length;
      return { label: `Week ${idx + 1}`, registrations: count };
    });

    const monthlySeries = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (5 - idx));
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      const count = students.filter((s) => {
        const cd = new Date(s.createdAt);
        return cd.getFullYear() === d.getFullYear() && cd.getMonth() === d.getMonth();
      }).length;
      return { label, registrations: count };
    });

    res.status(200).json({
      success: true,
      data: {
        cards: {
          totalRegisteredStudents: totalStudents,
          activeStudents,
          inactiveStudents,
          totalCourses,
          ongoingCourses,
          recordedCourses,
          totalVideos,
          totalPdfs,
          totalAppDownloads: appCfg?.totalDownloads ?? 1280,
          currentAppVersion: appCfg?.latestVersion ?? '1.0.0',
          studentsLoggedInToday: loggedInToday,
        },
        analytics: {
          daily: dailySeries,
          weekly: weeklySeries,
          monthly: monthlySeries,
          totalEnrollments: enrollments.length,
          popularCourses: courses.slice(0, 5).map((c) => ({
            id: String(c._id),
            title: c.title,
            courseType: c.courseType,
            targetClass: c.targetClass,
            price: c.price,
            enrollments: c.enrollmentCount ?? 0,
            status: c.status,
          })),
        },
        recentStudents: students.slice(0, 6).map((s) => ({
          id: String(s._id),
          name: s.name ?? 'New Student',
          phone: s.phone ?? '',
          email: s.email ?? '',
          profileCompleted: s.profileCompleted,
          accountStatus: s.accountStatus,
          platform: s.platform ?? 'android',
          appVersion: s.appVersion ?? '1.0.0',
          createdAt: s.createdAt,
        })),
        recentLogins: sessions.slice(0, 8).map((sess) => {
          const u = sess.userId as unknown as {
            _id?: string;
            name?: string;
            phone?: string;
          } | null;
          return {
            id: String(sess._id),
            studentName: u?.name ?? 'Student',
            phone: u?.phone ?? '',
            deviceName: sess.deviceName ?? 'Mobile Device',
            platform: sess.platform ?? 'android',
            lastUsedAt: sess.lastUsedAt,
          };
        }),
        latestNotifications: campaigns.map((c) => ({
          id: String(c._id),
          title: c.title,
          type: c.type,
          targetAudience: c.targetAudience,
          status: c.status,
          stats: c.stats,
          createdAt: c.createdAt,
        })),
      },
    });
    return;
  }

  // Dev in-memory store
  const allDevCourses = Array.from(devAuthStore.courses.values()).filter(
    (c) => c.status !== 'archived',
  );
  const courses = teacherScopeId
    ? allDevCourses.filter((c) => c.createdBy === teacherScopeId)
    : allDevCourses;
  const scopedCourseIds = new Set(courses.map((c) => c._id));
  const allDevEnrollments = Array.from(devAuthStore.enrollments.values());
  const scopedEnrollments = teacherScopeId
    ? allDevEnrollments.filter((e) => scopedCourseIds.has(e.courseId))
    : allDevEnrollments;
  const enrolledStudentIds = new Set(scopedEnrollments.map((e) => e.userId));

  const students = Array.from(devAuthStore.users.values())
    .filter(
      (u) =>
        u.role === 'student' &&
        (!teacherScopeId || enrolledStudentIds.has(u._id)),
    )
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  const lessons = Array.from(devAuthStore.lessons.values()).filter(
    (l) => !teacherScopeId || scopedCourseIds.has(l.courseId),
  );
  const sessions = Array.from(devAuthStore.sessions.values())
    .filter((s) => !teacherScopeId || enrolledStudentIds.has(s.userId))
    .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  const campaigns = teacherScopeId
    ? []
    : Array.from(devAuthStore.campaigns.values()).sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );

  const totalStudents = students.length;
  const activeStudents = students.filter(
    (s) => s.isActive && s.accountStatus === 'active',
  ).length;
  const loggedInToday = students.filter(
    (s) => s.lastLoginAt && s.lastLoginAt >= todayStart,
  ).length;
  const totalPdfs = lessons.reduce((acc, l) => acc + l.pdfResources.length, 0);

  const dailySeries = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const label = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
    const count = students.filter((s) => {
      const cd = s.createdAt ?? s.lastLoginAt;
      return (
        cd.getFullYear() === d.getFullYear() &&
        cd.getMonth() === d.getMonth() &&
        cd.getDate() === d.getDate()
      );
    }).length;
    const logins = students.filter(
      (s) =>
        s.lastLoginAt.getFullYear() === d.getFullYear() &&
        s.lastLoginAt.getMonth() === d.getMonth() &&
        s.lastLoginAt.getDate() === d.getDate(),
    ).length;
    return { label, registrations: count, activeUsers: logins };
  });

  res.status(200).json({
    success: true,
    data: {
      cards: {
        totalRegisteredStudents: totalStudents,
        activeStudents,
        inactiveStudents: totalStudents - activeStudents,
        totalCourses: courses.length,
        ongoingCourses: courses.filter((c) => c.courseType === 'Ongoing').length,
        recordedCourses: courses.filter((c) => c.courseType === 'Recorded').length,
        totalVideos: lessons.length,
        totalPdfs,
        totalAppDownloads: devAuthStore.appConfig.totalDownloads,
        currentAppVersion: devAuthStore.appConfig.latestVersion,
        studentsLoggedInToday: loggedInToday,
      },
      analytics: {
        daily: dailySeries,
        weekly: [
          { label: 'Week 1', registrations: 0 },
          { label: 'Week 2', registrations: 0 },
          { label: 'Week 3', registrations: 0 },
          { label: 'Week 4', registrations: totalStudents },
        ],
        monthly: [
          { label: 'Jul', registrations: 0 },
          { label: 'Aug', registrations: 0 },
          { label: 'Sep', registrations: 0 },
          { label: 'Oct', registrations: 0 },
          { label: 'Nov', registrations: 0 },
          { label: 'Dec', registrations: totalStudents },
        ],
        totalEnrollments: scopedEnrollments.length,
        popularCourses: [...courses]
          .sort((a, b) => b.enrollmentCount - a.enrollmentCount)
          .slice(0, 5)
          .map((c) => ({
            id: c._id,
            title: c.title,
            courseType: c.courseType,
            targetClass: c.targetClass,
            price: c.price,
            enrollments: c.enrollmentCount,
            status: c.status,
          })),
      },
      recentStudents: students.slice(0, 6).map((s) => ({
        id: s._id,
        name: s.name ?? 'New Student',
        phone: s.phone ?? '',
        email: s.email ?? '',
        profileCompleted: s.profileCompleted,
        accountStatus: s.accountStatus,
        platform: s.platform ?? 'android',
        appVersion: s.appVersion ?? '1.0.0',
        createdAt: s.createdAt ?? s.lastLoginAt,
      })),
      recentLogins: sessions.slice(0, 8).map((sess) => {
        const u = devAuthStore.users.get(sess.userId);
        return {
          id: sess._id,
          studentName: u?.name ?? 'Student',
          phone: u?.phone ?? '',
          deviceName: sess.deviceName ?? 'Mobile Device',
          platform: sess.platform ?? 'android',
          lastUsedAt: sess.lastUsedAt,
        };
      }),
      latestNotifications: campaigns.slice(0, 8).map((c) => ({
        id: c._id,
        title: c.title,
        type: c.type,
        targetAudience: c.targetAudience,
        status: c.status,
        stats: c.stats,
        createdAt: c.createdAt,
      })),
    },
  });
}

export async function listStudentsHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const statusFilter = String(req.query.status ?? 'all');
  const versionFilter = String(req.query.appVersion ?? 'all');
  const dateFrom = req.query.dateFrom ? new Date(String(req.query.dateFrom)) : null;
  const dateTo = req.query.dateTo ? new Date(String(req.query.dateTo)) : null;

  const teacherScopeId = getEffectiveTeacherScopeId(req);

  if (isMongoConnected()) {
    const query: Record<string, unknown> = { role: 'student' };
    if (teacherScopeId) {
      const teacherCourses = await Course.find({
        $or: [{ createdBy: teacherScopeId }, { teacherIds: teacherScopeId }],
      })
        .select('_id')
        .lean();
      const teacherCourseIds = teacherCourses.map((c) => c._id);
      const teacherEnrollments = await Enrollment.find({
        courseId: { $in: teacherCourseIds },
      })
        .select('userId')
        .lean();
      const allowedUserIds = Array.from(
        new Set(teacherEnrollments.map((e) => String(e.userId))),
      );
      query._id = { $in: allowedUserIds };
    }
    if (statusFilter === 'active') {
      query.accountStatus = 'active';
      query.isActive = true;
    } else if (statusFilter === 'suspended' || statusFilter === 'inactive') {
      query.accountStatus = { $in: ['suspended', 'deleted'] };
    }
    if (versionFilter !== 'all' && versionFilter) {
      query.appVersion = versionFilter;
    }
    if (dateFrom || dateTo) {
      const createdAt: Record<string, Date> = {};
      if (dateFrom && !Number.isNaN(dateFrom.getTime())) createdAt.$gte = dateFrom;
      if (dateTo && !Number.isNaN(dateTo.getTime())) createdAt.$lte = dateTo;
      if (Object.keys(createdAt).length > 0) query.createdAt = createdAt;
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [total, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = users.map((u) => u._id);
    const [profiles, sessions, enrollments] = await Promise.all([
      StudentProfile.find({ userId: { $in: userIds } }).lean(),
      Session.find({ userId: { $in: userIds } }).sort({ lastUsedAt: -1 }).lean(),
      Enrollment.find({ userId: { $in: userIds } }).lean(),
    ]);

    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));

    const items = users.map((u) => {
      const uid = String(u._id);
      const prof = profileMap.get(uid);
      const userSessions = sessions.filter((s) => String(s.userId) === uid);
      const latestSession = userSessions[0];
      const userEnrollments = enrollments.filter((e) => String(e.userId) === uid);

      return {
        id: uid,
        studentId: `STU-${uid.slice(-6).toUpperCase()}`,
        name: u.name ?? prof?.educationLevel ?? 'Student',
        phone: u.phone ?? '',
        email: u.email ?? '',
        avatarUrl: prof?.avatarUrl ?? '',
        state: prof?.state ?? '',
        educationLevel: prof?.educationLevel ?? '',
        registrationDate: u.createdAt,
        profileCompleted: u.profileCompleted,
        accountStatus: u.accountStatus,
        enrolledCoursesCount: userEnrollments.length || (u.enrolledCourseIds?.length ?? 0),
        subscriptionStatus: u.subscriptionStatus ?? 'free',
        lastLoginAt: u.lastLoginAt ?? latestSession?.lastUsedAt ?? null,
        deviceName: latestSession?.deviceName ?? 'Mobile Device',
        platform: u.platform ?? latestSession?.platform ?? 'android',
        appVersion: u.appVersion ?? latestSession?.appVersion ?? '1.0.0',
        loginCount: userSessions.length,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
    return;
  }

  // Dev in-memory store
  let allowedDevStudentIds: Set<string> | null = null;
  if (teacherScopeId) {
    const teacherCourseIds = new Set(
      Array.from(devAuthStore.courses.values())
        .filter((c) => c.createdBy === teacherScopeId)
        .map((c) => c._id),
    );
    allowedDevStudentIds = new Set(
      Array.from(devAuthStore.enrollments.values())
        .filter((e) => teacherCourseIds.has(e.courseId))
        .map((e) => e.userId),
    );
  }

  let users = Array.from(devAuthStore.users.values()).filter(
    (u) =>
      u.role === 'student' &&
      (!allowedDevStudentIds || allowedDevStudentIds.has(u._id)),
  );
  if (statusFilter === 'active') {
    users = users.filter((u) => u.accountStatus === 'active' && u.isActive);
  } else if (statusFilter === 'suspended' || statusFilter === 'inactive') {
    users = users.filter((u) => u.accountStatus !== 'active' || !u.isActive);
  }
  if (versionFilter !== 'all' && versionFilter) {
    users = users.filter((u) => (u.appVersion ?? '1.0.0') === versionFilter);
  }
  if (dateFrom && !Number.isNaN(dateFrom.getTime())) {
    users = users.filter((u) => (u.createdAt ?? u.lastLoginAt) >= dateFrom);
  }
  if (dateTo && !Number.isNaN(dateTo.getTime())) {
    users = users.filter((u) => (u.createdAt ?? u.lastLoginAt) <= dateTo);
  }
  if (search) {
    users = users.filter(
      (u) =>
        (u.name ?? '').toLowerCase().includes(search) ||
        (u.phone ?? '').toLowerCase().includes(search) ||
        (u.email ?? '').toLowerCase().includes(search) ||
        u._id.toLowerCase().includes(search),
    );
  }

  users.sort(
    (a, b) =>
      (b.createdAt ?? b.lastLoginAt).getTime() -
      (a.createdAt ?? a.lastLoginAt).getTime(),
  );

  const total = users.length;
  const paged = users.slice((page - 1) * limit, page * limit);
  const allSessions = Array.from(devAuthStore.sessions.values()).sort(
    (a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime(),
  );
  const allEnrollments = Array.from(devAuthStore.enrollments.values());

  const items = paged.map((u) => {
    const prof = devAuthStore.profiles.get(u._id);
    const userSessions = allSessions.filter((s) => s.userId === u._id);
    const latestSession = userSessions[0];
    const userEnrollments = allEnrollments.filter((e) => e.userId === u._id);
    return {
      id: u._id,
      studentId: `STU-${u._id.slice(-6).toUpperCase()}`,
      name: u.name ?? prof?.name ?? 'Student',
      phone: u.phone ?? '',
      email: u.email ?? '',
      avatarUrl: prof?.avatarUrl ?? '',
      state: prof?.state ?? '',
      educationLevel: prof?.educationLevel ?? '',
      registrationDate: u.createdAt ?? u.lastLoginAt,
      profileCompleted: u.profileCompleted,
      accountStatus: u.accountStatus,
      enrolledCoursesCount: userEnrollments.length,
      subscriptionStatus: u.subscriptionStatus ?? 'free',
      lastLoginAt: u.lastLoginAt,
      deviceName: latestSession?.deviceName ?? 'Mobile Device',
      platform: u.platform ?? latestSession?.platform ?? 'android',
      appVersion: u.appVersion ?? latestSession?.appVersion ?? '1.0.0',
      loginCount: userSessions.length,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
}

export async function exportStudentsCsvHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  await recordAdminAudit(req, 'EXPORT_STUDENTS_CSV', 'student');

  const escapeCsv = (val: unknown): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Student ID',
    'Full Name',
    'Phone',
    'Email',
    'Account Status',
    'Profile Completed',
    'Subscription',
    'Platform',
    'App Version',
    'Registered At',
    'Last Login At',
  ];

  const rows: string[][] = [];

  if (isMongoConnected()) {
    const users = await User.find({ role: 'student' }).sort({ createdAt: -1 }).lean();
    for (const u of users) {
      rows.push([
        `STU-${String(u._id).slice(-6).toUpperCase()}`,
        u.name ?? '',
        u.phone ?? '',
        u.email ?? '',
        u.accountStatus,
        String(u.profileCompleted),
        u.subscriptionStatus ?? 'free',
        u.platform ?? 'android',
        u.appVersion ?? '1.0.0',
        u.createdAt ? new Date(u.createdAt).toISOString() : '',
        u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : '',
      ]);
    }
  } else {
    for (const u of devAuthStore.users.values()) {
      if (u.role !== 'student') continue;
      rows.push([
        `STU-${u._id.slice(-6).toUpperCase()}`,
        u.name ?? '',
        u.phone ?? '',
        u.email ?? '',
        u.accountStatus,
        String(u.profileCompleted),
        u.subscriptionStatus ?? 'free',
        u.platform ?? 'android',
        u.appVersion ?? '1.0.0',
        (u.createdAt ?? u.lastLoginAt).toISOString(),
        u.lastLoginAt.toISOString(),
      ]);
    }
  }

  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCsv).join(','))
    .join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="pranavone-students.csv"');
  res.status(200).send(csv);
}

export async function getStudentDetailHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');

  if (isMongoConnected()) {
    const user = await User.findOne({ _id: id, role: 'student' }).lean();
    if (!user) throw new AppError('Student not found.', 404, 'NOT_FOUND');

    const [profile, sessions, enrollments] = await Promise.all([
      StudentProfile.findOne({ userId: user._id }).lean(),
      Session.find({ userId: user._id })
        .select('-refreshTokenHash')
        .sort({ lastUsedAt: -1 })
        .limit(25)
        .lean(),
      Enrollment.find({ userId: user._id }).sort({ enrolledAt: -1 }).lean(),
    ]);

    const latestSession = sessions[0];

    res.status(200).json({
      success: true,
      data: {
        id: String(user._id),
        studentId: `STU-${String(user._id).slice(-6).toUpperCase()}`,
        name: user.name ?? 'Student',
        phone: user.phone ?? '',
        email: user.email ?? '',
        accountStatus: user.accountStatus,
        profileCompleted: user.profileCompleted,
        subscriptionStatus: user.subscriptionStatus ?? 'free',
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt ?? latestSession?.lastUsedAt ?? null,
        profile: {
          avatarUrl: profile?.avatarUrl ?? '',
          bio: profile?.bio ?? '',
          state: profile?.state ?? '',
          city: profile?.city ?? '',
          educationLevel: profile?.educationLevel ?? '',
          subjects: profile?.subjects ?? [],
          language: profile?.language ?? 'en',
        },
        device: {
          deviceName: latestSession?.deviceName ?? 'Mobile Device',
          platform: user.platform ?? latestSession?.platform ?? 'android',
          appVersion: user.appVersion ?? latestSession?.appVersion ?? '1.0.0',
        },
        enrollments,
        payments: enrollments.map((e) => ({
          id: String(e._id),
          courseTitle: e.courseTitle,
          amount: e.amountPaid,
          currency: e.currency,
          status: e.paymentStatus,
          transactionId: e.transactionId ?? `TXN-${String(e._id).slice(-6).toUpperCase()}`,
          paidAt: e.enrolledAt,
        })),
        loginHistory: sessions.map((s) => ({
          id: String(s._id),
          deviceName: s.deviceName ?? 'Mobile Device',
          platform: s.platform ?? 'android',
          appVersion: s.appVersion ?? '1.0.0',
          ip: s.ip ?? '',
          revoked: s.revoked,
          createdAt: s.createdAt,
          lastUsedAt: s.lastUsedAt,
        })),
      },
    });
    return;
  }

  const devUser = devAuthStore.users.get(id);
  if (!devUser || devUser.role !== 'student') {
    throw new AppError('Student not found.', 404, 'NOT_FOUND');
  }
  const prof = devAuthStore.profiles.get(id);
  const sessions = Array.from(devAuthStore.sessions.values())
    .filter((s) => s.userId === id)
    .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  const enrollments = Array.from(devAuthStore.enrollments.values()).filter(
    (e) => e.userId === id,
  );
  const latestSession = sessions[0];

  res.status(200).json({
    success: true,
    data: {
      id: devUser._id,
      studentId: `STU-${devUser._id.slice(-6).toUpperCase()}`,
      name: devUser.name ?? prof?.name ?? 'Student',
      phone: devUser.phone ?? '',
      email: devUser.email ?? '',
      accountStatus: devUser.accountStatus,
      profileCompleted: devUser.profileCompleted,
      subscriptionStatus: devUser.subscriptionStatus ?? 'free',
      createdAt: devUser.createdAt ?? devUser.lastLoginAt,
      lastLoginAt: devUser.lastLoginAt,
      profile: {
        avatarUrl: prof?.avatarUrl ?? '',
        bio: prof?.bio ?? '',
        state: prof?.state ?? '',
        city: '',
        educationLevel: prof?.educationLevel ?? '',
        subjects: prof?.subjects ?? [],
        language: 'en',
      },
      device: {
        deviceName: latestSession?.deviceName ?? 'Mobile Device',
        platform: devUser.platform ?? latestSession?.platform ?? 'android',
        appVersion: devUser.appVersion ?? latestSession?.appVersion ?? '1.0.0',
      },
      enrollments,
      payments: enrollments.map((e) => ({
        id: e._id,
        courseTitle: e.courseTitle,
        amount: e.amountPaid,
        currency: e.currency,
        status: e.paymentStatus,
        transactionId: e.transactionId ?? `TXN-${e._id.slice(-6).toUpperCase()}`,
        paidAt: e.enrolledAt,
      })),
      loginHistory: sessions.map((s) => ({
        id: s._id,
        deviceName: s.deviceName ?? 'Mobile Device',
        platform: s.platform ?? 'android',
        appVersion: s.appVersion ?? '1.0.0',
        ip: s.ip ?? '',
        revoked: s.revoked,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
      })),
    },
  });
}

export const updateStudentStatusSchema = z.object({
  accountStatus: z.enum(['active', 'suspended']),
});

export async function updateStudentStatusHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const { accountStatus } = req.body as z.infer<typeof updateStudentStatusSchema>;
  const isActive = accountStatus === 'active';

  if (isMongoConnected()) {
    const user = await User.findOneAndUpdate(
      { _id: id, role: 'student' },
      { $set: { accountStatus, isActive } },
      { new: true },
    );
    if (!user) throw new AppError('Student not found.', 404, 'NOT_FOUND');

    if (!isActive) {
      await Session.updateMany(
        { userId: user._id, revoked: false },
        { $set: { revoked: true, revokedAt: new Date() } },
      );
    }
  } else {
    const devUser = devAuthStore.users.get(id);
    if (!devUser || devUser.role !== 'student') {
      throw new AppError('Student not found.', 404, 'NOT_FOUND');
    }
    devUser.accountStatus = accountStatus;
    devUser.isActive = isActive;
    if (!isActive) {
      for (const sess of devAuthStore.sessions.values()) {
        if (sess.userId === id && !sess.revoked) {
          sess.revoked = true;
          sess.revokedAt = new Date();
        }
      }
    }
  }

  await recordAdminAudit(req, 'UPDATE_STUDENT_STATUS', 'student', id, {
    accountStatus,
  });

  res.status(200).json({ success: true, data: { id, accountStatus } });
}

export const updateAppConfigSchema = z.object({
  androidVersion: z.string().trim().min(1).max(32),
  iosVersion: z.string().trim().min(1).max(32),
  minSupportedVersion: z.string().trim().min(1).max(32),
  latestVersion: z.string().trim().min(1).max(32),
  totalDownloads: z.number().int().min(0).optional(),
  updateMode: z.enum(['none', 'optional', 'mandatory']),
  announcementTitle: z.string().trim().min(1).max(160),
  updateMessage: z.string().trim().min(1).max(600),
  playStoreUrl: z.string().trim().url(),
  appStoreUrl: z.string().trim().url(),
});

export async function getAppConfigHandler(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  if (isMongoConnected()) {
    const [cfg, students] = await Promise.all([
      AppConfig.findOneAndUpdate(
        { singletonKey: 'global' },
        { $setOnInsert: { singletonKey: 'global' } },
        { new: true, upsert: true },
      ).lean(),
      User.find({ role: 'student' }).select('appVersion platform').lean(),
    ]);

    const minVer = cfg?.minSupportedVersion ?? '1.0.0';
    const latestVer = cfg?.latestVersion ?? '1.0.0';
    const versionCounts: Record<string, number> = {};
    let outdatedUsers = 0;

    for (const s of students) {
      const v = s.appVersion || '1.0.0';
      versionCounts[v] = (versionCounts[v] ?? 0) + 1;
      if (compareSemver(v, latestVer) < 0 || compareSemver(v, minVer) < 0) {
        outdatedUsers += 1;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        config: cfg,
        versionBreakdown: Object.entries(versionCounts).map(([version, users]) => ({
          version,
          users,
          isOutdated: compareSemver(version, latestVer) < 0,
          belowMinimum: compareSemver(version, minVer) < 0,
        })),
        outdatedUsers,
        totalTrackedUsers: students.length,
      },
    });
    return;
  }

  const cfg = devAuthStore.appConfig;
  const students = Array.from(devAuthStore.users.values()).filter(
    (u) => u.role === 'student',
  );
  const versionCounts: Record<string, number> = {};
  let outdatedUsers = 0;

  for (const s of students) {
    const v = s.appVersion || '1.0.0';
    versionCounts[v] = (versionCounts[v] ?? 0) + 1;
    if (
      compareSemver(v, cfg.latestVersion) < 0 ||
      compareSemver(v, cfg.minSupportedVersion) < 0
    ) {
      outdatedUsers += 1;
    }
  }

  res.status(200).json({
    success: true,
    data: {
      config: cfg,
      versionBreakdown: Object.entries(versionCounts).map(([version, users]) => ({
        version,
        users,
        isOutdated: compareSemver(version, cfg.latestVersion) < 0,
        belowMinimum: compareSemver(version, cfg.minSupportedVersion) < 0,
      })),
      outdatedUsers,
      totalTrackedUsers: students.length,
    },
  });
}

export async function updateAppConfigHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const payload = req.body as z.infer<typeof updateAppConfigSchema>;

  if (isMongoConnected()) {
    const updated = await AppConfig.findOneAndUpdate(
      { singletonKey: 'global' },
      {
        $set: {
          ...payload,
          ...(req.adminUser ? { updatedBy: req.adminUser.id } : {}),
        },
      },
      { new: true, upsert: true },
    ).lean();
    await recordAdminAudit(req, 'UPDATE_APP_CONFIG', 'app_config', 'global', payload);
    res.status(200).json({ success: true, data: updated });
    return;
  }

  devAuthStore.appConfig = {
    ...devAuthStore.appConfig,
    ...payload,
    totalDownloads: payload.totalDownloads ?? devAuthStore.appConfig.totalDownloads,
    updatedAt: new Date(),
  };
  await recordAdminAudit(req, 'UPDATE_APP_CONFIG', 'app_config', 'global', payload);
  res.status(200).json({ success: true, data: devAuthStore.appConfig });
}

export const createAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  adminRole: z.enum([
    'super_admin',
    'course_manager',
    'student_manager',
    'notification_manager',
  ]),
});

export const updateAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  adminRole: z
    .enum([
      'super_admin',
      'course_manager',
      'student_manager',
      'notification_manager',
    ])
    .optional(),
  accountStatus: z.enum(['active', 'suspended']).optional(),
});

export async function listAdminUsersHandler(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  await ensureBootstrapSuperAdmin();
  if (isMongoConnected()) {
    const admins = await User.find({ role: 'admin' })
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({
      success: true,
      data: admins.map((a) => ({
        id: String(a._id),
        name: a.name ?? 'Admin',
        email: a.email ?? '',
        adminRole: a.adminRole ?? 'super_admin',
        accountStatus: a.accountStatus,
        lastLoginAt: a.lastLoginAt ?? null,
        createdAt: a.createdAt,
      })),
    });
    return;
  }

  const admins = Array.from(devAuthStore.users.values())
    .filter((u) => u.role === 'admin')
    .map((a) => ({
      id: a._id,
      name: a.name ?? 'Admin',
      email: a.email ?? '',
      adminRole: a.adminRole ?? 'super_admin',
      accountStatus: a.accountStatus,
      lastLoginAt: a.lastLoginAt,
      createdAt: a.createdAt ?? a.lastLoginAt,
    }));
  res.status(200).json({ success: true, data: admins });
}

export async function createAdminUserHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const { name, email, password, adminRole } = req.body as z.infer<
    typeof createAdminUserSchema
  >;
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  if (isMongoConnected()) {
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }
    const created = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
      adminRole: adminRole as AdminRole,
      accountStatus: 'active',
      isActive: true,
      isPhoneVerified: true,
      profileCompleted: true,
    });
    await recordAdminAudit(req, 'CREATE_ADMIN_USER', 'admin_user', String(created._id), {
      email: normalizedEmail,
      adminRole,
    });
    res.status(201).json({
      success: true,
      data: {
        id: String(created._id),
        name: created.name,
        email: created.email,
        adminRole: created.adminRole,
        accountStatus: created.accountStatus,
      },
    });
    return;
  }

  const exists = Array.from(devAuthStore.users.values()).some(
    (u) => u.email === normalizedEmail,
  );
  if (exists) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }
  const id = devAuthStore.newId();
  devAuthStore.users.set(id, {
    _id: id,
    name,
    email: normalizedEmail,
    passwordHash,
    role: 'admin',
    adminRole,
    accountStatus: 'active',
    isPhoneVerified: true,
    isActive: true,
    isOnboarded: true,
    profileCompleted: true,
    lastLoginAt: new Date(),
    createdAt: new Date(),
  });
  await recordAdminAudit(req, 'CREATE_ADMIN_USER', 'admin_user', id, {
    email: normalizedEmail,
    adminRole,
  });
  res.status(201).json({
    success: true,
    data: { id, name, email: normalizedEmail, adminRole, accountStatus: 'active' },
  });
}

export async function updateAdminUserHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const payload = req.body as z.infer<typeof updateAdminUserSchema>;

  if (id === req.adminUser?.id && payload.accountStatus === 'suspended') {
    throw new AppError('You cannot suspend your own account.', 400, 'SELF_SUSPEND');
  }

  if (isMongoConnected()) {
    const updated = await User.findOneAndUpdate(
      { _id: id, role: 'admin' },
      {
        $set: {
          ...payload,
          ...(payload.accountStatus
            ? { isActive: payload.accountStatus === 'active' }
            : {}),
        },
      },
      { new: true },
    )
      .select('-passwordHash')
      .lean();
    if (!updated) throw new AppError('Admin user not found.', 404, 'NOT_FOUND');
    await recordAdminAudit(req, 'UPDATE_ADMIN_USER', 'admin_user', id, payload);
    res.status(200).json({
      success: true,
      data: {
        id: String(updated._id),
        name: updated.name ?? 'Admin',
        email: updated.email ?? '',
        adminRole: updated.adminRole ?? 'super_admin',
        accountStatus: updated.accountStatus,
      },
    });
    return;
  }

  const devAdmin = devAuthStore.users.get(id);
  if (!devAdmin || devAdmin.role !== 'admin') {
    throw new AppError('Admin user not found.', 404, 'NOT_FOUND');
  }
  if (payload.name) devAdmin.name = payload.name;
  if (payload.adminRole) devAdmin.adminRole = payload.adminRole;
  if (payload.accountStatus) {
    devAdmin.accountStatus = payload.accountStatus;
    devAdmin.isActive = payload.accountStatus === 'active';
  }
  await recordAdminAudit(req, 'UPDATE_ADMIN_USER', 'admin_user', id, payload);
  res.status(200).json({
    success: true,
    data: {
      id: devAdmin._id,
      name: devAdmin.name ?? 'Admin',
      email: devAdmin.email ?? '',
      adminRole: devAdmin.adminRole ?? 'super_admin',
      accountStatus: devAdmin.accountStatus,
    },
  });
}

export async function deleteAdminUserHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  if (id === req.adminUser?.id) {
    throw new AppError('You cannot delete your own account.', 400, 'SELF_DELETE');
  }

  if (isMongoConnected()) {
    await User.deleteOne({ _id: id, role: 'admin' });
  } else {
    devAuthStore.users.delete(id);
  }
  await recordAdminAudit(req, 'DELETE_ADMIN_USER', 'admin_user', id);
  res.status(200).json({ success: true });
}

export async function listAuditLogsHandler(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  if (isMongoConnected()) {
    const logs = await AuditLog.find()
      .sort({ createdAt: -1 })
      .limit(80)
      .populate('actorId', 'name email adminRole')
      .lean();
    res.status(200).json({ success: true, data: logs });
    return;
  }
  res.status(200).json({
    success: true,
    data: devAuthStore.auditLogs.slice(0, 80),
  });
}
