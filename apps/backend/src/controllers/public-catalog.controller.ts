import type { Request, Response } from 'express';
import { z } from 'zod';
import { isMongoConnected } from '../middleware/admin.middleware';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  AppConfig,
  Chapter,
  Course,
  Lesson,
  Notification,
  NotificationCampaign,
  Session,
  Subject,
  User,
} from '../models';
import {
  assertCourseAccess,
  findPublishedCourse,
  findPublishedLesson,
  grantEnrollment,
  isCourseFree,
  listUserEnrollments,
} from '../services/enrollment.service';
import { devAuthStore } from '../services/dev-store.service';
import {
  extractMediaKey,
  getSignedReadUrl,
  isPublicMediaKey,
  resolveMediaUrl,
} from '../services/storage.service';
import { publicCatalogCache } from '../utils/cache';

export const heartbeatSchema = z.object({
  appVersion: z.string().trim().min(1).max(32),
  platform: z.enum(['android', 'ios', 'web']),
  fcmToken: z.string().trim().max(512).optional(),
  deviceName: z.string().trim().max(120).optional(),
});

export const fcmTokenSchema = z.object({
  fcmToken: z.string().trim().min(10).max(512),
  platform: z.enum(['android', 'ios', 'web']).optional(),
});

function toPublicLessonVideoUrl(videoKey?: string, videoUrl?: string): string {
  // Never leak private Firebase Storage or local /uploads/videos keys in the public catalog.
  if (videoKey) return '';
  if (videoUrl && extractMediaKey(videoUrl)) return '';
  return videoUrl ?? '';
}

function toPublicPdfResources(
  resources?: Array<{ title: string; fileKey: string; fileUrl: string; sizeBytes?: number }>,
) {
  return (resources ?? []).map((r) => ({
    title: r.title,
    fileKey: r.fileKey,
    // Keep external public links; protected Firebase/local keys require signed-media endpoint
    fileUrl: extractMediaKey(r.fileUrl) || r.fileKey ? '' : r.fileUrl,
    sizeBytes: r.sizeBytes,
  }));
}

function toPublicThumb(key?: string, url?: string): string {
  if (key && isPublicMediaKey(key)) return resolveMediaUrl(key);
  return url ?? '';
}

function formatInrPrice(price: number): string {
  return `₹${Math.round(price)}`;
}

function formatStartedOn(startedOnText?: string, startDate?: Date): string {
  if (startedOnText && startedOnText.trim()) return startedOnText;
  if (startDate) {
    return new Date(startDate).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
    });
  }
  return "Dec'26";
}

