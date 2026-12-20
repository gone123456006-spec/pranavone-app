import { Types } from 'mongoose';
import type { UserRole } from '../models/user.model';

interface DevOtpEntry {
  phone: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  blockedUntil?: Date;
  used: boolean;
  createdAt: Date;
}

export interface DevUserEntry {
  _id: string;
  phone: string;
  firebaseUid?: string;
  email?: string;
  name?: string;
  role: UserRole;
  accountStatus: 'active' | 'suspended' | 'deleted';
  isPhoneVerified: boolean;
  isActive: boolean;
  isOnboarded: boolean;
  profileCompleted: boolean;
  lastLoginAt: Date;
}

export interface DevProfileEntry {
  _id: string;
  userId: string;
  state?: string;
  educationLevel?: string;
  subjects: string[];
  bio?: string;
  avatarUrl?: string;
}

export interface DevSessionEntry {
  _id: string;
  userId: string;
  refreshTokenHash: string;
  deviceId: string;
  deviceName?: string;
  platform?: string;
  ip?: string;
  expiresAt: Date;
  revoked: boolean;
  revokedAt?: Date;
  lastUsedAt: Date;
  createdAt: Date;
}

export const devAuthStore = {
  otps: [] as DevOtpEntry[],
  users: new Map<string, DevUserEntry>(),
  profiles: new Map<string, DevProfileEntry>(),
  sessions: new Map<string, DevSessionEntry>(),
  newId: () => String(new Types.ObjectId()),
};
