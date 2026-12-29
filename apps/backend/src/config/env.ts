import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmpty = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().min(1).optional(),
);

const optionalEmail = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().email().optional(),
);

const booleanString = (defaultVal: boolean) =>
  z.preprocess((v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      const lowered = v.trim().toLowerCase();
      if (lowered === 'true' || lowered === '1') return true;
      if (lowered === 'false' || lowered === '0') return false;
    }
    return undefined;
  }, z.boolean().default(defaultVal));

const isRenderEnv = Boolean(process.env.RENDER || process.env.RENDER_EXTERNAL_URL);
const isProdEnv = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  CORS_ORIGIN: z.string().default('*'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),

  MONGODB_URI: optionalNonEmpty,

  JWT_ACCESS_SECRET: optionalNonEmpty,
  JWT_REFRESH_SECRET: optionalNonEmpty,
  JWT_ACCESS_EXPIRES_IN: z.string().default('30d'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('365d'),

  FIREBASE_PROJECT_ID: optionalNonEmpty,
  FIREBASE_CLIENT_EMAIL: optionalNonEmpty,
  FIREBASE_PRIVATE_KEY: optionalNonEmpty,
  FIREBASE_STORAGE_BUCKET: optionalNonEmpty,

  MEDIA_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(14400),
  TRUST_PROXY: z.coerce
    .number()
    .int()
    .min(0)
    .max(5)
    .default(isRenderEnv || isProdEnv ? 1 : 0),
  API_RATE_LIMIT_PER_5_MIN: z.coerce.number().int().positive().default(600),
  NOTIFICATION_SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(5000).default(30000),

  // Anti-sleep keep-alive self-pinger for Render / cloud instances
  KEEP_ALIVE_ENABLED: booleanString(isRenderEnv || isProdEnv),
  KEEP_ALIVE_INTERVAL_MS: z.coerce.number().int().min(1000).max(600000).default(1000),
  KEEP_ALIVE_URL: optionalNonEmpty,

  R2_ACCOUNT_ID: optionalNonEmpty,
  R2_ACCESS_KEY_ID: optionalNonEmpty,
  R2_SECRET_ACCESS_KEY: optionalNonEmpty,
  R2_BUCKET_NAME: optionalNonEmpty,
  R2_PUBLIC_URL: optionalNonEmpty,

  CLOUDFLARE_STREAM_API_TOKEN: optionalNonEmpty,
  CLOUDFLARE_STREAM_SUBDOMAIN: optionalNonEmpty,

  LIVEKIT_URL: optionalNonEmpty,
  LIVEKIT_API_KEY: optionalNonEmpty,
  LIVEKIT_API_SECRET: optionalNonEmpty,

  RAZORPAY_KEY_ID: optionalNonEmpty,
  RAZORPAY_KEY_SECRET: optionalNonEmpty,
  RAZORPAY_WEBHOOK_SECRET: optionalNonEmpty,

  ADMIN_BOOTSTRAP_EMAIL: optionalEmail,
  ADMIN_BOOTSTRAP_PASSWORD: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(8).optional(),
  ),
  PUBLIC_BASE_URL: z.preprocess(
    (v) =>
      typeof v === 'string' && v.trim() !== ''
        ? v.trim()
        : process.env.RENDER_EXTERNAL_URL?.trim() || undefined,
    z.string().optional(),
  ),
});

const parsed = envSchema
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV !== 'production') return;
    const required: Array<keyof typeof cfg> = [
      'MONGODB_URI',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
      'FIREBASE_STORAGE_BUCKET',
      'PUBLIC_BASE_URL',
    ];
    for (const key of required) {
      if (!cfg[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required in production`,
        });
      }
    }
    if (
      cfg.JWT_ACCESS_SECRET &&
      cfg.JWT_REFRESH_SECRET &&
      cfg.JWT_ACCESS_SECRET === cfg.JWT_REFRESH_SECRET
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'Access and refresh secrets must differ',
      });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  console.error(
    'Invalid environment variables:',
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

export const env = parsed.data;
