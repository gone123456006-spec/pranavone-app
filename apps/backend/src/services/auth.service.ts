import mongoose, { Types } from 'mongoose';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import { OtpRequest, Session, User, UserSettings, type IUser } from '../models';
import { devAuthStore } from './dev-store.service';
import { firebaseVerifier } from './firebase.service';
import { smsProvider } from './sms.service';
import {
  generateOtpCode,
  generateRandomToken,
  hashValue,
  safeCompareHashes,
} from '../utils/crypto';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt';

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const BLOCK_DURATION_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const REFRESH_EXPIRY_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_OTP_PER_HOUR = 5;
const MAX_WRONG_ATTEMPTS = 5;
const DEV_DEMO_PHONE = '+919999999999';
const DEV_DEMO_OTP = '123456';

function isDevMemoryMode(): boolean {
  return env.NODE_ENV === 'development' && mongoose.connection.readyState !== 1;
}

export interface SessionMeta {
  deviceId: string;
  deviceName?: string | undefined;
  platform?: string | undefined;
  ip?: string | undefined;
}

async function issueUserSession(
  user: IUser,
  meta: SessionMeta,
  now: Date,
): Promise<{ accessToken: string; refreshToken: string }> {
  // Single-device policy: revoke any existing sessions before issuing a new one
  await Session.updateMany(
    { userId: user._id, revoked: false },
    { $set: { revoked: true, revokedAt: now } },
  );

  const sessionId = new Types.ObjectId();
  const refreshToken = signRefreshToken({
    sub: String(user._id),
    sessionId: String(sessionId),
    jti: generateRandomToken(16),
  });

  await Session.create({
    _id: sessionId,
    userId: user._id,
    refreshTokenHash: hashValue(refreshToken),
    deviceId: meta.deviceId,
    deviceName: meta.deviceName,
    platform: meta.platform,
    ip: meta.ip,
    expiresAt: new Date(now.getTime() + REFRESH_EXPIRY_MS),
    revoked: false,
    lastUsedAt: now,
  });

  const accessToken = signAccessToken({
    sub: String(user._id),
    role: user.role,
    sessionId: String(sessionId),
  });

  return { accessToken, refreshToken };
}

export async function sendOtpForPhone(phone: string): Promise<{ expiresInSeconds: number }> {
  const now = new Date();
  const code = phone === DEV_DEMO_PHONE ? DEV_DEMO_OTP : generateOtpCode();

  if (isDevMemoryMode()) {
    const recent = [...devAuthStore.otps]
      .reverse()
      .find((item) => item.phone === phone);

    if (recent?.blockedUntil && recent.blockedUntil > now) {
      throw new AppError(
        'Too many failed attempts. Please try again later.',
        429,
        'OTP_BLOCKED',
      );
    }

    if (
      recent &&
      phone !== DEV_DEMO_PHONE &&
      now.getTime() - recent.createdAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      throw new AppError(
        'Please wait 30 seconds before requesting a new OTP.',
        429,
        'OTP_COOLDOWN',
      );
    }

    devAuthStore.otps.push({
      phone,
      otpHash: hashValue(code),
      expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      attempts: 0,
      used: false,
      createdAt: now,
    });

    await smsProvider.sendOtp(phone, code);
    return { expiresInSeconds: OTP_EXPIRY_MS / 1000 };
  }

  const latest = await OtpRequest.findOne({ phone }).sort({ createdAt: -1 });
  if (latest?.blockedUntil && latest.blockedUntil > now) {
    throw new AppError(
      'Too many failed attempts. Please try again later.',
      429,
      'OTP_BLOCKED',
    );
  }

  if (
    latest &&
    phone !== DEV_DEMO_PHONE &&
    now.getTime() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS
  ) {
    throw new AppError(
      'Please wait 30 seconds before requesting a new OTP.',
      429,
      'OTP_COOLDOWN',
    );
  }

  const oneHourAgo = new Date(now.getTime() - ONE_HOUR_MS);
  const hourlyCount = await OtpRequest.countDocuments({
    phone,
    createdAt: { $gte: oneHourAgo },
  });

  if (phone !== DEV_DEMO_PHONE && hourlyCount >= MAX_OTP_PER_HOUR) {
    throw new AppError(
      'Hourly OTP limit reached. Please try again later.',
      429,
      'OTP_RATE_LIMIT',
    );
  }

  await OtpRequest.create({
    phone,
    otpHash: hashValue(code),
    expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
  });

  await smsProvider.sendOtp(phone, code);
  return { expiresInSeconds: OTP_EXPIRY_MS / 1000 };
}