export async function listPublicCoursesHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const cached = publicCatalogCache.get('courses');
  if (cached) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).json({ success: true, data: cached });
    return;
  }

  if (isMongoConnected()) {
    const courses = await Course.find({ status: 'published' })
      .sort({ createdAt: -1 })
      .lean();
    const courseIds = courses.map((c) => c._id);
    const [sections, chapters, lessons] = await Promise.all([
      Subject.find({ courseId: { $in: courseIds } }).sort({ order: 1 }).lean(),
      Chapter.find({ courseId: { $in: courseIds } }).sort({ order: 1 }).lean(),
      Lesson.find({ courseId: { $in: courseIds }, isPublished: true })
        .sort({ order: 1 })
        .lean(),
    ]);

    const chapterMap = new Map(chapters.map((ch) => [String(ch._id), ch]));
    const sectionMap = new Map(sections.map((s) => [String(s._id), s]));

    const formatted = courses.map((course) => {
      const cid = String(course._id);
      const startedOn = formatStartedOn(course.startedOnText, course.startDate);
      const courseLessons = lessons.filter((l) => String(l.courseId) === cid);
      const courseSections = sections
        .filter((s) => String(s.courseId) === cid)
        .map((sec) => ({
          id: String(sec._id),
          title: sec.title,
          order: sec.order,
          chapters: chapters
            .filter((ch) => String(ch.subjectId) === String(sec._id))
            .map((ch) => ({
              id: String(ch._id),
              title: ch.title,
              order: ch.order,
              lessons: courseLessons
                .filter((l) => String(l.chapterId) === String(ch._id))
                .map((l) => ({
                  id: String(l._id),
                  title: l.title,
                  description: l.description ?? '',
                  teacherName: l.teacherName ?? course.instructorName,
                  duration: l.durationText ?? '15:00',
                  videoUrl: toPublicLessonVideoUrl(l.videoKey, l.videoUrl),
                  hasProtectedMedia: Boolean(
                    l.videoKey ||
                      (l.videoUrl && extractMediaKey(l.videoUrl)) ||
                      (l.pdfResources?.length ?? 0) > 0,
                  ),
                  thumbnailUrl: toPublicThumb(l.thumbnailKey, l.thumbnailUrl),
                  pdfResources: toPublicPdfResources(l.pdfResources),
                })),
            })),
        }));

      return {
        id: cid,
        title: course.title,
        category: course.category,
        targetClass: course.targetClass,
        language: course.language,
        examTag: course.examTarget ?? course.targetClass,
        deliveryMode: course.courseType,
        startedOn,
        statusText: `${course.courseType} | Started on ${startedOn}`,
        price: formatInrPrice(course.price),
        rawPrice: course.price,
        isFree: Boolean(course.isFree || course.price === 0),
        instructor: course.instructorName,
        duration: course.durationText,
        level: course.targetClass,
        description: course.description ?? '',
        thumbnailUrl: toPublicThumb(course.thumbnailKey, course.thumbnailUrl),
        bannerBg: course.bannerBg || '#F3F4F6',
        bannerAccent: course.bannerAccent || '#111827',
        liveSession: course.liveSession?.isLive
          ? {
              id: `live-${cid}`,
              title: course.liveSession.title,
              chapter: course.liveSession.chapter,
              instructor: course.liveSession.instructor || course.instructorName,
              startedAt: 'Live Now',
              viewerCount: course.liveSession.viewerCount || 1,
              videoUrl: course.liveSession.videoUrl ?? '',
              isLive: true,
            }
          : undefined,
        sections: courseSections,
        videos: courseLessons.map((l) => {
          const ch = chapterMap.get(String(l.chapterId));
          const sec = sectionMap.get(String(l.subjectId));
          return {
            id: String(l._id),
            title: l.title,
            description: l.description ?? '',
            teacherName: l.teacherName ?? course.instructorName,
            chapter: ch ? ch.title : sec ? sec.title : 'Lecture',
            sectionTitle: sec?.title ?? 'Section 1',
            duration: l.durationText ?? '15:00',
            videoUrl: toPublicLessonVideoUrl(l.videoKey, l.videoUrl),
            hasProtectedMedia: Boolean(
              l.videoKey ||
                (l.videoUrl && extractMediaKey(l.videoUrl)) ||
                (l.pdfResources?.length ?? 0) > 0,
            ),
            thumbnailUrl: toPublicThumb(l.thumbnailKey, l.thumbnailUrl),
            pdfUrl: l.pdfResources?.[0] ? '' : l.pdfUrl ?? '',
            pdfResources: toPublicPdfResources(l.pdfResources),
          };
        }),
      };
    });

    publicCatalogCache.set('courses', formatted, 30_000);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).json({ success: true, data: formatted });
    return;
  }

  // Dev in-memory store
  const publishedCourses = Array.from(devAuthStore.courses.values()).filter(
    (c) => c.status === 'published',
  );
  const allSections = Array.from(devAuthStore.sections.values()).sort(
    (a, b) => a.order - b.order,
  );
  const allChapters = Array.from(devAuthStore.chapters.values()).sort(
    (a, b) => a.order - b.order,
  );
  const allLessons = Array.from(devAuthStore.lessons.values())
    .filter((l) => l.isPublished)
    .sort((a, b) => a.order - b.order);

  const formatted = publishedCourses.map((course) => {
    const cid = course._id;
    const startedOn = formatStartedOn(course.startedOnText, course.startDate);
    const courseLessons = allLessons.filter((l) => l.courseId === cid);
    const courseSections = allSections
      .filter((s) => s.courseId === cid)
      .map((sec) => ({
        id: sec._id,
        title: sec.title,
        order: sec.order,
        chapters: allChapters
          .filter((ch) => ch.subjectId === sec._id)
          .map((ch) => ({
            id: ch._id,
            title: ch.title,
            order: ch.order,
            lessons: courseLessons
              .filter((l) => l.chapterId === ch._id)
              .map((l) => ({
                id: l._id,
                title: l.title,
                description: l.description ?? '',
                teacherName: l.teacherName ?? course.instructorName,
                duration: l.durationText,
                videoUrl: toPublicLessonVideoUrl(l.videoKey, l.videoUrl),
                hasProtectedMedia: Boolean(
                  l.videoKey ||
                    (l.videoUrl && extractMediaKey(l.videoUrl)) ||
                    l.pdfResources.length > 0,
                ),
                thumbnailUrl: toPublicThumb(l.thumbnailKey, l.thumbnailUrl),
                pdfResources: toPublicPdfResources(l.pdfResources),
              })),
          })),
      }));

    return {
      id: cid,
      title: course.title,
      category: course.category,
      targetClass: course.targetClass,
      language: course.language,
      examTag: course.examTarget ?? course.targetClass,
      deliveryMode: course.courseType,
      startedOn,
      statusText: `${course.courseType} | Started on ${startedOn}`,
      price: formatInrPrice(course.price),
      rawPrice: course.price,
      isFree: Boolean(course.isFree || course.price === 0),
      instructor: course.instructorName,
      duration: course.durationText,
      level: course.targetClass,
      description: course.description,
      thumbnailUrl: course.thumbnailUrl ?? '',
      bannerBg: course.bannerBg,
      bannerAccent: course.bannerAccent,
      liveSession: course.liveSession?.isLive
        ? {
            id: `live-${cid}`,
            title: course.liveSession.title,
            chapter: course.liveSession.chapter,
            instructor: course.liveSession.instructor || course.instructorName,
            startedAt: 'Live Now',
            viewerCount: course.liveSession.viewerCount || 1,
            videoUrl: course.liveSession.videoUrl ?? '',
            isLive: true,
          }
        : undefined,
      sections: courseSections,
      videos: courseLessons.map((l) => {
        const ch = devAuthStore.chapters.get(l.chapterId);
        const sec = devAuthStore.sections.get(l.subjectId);
        return {
          id: l._id,
          title: l.title,
          description: l.description ?? '',
          teacherName: l.teacherName ?? course.instructorName,
          chapter: ch ? ch.title : sec ? sec.title : 'Lecture',
          sectionTitle: sec?.title ?? 'Section 1',
          duration: l.durationText,
          videoUrl: toPublicLessonVideoUrl(l.videoKey, l.videoUrl),
          hasProtectedMedia: Boolean(
            l.videoKey ||
              (l.videoUrl && extractMediaKey(l.videoUrl)) ||
              l.pdfResources.length > 0,
          ),
          thumbnailUrl: toPublicThumb(l.thumbnailKey, l.thumbnailUrl),
          pdfUrl: '',
          pdfResources: toPublicPdfResources(l.pdfResources),
        };
      }),
    };
  });

  publicCatalogCache.set('courses', formatted, 30_000);
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.status(200).json({ success: true, data: formatted });
}

