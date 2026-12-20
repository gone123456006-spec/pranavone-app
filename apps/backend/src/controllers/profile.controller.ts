import type { Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import { StudentProfile, User, UserSettings } from '../models';
import { revokeAllUserSessions } from '../services/auth.service';
import { devAuthStore } from '../services/dev-store.service';

function isDevMemoryMode(): boolean {
  return env.NODE_ENV === 'development' && mongoose.connection.readyState !== 1;
}

export async function getMeHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth || !req.user) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  if (isDevMemoryMode()) {
    const profile = devAuthStore.profiles.get(req.auth.userId) ?? null;
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: String(req.user._id),
          phone: req.user.phone,
          name: req.user.name,
          role: req.user.role,
          profileCompleted: req.user.profileCompleted,
        },
        profile: profile
          ? {
              id: profile._id,
              userId: profile.userId,
              name: req.user.name,
              state: profile.state,
              educationLevel: profile.educationLevel,
              subjects: profile.subjects,
              bio: profile.bio,
              avatarUrl: profile.avatarUrl,
            }
          : null,
      },
    });
    return;
  }

  const profile = await StudentProfile.findOne({ userId: req.auth.userId });

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: String(req.user._id),
        phone: req.user.phone,
        name: req.user.name,
        role: req.user.role,
        profileCompleted: req.user.profileCompleted,
      },
      profile: profile
        ? {
            id: String(profile._id),
            userId: String(profile.userId),
            name: req.user.name,
            state: profile.state,
            educationLevel: profile.educationLevel,
            subjects: profile.subjects,
            bio: profile.bio,
            avatarUrl: profile.avatarUrl,
          }
        : null,
    },
  });
}

export async function createProfileHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth || !req.user) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  const { name, state, educationLevel, subjects, bio, avatarUrl } = req.body as {
    name: string;
    state: string;
    educationLevel: string;
    subjects: string[];
    bio?: string;
    avatarUrl?: string;
  };

  if (isDevMemoryMode()) {
    const existing = devAuthStore.profiles.get(req.auth.userId);
    if (req.user.profileCompleted || existing) {
      throw new AppError('Profile already created.', 409, 'PROFILE_EXISTS');
    }
    const profile = {
      _id: devAuthStore.newId(),
      userId: req.auth.userId,
      state,
      educationLevel,
      subjects,
      bio,
      avatarUrl,
    };
    devAuthStore.profiles.set(req.auth.userId, profile);
    const devUser = devAuthStore.users.get(req.auth.userId);
    if (devUser) {
      devUser.name = name;
      devUser.profileCompleted = true;
      devUser.isOnboarded = true;
    }
    res.status(201).json({
      success: true,
      data: {
        profileCompleted: true,
        profile: { ...profile, id: profile._id, name },
      },
    });
    return;
  }

  const existingProfile = await StudentProfile.findOne({
    userId: req.auth.userId,
  });

  if (req.user.profileCompleted || existingProfile) {
    throw new AppError('Profile already created.', 409, 'PROFILE_EXISTS');
  }

  const profile = await StudentProfile.create({
    userId: req.auth.userId,
    state,
    educationLevel,
    subjects,
    bio,
    avatarUrl,
  });

  await User.updateOne(
    { _id: req.auth.userId },
    { $set: { name, profileCompleted: true, isOnboarded: true } },
  );

  res.status(201).json({
    success: true,
    data: {
      profileCompleted: true,
      profile: {
        id: String(profile._id),
        userId: String(profile.userId),
        name,
        state: profile.state,
        educationLevel: profile.educationLevel,
        subjects: profile.subjects,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
      },
    },
  });
}

export async function updateProfileHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth || !req.user) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  const { name, state, educationLevel, subjects, bio, avatarUrl } = req.body as {
    name: string;
    state: string;
    educationLevel: string;
    subjects: string[];
    bio?: string;
    avatarUrl?: string;
  };

  if (isDevMemoryMode()) {
    const existing = devAuthStore.profiles.get(req.auth.userId);
    const profile = {
      _id: existing?._id ?? devAuthStore.newId(),
      userId: req.auth.userId,
      state,
      educationLevel,
      subjects,
      bio,
      avatarUrl,
    };
    devAuthStore.profiles.set(req.auth.userId, profile);
    const devUser = devAuthStore.users.get(req.auth.userId);
    if (devUser) {
      devUser.name = name;
      devUser.profileCompleted = true;
      devUser.isOnboarded = true;
    }
    res.status(200).json({
      success: true,
      data: {
        profileCompleted: true,
        profile: { ...profile, id: profile._id, name },
      },
    });
    return;
  }

  const profile = await StudentProfile.findOneAndUpdate(
    { userId: req.auth.userId },
    { $set: { state, educationLevel, subjects, bio, avatarUrl } },
    { new: true, upsert: true },
  );

  await User.updateOne(
    { _id: req.auth.userId },
    { $set: { name, profileCompleted: true, isOnboarded: true } },
  );

  res.status(200).json({
    success: true,
    data: {
      profileCompleted: true,
      profile: {
        id: String(profile._id),
        userId: String(profile.userId),
        name,
        state: profile.state,
        educationLevel: profile.educationLevel,
        subjects: profile.subjects,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
      },
    },
  });
}

export async function deleteAccountHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth || !req.user) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  await revokeAllUserSessions(req.auth.userId);
  if (isDevMemoryMode()) {
    devAuthStore.profiles.delete(req.auth.userId);
    devAuthStore.users.delete(req.auth.userId);
  } else {
    await StudentProfile.deleteOne({ userId: req.auth.userId });
    await UserSettings.deleteOne({ userId: req.auth.userId });
    await User.updateOne(
      { _id: req.auth.userId },
      {
        $set: {
          isActive: false,
          accountStatus: 'deleted',
          profileCompleted: false,
        },
        $unset: { phone: 1, firebaseUid: 1, email: 1, name: 1 },
      },
    );
  }

  res.clearCookie('access_token');
  res.clearCookie('refresh_token');
  res.status(200).json({
    success: true,
    message: 'Account deleted successfully.',
  });
}
