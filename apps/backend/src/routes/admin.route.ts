import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { env } from '../config/env';
import {
  adminEnrollmentSchema,
  campaignPayloadSchema,
  chapterSchema,
  coursePayloadSchema,
  createCampaignHandler,
  createChapterHandler,
  createCourseHandler,
  createLessonHandler,
  createSectionHandler,
  deleteChapterHandler,
  deleteCourseHandler,
  deleteLessonHandler,
  deleteSectionHandler,
  directUploadHandler,
  getAdminCourseDetailHandler,
  getAdminSignedReadUrlHandler,
  grantStudentEnrollmentHandler,
  lessonPayloadSchema,
  listAdminCoursesHandler,
  listCampaignsHandler,
  manageLiveSessionHandler,
  presignUploadHandler,
  reorderLessonsHandler,
  revokeStudentEnrollmentHandler,
  sectionSchema,
  sendExistingCampaignHandler,
  updateChapterHandler,
  updateCourseHandler,
  updateLessonHandler,
  updateSectionHandler,
} from '../controllers/admin-content.controller';
import {
  cancelAdminUploadJobHandler,
  getAdminUploadJobHandler,
  initUploadJobHandler,
  initUploadJobSchema,
  listAdminUploadJobsHandler,
  retryAdminUploadJobHandler,
} from '../controllers/resumable-upload.controller';
import { publicCatalogCache } from '../utils/cache';
import {
  emitCatalogUpdated,
  emitNotificationBroadcast,
} from '../sockets';
import {
  adminCompleteGoogleHandler,
  adminCompleteGoogleSchema,
  adminLoginHandler,
  adminLoginSchema,
  adminLogoutHandler,
  adminMeHandler,
  adminRefreshHandler,
  adminVerifyCredentialsHandler,
  createAdminUserHandler,
  createAdminUserSchema,
  deleteAdminUserHandler,
  exportStudentsCsvHandler,
  getAppConfigHandler,
  getDashboardHandler,
  getMyProfileHandler,
  getStudentDetailHandler,
  listAdminUsersHandler,
  listAuditLogsHandler,
  listStudentsHandler,
  listTeachersHandler,
  teacherGoogleAuthHandler,
  teacherGoogleAuthSchema,
  teacherRegisterHandler,
  teacherRegisterSchema,
  updateAdminUserHandler,
  updateAdminUserSchema,
  updateAppConfigHandler,
  updateAppConfigSchema,
  updateMyProfileHandler,
  updateStudentStatusHandler,
  updateStudentStatusSchema,
  updateTeacherProfileSchema,
  updateTeacherStatusHandler,
  updateTeacherStatusSchema,
  verifyTeacherHandler,
  verifyTeacherSchema,
} from '../controllers/admin-core.controller';
import {
  requireAdminAuth,
  requireAdminRoles,
  requireVerifiedTeacher,
} from '../middleware/admin.middleware';
import { validateBody } from '../middleware/validate.middleware';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 250 * 1024 * 1024 }, // 250 MB for recorded lecture videos / PDFs
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes and try again.',
    error: { code: 'RATE_LIMITED' },
  },
});

export const adminRouter = Router();

// Public Admin & Teacher Auth (rate limited)
adminRouter.post(
  '/auth/login',
  adminLoginLimiter,
  validateBody(adminLoginSchema),
  adminLoginHandler,
);
adminRouter.post(
  '/auth/verify-credentials',
  adminLoginLimiter,
  validateBody(adminLoginSchema),
  adminVerifyCredentialsHandler,
);
adminRouter.post(
  '/auth/complete-google',
  adminLoginLimiter,
  validateBody(adminCompleteGoogleSchema),
  adminCompleteGoogleHandler,
);
adminRouter.post(
  '/auth/register',
  adminLoginLimiter,
  validateBody(teacherRegisterSchema),
  teacherRegisterHandler,
);
adminRouter.post(
  '/auth/google',
  adminLoginLimiter,
  validateBody(teacherGoogleAuthSchema),
  teacherGoogleAuthHandler,
);
adminRouter.post('/auth/refresh', adminRefreshHandler);

// Authenticated Admin & Teacher Endpoints
adminRouter.use(requireAdminAuth);

adminRouter.get('/profile', getMyProfileHandler);
adminRouter.put(
  '/profile',
  validateBody(updateTeacherProfileSchema),
  updateMyProfileHandler,
);
adminRouter.get('/teachers', requireAdminRoles('super_admin'), listTeachersHandler);
adminRouter.patch(
  '/teachers/:id/status',
  requireAdminRoles('super_admin'),
  validateBody(updateTeacherStatusSchema),
  updateTeacherStatusHandler,
);
adminRouter.patch(
  '/teachers/:id/verify',
  requireAdminRoles('super_admin'),
  validateBody(verifyTeacherSchema),
  verifyTeacherHandler,
);

// Invalidate public catalog & broadcast real-time updates to all mobile apps on any admin mutation
adminRouter.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        publicCatalogCache.clear();
        if (req.path.startsWith('/notifications')) {
          emitNotificationBroadcast();
        } else {
          emitCatalogUpdated(`${req.method} ${req.path}`);
        }
      }
    });
  }
  next();
});

adminRouter.post('/auth/logout', adminLogoutHandler);
adminRouter.get('/auth/me', adminMeHandler);

// Dashboard & Analytics (Main Admin roles only — teachers have their own separate Teacher Studio)
adminRouter.get(
  '/dashboard',
  requireAdminRoles('course_manager', 'student_manager', 'notification_manager'),
  getDashboardHandler,
);

