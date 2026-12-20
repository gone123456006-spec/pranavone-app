import { z } from 'zod';

export const e164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{9,14}$/, 'Phone must be in E.164 format (e.g. +919876543210)');

export const sendOtpBodySchema = z.object({
  phone: e164PhoneSchema,
});

export const verifyOtpBodySchema = z.object({
  phone: e164PhoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  deviceId: z.string().trim().min(1).max(120).default('default-device'),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
});

export const verifyFirebaseTokenBodySchema = z.object({
  idToken: z.string().trim().min(10, 'Firebase ID token is required'),
  deviceId: z.string().trim().min(1).max(120).default('default-device'),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
});

export const refreshBodySchema = z.object({
  refreshToken: z.string().min(1).optional(),
  deviceId: z.string().trim().max(120).optional(),
});

export const profileBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(80),
  educationLevel: z.string().trim().min(2).max(80),
  subjects: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  bio: z.string().trim().max(500).optional(),
  avatarUrl: z.string().trim().url().max(500).optional(),
});