export async function getPublicAppConfigHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const cached = publicCatalogCache.get('app-config');
  if (cached) {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.status(200).json({ success: true, data: cached });
    return;
  }

  if (isMongoConnected()) {
    const cfg = await AppConfig.findOneAndUpdate(
      { singletonKey: 'global' },
      { $setOnInsert: { singletonKey: 'global' } },
      { new: true, upsert: true },
    ).lean();
    publicCatalogCache.set('app-config', cfg, 60_000);
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.status(200).json({ success: true, data: cfg });
    return;
  }
  publicCatalogCache.set('app-config', devAuthStore.appConfig, 60_000);
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.status(200).json({ success: true, data: devAuthStore.appConfig });
}

export async function listMyEnrollmentsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const items = await listUserEnrollments(req.auth.userId);
  res.status(200).json({ success: true, data: items });
}

export async function enrollFreeCourseHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const courseId = String(req.params.courseId ?? '');
  const course = await findPublishedCourse(courseId);
  if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

  if (!isCourseFree(course)) {
    throw new AppError(
      'This is a paid course. Complete payment to enroll.',
      403,
      'PAYMENT_REQUIRED',
    );
  }

  const { created } = await grantEnrollment({
    userId: req.auth.userId,
    course,
    paymentStatus: 'free',
    amountPaid: 0,
  });

  if (created) publicCatalogCache.clear();
  res.status(created ? 201 : 200).json({
    success: true,
    data: { courseId: course.id, enrolled: true, paymentStatus: 'free' },
  });
}

