import { Router } from 'express';
import {
  createProfileHandler,
  deleteAccountHandler,
  getMeHandler,
  updateProfileHandler,
} from '../controllers/profile.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { profileBodySchema } from '../validation/auth.validation';

export const profileRouter = Router();

profileRouter.get('/me', requireAuth, getMeHandler);
profileRouter.post(
  '/profile',
  requireAuth,
  validateBody(profileBodySchema),
  createProfileHandler,
);
profileRouter.put(
  '/profile',
  requireAuth,
  validateBody(profileBodySchema),
  updateProfileHandler,
);
profileRouter.patch(
  '/profile/update',
  requireAuth,
  validateBody(profileBodySchema),
  updateProfileHandler,
);
profileRouter.delete('/profile/me', requireAuth, deleteAccountHandler);