export async function verifyOtpAndLogin(
  phone: string,
  code: string,
  meta: SessionMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  profileCompleted: boolean;
  user: IUser;
}> {
  const now = new Date();

  if (isDevMemoryMode()) {
    const otpRecord = [...devAuthStore.otps]
      .reverse()
      .find((item) => item.phone === phone && !item.used);

    const allowDemoBypass =
      phone === DEV_DEMO_PHONE && code === DEV_DEMO_OTP;

    if (!allowDemoBypass) {
      if (!otpRecord || otpRecord.expiresAt < now) {
        throw new AppError('Invalid or expired OTP.', 400, 'INVALID_OTP');
      }
      if (otpRecord.blockedUntil && otpRecord.blockedUntil > now) {
        throw new AppError(
          'Too many failed attempts. Please try again later.',
          429,
          'OTP_BLOCKED',
        );
      }
      if (!safeCompareHashes(hashValue(code), otpRecord.otpHash)) {
        otpRecord.attempts += 1;
        if (otpRecord.attempts >= MAX_WRONG_ATTEMPTS) {
          otpRecord.blockedUntil = new Date(now.getTime() + BLOCK_DURATION_MS);
        }
        throw new AppError('Invalid or expired OTP.', 400, 'INVALID_OTP');
      }
      otpRecord.used = true;
    }

    let user = [...devAuthStore.users.values()].find((u) => u.phone === phone);
    const isNewUser = !user;

    if (!user) {
      user = {
        _id: devAuthStore.newId(),
        phone,
        role: 'student',
        accountStatus: 'active',
        isPhoneVerified: true,
        isActive: true,
        isOnboarded: false,
        profileCompleted: false,
        lastLoginAt: now,
      };
      devAuthStore.users.set(user._id, user);
    } else {
      user.isPhoneVerified = true;
      user.lastLoginAt = now;
    }

    // Single-device policy: revoke any existing dev sessions before issuing a new one
    for (const s of devAuthStore.sessions.values()) {
      if (s.userId === user._id && !s.revoked) {
        s.revoked = true;
        s.revokedAt = now;
      }
    }

    const sessionId = devAuthStore.newId();
    const refreshToken = signRefreshToken({
      sub: user._id,
      sessionId,
      jti: generateRandomToken(16),
    });

    devAuthStore.sessions.set(sessionId, {
      _id: sessionId,
      userId: user._id,
      refreshTokenHash: hashValue(refreshToken),
      deviceId: meta.deviceId,
      deviceName: meta.deviceName,
      platform: meta.platform,
      ip: meta.ip,
      expiresAt: new Date(now.getTime() + REFRESH_EXPIRY_MS),
      revoked: false,
      lastUsedAt: now,
      createdAt: now,
    });

    const accessToken = signAccessToken({
      sub: user._id,
      role: user.role,
      sessionId,
    });

    return {
      accessToken,
      refreshToken,
      isNewUser,
      profileCompleted: user.profileCompleted,
      user: user as unknown as IUser,
    };
  }

  const allowDemoBypass = phone === DEV_DEMO_PHONE && code === DEV_DEMO_OTP;

  if (!allowDemoBypass) {
    const otpRecord = await OtpRequest.findOne({ phone, used: false }).sort({
      createdAt: -1,
    });

    if (!otpRecord || otpRecord.expiresAt < now) {
      throw new AppError('Invalid or expired OTP.', 400, 'INVALID_OTP');
    }

    if (otpRecord.blockedUntil && otpRecord.blockedUntil > now) {
      throw new AppError(
        'Too many failed attempts. Please try again later.',
        429,
        'OTP_BLOCKED',
      );
    }

    const isMatch = safeCompareHashes(hashValue(code), otpRecord.otpHash);
    if (!isMatch) {
      otpRecord.attempts += 1;
      if (otpRecord.attempts >= MAX_WRONG_ATTEMPTS) {
        otpRecord.blockedUntil = new Date(now.getTime() + BLOCK_DURATION_MS);
      }
      await otpRecord.save();
      throw new AppError('Invalid or expired OTP.', 400, 'INVALID_OTP');
    }

    otpRecord.used = true;
    await otpRecord.save();
  }

  let user = await User.findOne({ phone });
  const isNewUser = !user;

  if (!user) {
    user = await User.create({
      phone,
      role: 'student',
      accountStatus: 'active',
      isPhoneVerified: true,
      isActive: true,
      isOnboarded: false,
      profileCompleted: false,
      lastLoginAt: now,
    });
    await UserSettings.create({ userId: user._id }).catch(() => {});
  } else {
    if (!user.isActive || user.accountStatus !== 'active') {
      throw new AppError('Account is suspended or deleted.', 403, 'ACCOUNT_UNAVAILABLE');
    }
    user.isPhoneVerified = true;
    user.lastLoginAt = now;
    await user.save();
  }

  const { accessToken, refreshToken } = await issueUserSession(user, meta, now);

  return {
    accessToken,
    refreshToken,
    isNewUser,
    profileCompleted: Boolean(user.profileCompleted),
    user,
  };
}