async function ensureUserCourseAccess(
  req: AuthenticatedRequest,
  course: Awaited<ReturnType<typeof findPublishedCourse>>,
): Promise<void> {
  if (!req.auth || !course || req.auth.role === 'admin') return;
  if (isCourseFree(course)) {
    await grantEnrollment({
      userId: req.auth.userId,
      course,
      paymentStatus: 'free',
    }).catch(() => {});
    return;
  }
  await assertCourseAccess(req.auth.userId, course);
}

async function signLessonMediaPayload(
  lesson: {
    id: string;
    courseId: string;
    videoKey?: string;
    videoUrl?: string;
    pdfResources: Array<{ title: string; fileKey: string; fileUrl: string; sizeBytes?: number }>;
  },
  userId: string,
) {
  const videoStorageKey = lesson.videoKey || extractMediaKey(lesson.videoUrl);
  const [signedVideo, pdfResources] = await Promise.all([
    videoStorageKey ? getSignedReadUrl(videoStorageKey, userId) : Promise.resolve(null),
    Promise.all(
      lesson.pdfResources.map(async (pdf) => {
        const pdfKey = pdf.fileKey || extractMediaKey(pdf.fileUrl);
        if (!pdfKey) {
          return {
            title: pdf.title,
            fileKey: pdf.fileKey,
            fileUrl: pdf.fileUrl,
            sizeBytes: pdf.sizeBytes,
            expiresAt: null as string | null,
          };
        }
        const signed = await getSignedReadUrl(pdfKey, userId);
        return {
          title: pdf.title,
          fileKey: pdf.fileKey,
          fileUrl: signed.url,
          sizeBytes: pdf.sizeBytes,
          expiresAt: signed.expiresAt.toISOString(),
        };
      }),
    ),
  ]);

  const expiresAt =
    signedVideo?.expiresAt.toISOString() ??
    pdfResources.find((p) => p.expiresAt)?.expiresAt ??
    null;

  return {
    lessonId: lesson.id,
    courseId: lesson.courseId,
    videoUrl: signedVideo?.url ?? lesson.videoUrl ?? '',
    pdfUrl: pdfResources[0]?.fileUrl ?? '',
    pdfResources: pdfResources.map(({ expiresAt: _drop, ...rest }) => rest),
    expiresAt,
  };
}

export async function getLessonMediaHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const courseId = String(req.params.courseId ?? '');
  const lessonId = String(req.params.lessonId ?? '');

  const course = await findPublishedCourse(courseId);
  if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

  await ensureUserCourseAccess(req, course);

  const lesson = await findPublishedLesson(lessonId);
  if (!lesson || lesson.courseId !== course.id) {
    throw new AppError('Lesson not found in this course.', 404, 'LESSON_NOT_FOUND');
  }

  const payload = await signLessonMediaPayload(lesson, req.auth.userId);

  res.status(200).json({
    success: true,
    data: payload,
  });
}

