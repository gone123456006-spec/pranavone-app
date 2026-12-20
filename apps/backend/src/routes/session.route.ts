import { Router } from 'express';
import {
  listSessionsHandler,
  revokeSessionHandler,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';

export const sessionRouter = Router();

sessionRouter.get('/', requireAuth, listSessionsHandler);
sessionRouter.delete('/:sessionId', requireAuth, revokeSessionHandler);
