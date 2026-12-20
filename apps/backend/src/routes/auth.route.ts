import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  logoutAllHandler,
  logoutHandler,
  refreshHandler,
  sendOtpHandler,
  verifyFirebaseTokenHandler,
  verifyOtpHandler,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import {
  refreshBodySchema,
  sendOtpBodySchema,
  verifyFirebaseTokenBodySchema,
  verifyOtpBodySchema,
} from '../validation/auth.validation';

const otpIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP. Please try again later.',
    error: { code: 'RATE_LIMITED' },
  },
});

export const authRouter = Router();

authRouter.post(
  '/send-otp',
  otpIpLimiter,
  validateBody(sendOtpBodySchema),
  sendOtpHandler,
);
authRouter.post(
  '/verify-otp',
  otpIpLimiter,
  validateBody(verifyOtpBodySchema),
  verifyOtpHandler,
);
authRouter.post(
  '/verify-firebase-token',
  otpIpLimiter,
  validateBody(verifyFirebaseTokenBodySchema),
  verifyFirebaseTokenHandler,
);
authRouter.post('/refresh', validateBody(refreshBodySchema), refreshHandler);
authRouter.post('/logout', requireAuth, logoutHandler);
authRouter.post('/logout-all', requireAuth, logoutAllHandler);
