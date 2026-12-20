import { Router } from 'express';
import { authRouter } from './auth.route';
import { healthRouter } from './health.route';
import { profileRouter } from './profile.route';
import { privacyRouter } from './privacy.route';
import { sessionRouter } from './session.route';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/sessions', sessionRouter);
apiRouter.use('/', profileRouter);
apiRouter.use('/', privacyRouter);