export async function getCourseMediaBundleHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const courseId = String(req.params.courseId ?? '');

  const course = await findPublishedCourse(courseId);
  if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

  await ensureUserCourseAccess(req, course);

  const rawLessons = isMongoConnected()
    ? (
        await Lesson.find({ courseId: course.id, isPublished: true })
          .select('courseId videoKey videoUrl pdfResources')
          .sort({ order: 1 })
          .lean()
      ).map((l) => ({
        id: String(l._id),
        courseId: String(l.courseId),
        videoKey: l.videoKey,
        videoUrl: l.videoUrl,
        pdfResources: l.pdfResources ?? [],
      }))
    : Array.from(devAuthStore.lessons.values())
        .filter((l) => l.courseId === course.id && l.isPublished)
        .sort((a, b) => a.order - b.order)
        .map((l) => ({
          id: l._id,
          courseId: l.courseId,
          videoKey: l.videoKey,
          videoUrl: l.videoUrl,
          pdfResources: l.pdfResources ?? [],
        }));

  const lessons = await Promise.all(
    rawLessons.map((lesson) => signLessonMediaPayload(lesson, req.auth!.userId)),
  );

  res.status(200).json({
    success: true,
    data: {
      courseId: course.id,
      lessons,
    },
  });
}

export async function registerFcmTokenHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const { fcmToken, platform } = req.body as z.infer<typeof fcmTokenSchema>;

  if (isMongoConnected()) {
    await User.findByIdAndUpdate(req.auth.userId, {
      $set: {
        fcmToken,
        ...(platform ? { platform } : {}),
      },
    });
  } else {
    const u = devAuthStore.users.get(req.auth.userId);
    if (u) {
      u.fcmToken = fcmToken;
      if (platform) u.platform = platform;
    }
  }

  res.status(200).json({ success: true });
}

export async function removeFcmTokenHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  if (isMongoConnected()) {
    await User.findByIdAndUpdate(req.auth.userId, { $unset: { fcmToken: '' } });
  } else {
    const u = devAuthStore.users.get(req.auth.userId);
    if (u) u.fcmToken = undefined;
  }
  res.status(200).json({ success: true });
}

export async function deviceHeartbeatHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  const { appVersion, platform, fcmToken, deviceName } = req.body as z.infer<
    typeof heartbeatSchema
  >;

  if (isMongoConnected()) {
    await User.findByIdAndUpdate(req.auth.userId, {
      $set: {
        appVersion,
        platform,
        ...(fcmToken ? { fcmToken } : {}),
      },
    });
    if (req.auth.sessionId) {
      await Session.findByIdAndUpdate(req.auth.sessionId, {
        $set: {
          appVersion,
          platform,
          ...(deviceName ? { deviceName } : {}),
          lastUsedAt: new Date(),
        },
      }).catch(() => {});
    }
  } else {
    const u = devAuthStore.users.get(req.auth.userId);
    if (u) {
      u.appVersion = appVersion;
      u.platform = platform;
      if (fcmToken) u.fcmToken = fcmToken;
    }
    const s = devAuthStore.sessions.get(req.auth.sessionId);
    if (s) {
      s.appVersion = appVersion;
      s.platform = platform;
      if (deviceName) s.deviceName = deviceName;
      s.lastUsedAt = new Date();
    }
  }

  res.status(200).json({ success: true });
}

export async function listStudentNotificationsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  if (isMongoConnected()) {
    const items = await Notification.find({ userId: req.auth.userId })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.status(200).json({ success: true, data: items });
    return;
  }
  const items = Array.from(devAuthStore.notifications.values())
    .filter((n) => n.userId === req.auth?.userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  res.status(200).json({ success: true, data: items });
}

export async function trackNotificationClickHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  const id = String(req.params.id ?? '');

  if (isMongoConnected()) {
    const notif = await Notification.findOneAndUpdate(
      { _id: id, userId: req.auth.userId },
      { $set: { read: true, clicked: true } },
      { new: false },
    );
    if (notif && !notif.clicked && notif.campaignId) {
      await NotificationCampaign.findByIdAndUpdate(notif.campaignId, {
        $inc: { 'stats.clickCount': 1 },
      }).catch(() => {});
    }
  } else {
    const notif = devAuthStore.notifications.get(id);
    if (notif && notif.userId === req.auth.userId) {
      const firstClick = !notif.clicked;
      notif.read = true;
      notif.clicked = true;
      if (firstClick && notif.campaignId) {
        const camp = devAuthStore.campaigns.get(notif.campaignId);
        if (camp) camp.stats.clickCount += 1;
      }
    }
  }

  res.status(200).json({ success: true });
}
