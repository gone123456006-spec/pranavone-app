import { Router } from 'express';
import {
  mediaStreamHandler,
  publicMediaRedirectHandler,
} from '../controllers/media.controller';
import {
  deviceHeartbeatHandler,
  enrollFreeCourseHandler,
  fcmTokenSchema,
  getCourseMediaBundleHandler,
  getLessonMediaHandler,
  getPublicAppConfigHandler,
  heartbeatSchema,
  listMyEnrollmentsHandler,
  listPublicCoursesHandler,
  registerFcmTokenHandler,
  removeFcmTokenHandler,
  trackNotificationClickHandler,
} from '../controllers/public-catalog.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';

export const catalogRouter = Router();

// Public catalog & version policy (cached)
catalogRouter.get('/courses', listPublicCoursesHandler);
catalogRouter.get('/app-config', getPublicAppConfigHandler);

// Media delivery (public thumbnails/notification art + signed private stream)
catalogRouter.get('/media/public/*key', publicMediaRedirectHandler);
catalogRouter.get('/media/stream', mediaStreamHandler);

// Student enrollment & protected lesson media (strictly authenticated & enrollment-gated)
catalogRouter.get('/enrollments', requireAuth, listMyEnrollmentsHandler);
catalogRouter.post(
  '/courses/:courseId/enroll',
  requireAuth,
  enrollFreeCourseHandler,
);
catalogRouter.get(
  '/courses/:courseId/media',
  requireAuth,
  getCourseMediaBundleHandler,
);
catalogRouter.get(
  '/courses/:courseId/lessons/:lessonId/media',
  requireAuth,
  getLessonMediaHandler,
);

// Student device heartbeat & FCM token registration
catalogRouter.post(
  '/devices/heartbeat',
  requireAuth,
  validateBody(heartbeatSchema),
  deviceHeartbeatHandler,
);
catalogRouter.post(
  '/devices/fcm-token',
  requireAuth,
  validateBody(fcmTokenSchema),
  registerFcmTokenHandler,
);
catalogRouter.delete('/devices/fcm-token', requireAuth, removeFcmTokenHandler);

catalogRouter.post(
  '/notifications/:id/click',
  requireAuth,
  trackNotificationClickHandler,
);
