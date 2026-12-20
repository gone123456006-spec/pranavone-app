import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export const phoneNumberSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Invalid E.164 phone number');

export const otpVerificationSchema = z.object({
  phone: phoneNumberSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;
export type OtpVerificationInput = z.infer<typeof otpVerificationSchema>;