export async function verifyFirebaseAndLogin(
  idToken: string,
  meta: SessionMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  profileCompleted: boolean;
  user: IUser;
}> {
  const verified = await firebaseVerifier.verifyIdToken(idToken);
  if (!verified.phoneNumber) {
    throw new AppError(
      'Verified phone number is required.',
      400,
      'PHONE_REQUIRED',
    );
  }

  const now = new Date();
  let user = await User.findOne({
    $or: [{ firebaseUid: verified.uid }, { phone: verified.phoneNumber }],
  });
  const isNewUser = !user;

  if (!user) {
    user = await User.create({
      firebaseUid: verified.uid,
      phone: verified.phoneNumber,
      email: verified.email,
      role: 'student',
      accountStatus: 'active',
      isPhoneVerified: true,
      isActive: true,
      isOnboarded: false,
      profileCompleted: false,
      lastLoginAt: now,
    });
    await UserSettings.create({ userId: user._id }).catch(() => {});
  } else {
    if (!user.isActive || user.accountStatus !== 'active') {
      throw new AppError('Account is suspended or deleted.', 403, 'ACCOUNT_UNAVAILABLE');
    }
    if (!user.firebaseUid) user.firebaseUid = verified.uid;
    user.isPhoneVerified = true;
    user.lastLoginAt = now;
    await user.save();
  }

  const { accessToken, refreshToken } = await issueUserSession(user, meta, now);

  return {
    accessToken,
    refreshToken,
    isNewUser,
    profileCompleted: Boolean(user.profileCompleted),
    user,
  };
}