// Student Management (Main Admin roles only)
adminRouter.get(
  '/students',
  requireAdminRoles('student_manager', 'notification_manager'),
  listStudentsHandler,
);
adminRouter.get(
  '/students/export.csv',
  requireAdminRoles('student_manager'),
  exportStudentsCsvHandler,
);
adminRouter.get(
  '/students/:id',
  requireAdminRoles('student_manager'),
  getStudentDetailHandler,
);
adminRouter.patch(
  '/students/:id/status',
  requireAdminRoles('student_manager'),
  validateBody(updateStudentStatusSchema),
  updateStudentStatusHandler,
);
adminRouter.post(
  '/students/:id/enrollments',
  requireAdminRoles('student_manager'),
  validateBody(adminEnrollmentSchema),
  grantStudentEnrollmentHandler,
);
adminRouter.delete(
  '/students/:id/enrollments/:courseId',
  requireAdminRoles('student_manager'),
  revokeStudentEnrollmentHandler,
);

// Courses & Content Hierarchy (super_admin, course_manager, and verified teachers — strictly isolated per teacher)
adminRouter.get(
  '/courses',
  requireAdminRoles('course_manager', 'notification_manager', 'teacher'),
  requireVerifiedTeacher,
  listAdminCoursesHandler,
);
adminRouter.post(
  '/courses',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  validateBody(coursePayloadSchema),
  createCourseHandler,
);
adminRouter.get(
  '/courses/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  getAdminCourseDetailHandler,
);
adminRouter.patch(
  '/courses/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  updateCourseHandler,
);
adminRouter.delete(
  '/courses/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  deleteCourseHandler,
);
adminRouter.post(
  '/courses/:id/live',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  manageLiveSessionHandler,
);

// Sections -> Chapters -> Lessons
adminRouter.post(
  '/courses/:courseId/sections',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  validateBody(sectionSchema),
  createSectionHandler,
);
adminRouter.patch(
  '/sections/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  updateSectionHandler,
);
adminRouter.delete(
  '/sections/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  deleteSectionHandler,
);

adminRouter.post(
  '/sections/:sectionId/chapters',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  validateBody(chapterSchema),
  createChapterHandler,
);
adminRouter.patch(
  '/chapters/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  updateChapterHandler,
);
adminRouter.delete(
  '/chapters/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  deleteChapterHandler,
);

adminRouter.post(
  '/chapters/:chapterId/lessons',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  validateBody(lessonPayloadSchema),
  createLessonHandler,
);
adminRouter.patch(
  '/lessons/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  updateLessonHandler,
);
adminRouter.delete(
  '/lessons/:id',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  deleteLessonHandler,
);
adminRouter.post(
  '/chapters/:chapterId/lessons/reorder',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  reorderLessonsHandler,
);

// Firebase Storage Uploads & Signed Preview
adminRouter.get(
  '/storage/signed-read',
  requireAdminRoles('course_manager', 'notification_manager', 'teacher'),
  getAdminSignedReadUrlHandler,
);
adminRouter.post(
  '/storage/presign',
  requireAdminRoles('course_manager', 'notification_manager', 'teacher'),
  presignUploadHandler,
);
adminRouter.post(
  '/storage/upload',
  requireAdminRoles('course_manager', 'notification_manager', 'teacher'),
  upload.single('file'),
  directUploadHandler,
);

// Persistent Resumable Upload Jobs (DB-backed, survives logout/refresh/restart)
adminRouter.get(
  '/uploads/jobs',
  requireAdminRoles('course_manager', 'teacher'),
  listAdminUploadJobsHandler,
);
adminRouter.post(
  '/uploads/init',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  validateBody(initUploadJobSchema),
  initUploadJobHandler,
);
adminRouter.get(
  '/uploads/jobs/:id',
  requireAdminRoles('course_manager', 'teacher'),
  getAdminUploadJobHandler,
);
adminRouter.post(
  '/uploads/jobs/:id/retry',
  requireAdminRoles('course_manager', 'teacher'),
  requireVerifiedTeacher,
  retryAdminUploadJobHandler,
);
adminRouter.post(
  '/uploads/jobs/:id/cancel',
  requireAdminRoles('course_manager', 'teacher'),
  cancelAdminUploadJobHandler,
);

// Push Notification Campaigns (super_admin, notification_manager)
adminRouter.get(
  '/notifications',
  requireAdminRoles('notification_manager'),
  listCampaignsHandler,
);
adminRouter.post(
  '/notifications',
  requireAdminRoles('notification_manager'),
  validateBody(campaignPayloadSchema),
  createCampaignHandler,
);
adminRouter.post(
  '/notifications/:id/send',
  requireAdminRoles('notification_manager'),
  sendExistingCampaignHandler,
);

// App Version Management (super_admin)
adminRouter.get(
  '/app-config',
  requireAdminRoles('super_admin'),
  getAppConfigHandler,
);
adminRouter.put(
  '/app-config',
  requireAdminRoles('super_admin'),
  validateBody(updateAppConfigSchema),
  updateAppConfigHandler,
);

// Admin Users & Audit Logs (super_admin)
adminRouter.get('/users', requireAdminRoles('super_admin'), listAdminUsersHandler);
adminRouter.post(
  '/users',
  requireAdminRoles('super_admin'),
  validateBody(createAdminUserSchema),
  createAdminUserHandler,
);
adminRouter.patch(
  '/users/:id',
  requireAdminRoles('super_admin'),
  validateBody(updateAdminUserSchema),
  updateAdminUserHandler,
);
adminRouter.delete(
  '/users/:id',
  requireAdminRoles('super_admin'),
  deleteAdminUserHandler,
);
adminRouter.get(
  '/audit-logs',
  requireAdminRoles('super_admin'),
  listAuditLogsHandler,
);
