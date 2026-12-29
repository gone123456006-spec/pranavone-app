import { Router } from 'express';
import { adminRouter } from './admin.route';
import { authRouter } from './auth.route';
import { catalogRouter } from './catalog.route';
import { healthRouter } from './health.route';
import { privacyRouter } from './privacy.route';
import { profileRouter } from './profile.route';
import { sessionRouter } from './session.route';
import { uploadTransferRouter } from './upload.route';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/sessions', sessionRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/uploads', uploadTransferRouter);
apiRouter.use('/', catalogRouter);
apiRouter.use('/', profileRouter);
apiRouter.use('/', privacyRouter);