export async function rotateRefreshSession(
  incomingRefreshToken: string,
  meta: { ip?: string | undefined },
): Promise<{
  accessToken: string;
  refreshToken: string;
  profileCompleted: boolean;
  user: IUser;
}> {
  const payload = verifyRefreshToken(incomingRefreshToken);
  const now = new Date();

  if (isDevMemoryMode()) {
    const session = devAuthStore.sessions.get(payload.sessionId);
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revoked ||
      session.expiresAt < now
    ) {
      throw new AppError('Session expired. Please log in again.', 401, 'SESSION_EXPIRED');
    }

    if (!safeCompareHashes(hashValue(incomingRefreshToken), session.refreshTokenHash)) {
      session.revoked = true;
      session.revokedAt = now;
      throw new AppError('Session revoked due to token reuse.', 401, 'TOKEN_REUSE');
    }

    const user = devAuthStore.users.get(payload.sub);
    if (!user || !user.isActive || user.accountStatus !== 'active') {
      throw new AppError('User account unavailable.', 401, 'UNAUTHORIZED');
    }

    const nextRefreshToken = signRefreshToken({
      sub: user._id,
      sessionId: session._id,
      jti: generateRandomToken(16),
    });

    session.refreshTokenHash = hashValue(nextRefreshToken);
    session.lastUsedAt = now;
    session.expiresAt = new Date(now.getTime() + REFRESH_EXPIRY_MS);
    if (meta.ip) session.ip = meta.ip;

    const accessToken = signAccessToken({
      sub: user._id,
      role: user.role,
      sessionId: session._id,
    });

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      profileCompleted: user.profileCompleted,
      user: user as unknown as IUser,
    };
  }

  const session = await Session.findOne({
    _id: payload.sessionId,
    userId: payload.sub,
  });

  if (!session || session.revoked || session.expiresAt < now) {
    throw new AppError('Session expired. Please log in again.', 401, 'SESSION_EXPIRED');
  }

  const tokenMatches = safeCompareHashes(
    hashValue(incomingRefreshToken),
    session.refreshTokenHash,
  );
  if (!tokenMatches) {
    session.revoked = true;
    await session.save();
    throw new AppError('Session revoked due to token reuse.', 401, 'TOKEN_REUSE');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    throw new AppError('User account unavailable.', 401, 'UNAUTHORIZED');
  }

  const nextRefreshToken = signRefreshToken({
    sub: String(user._id),
    sessionId: String(session._id),
    jti: generateRandomToken(16),
  });

  session.refreshTokenHash = hashValue(nextRefreshToken);
  session.lastUsedAt = now;
  session.expiresAt = new Date(now.getTime() + REFRESH_EXPIRY_MS);
  if (meta.ip) session.ip = meta.ip;
  await session.save();

  const accessToken = signAccessToken({
    sub: String(user._id),
    role: user.role,
    sessionId: String(session._id),
  });

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    profileCompleted: Boolean(user.profileCompleted),
    user,
  };
}

export async function revokeCurrentSession(
  userId: string,
  sessionId: string,
): Promise<void> {
  if (isDevMemoryMode()) {
    const session = devAuthStore.sessions.get(sessionId);
    if (session && session.userId === userId) {
      session.revoked = true;
      session.revokedAt = new Date();
    }
    return;
  }

  await Session.updateOne(
    { _id: sessionId, userId },
    { $set: { revoked: true, revokedAt: new Date() } },
  );
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  if (isDevMemoryMode()) {
    const now = new Date();
    for (const session of devAuthStore.sessions.values()) {
      if (session.userId === userId && !session.revoked) {
        session.revoked = true;
        session.revokedAt = now;
      }
    }
    return;
  }

  await Session.updateMany(
    { userId, revoked: false },
    { $set: { revoked: true, revokedAt: new Date() } },
  );
}

export async function listActiveUserSessions(userId: string) {
  if (isDevMemoryMode()) {
    const now = new Date();
    return [...devAuthStore.sessions.values()]
      .filter((s) => s.userId === userId && !s.revoked && s.expiresAt > now)
      .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  }

  return Session.find({
    userId,
    revoked: false,
    expiresAt: { $gt: new Date() },
  })
    .select('deviceId deviceName platform lastUsedAt createdAt expiresAt')
    .sort({ lastUsedAt: -1 })
    .lean();
}

export async function revokeUserSessionById(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  if (isDevMemoryMode()) {
    const session = devAuthStore.sessions.get(sessionId);
    if (!session || session.userId !== userId || session.revoked) {
      return false;
    }
    session.revoked = true;
    session.revokedAt = new Date();
    return true;
  }

  const result = await Session.updateOne(
    { _id: sessionId, userId, revoked: false },
    { $set: { revoked: true, revokedAt: new Date() } },
  );
  return result.modifiedCount > 0;
}
