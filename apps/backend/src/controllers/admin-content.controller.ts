import type { Response } from 'express';
import { z } from 'zod';
import {
  type AdminRequest,
  getEffectiveTeacherScopeId,
  isMongoConnected,
  isTeacherScoped,
  recordAdminAudit,
} from '../middleware/admin.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  Chapter,
  Course,
  Enrollment,
  Lesson,
  Notification,
  NotificationCampaign,
  Subject,
} from '../models';
import { devAuthStore } from '../services/dev-store.service';
import {
  findPublishedCourse,
  grantEnrollment,
  revokeEnrollment,
} from '../services/enrollment.service';
import { dispatchFcmMulticast } from '../services/fcm.service';
import {
  pruneInvalidFcmTokens,
  resolveNotificationRecipients,
} from '../services/notification-scheduler.service';
import {
  createPresignedUpload,
  deleteMediaObject,
  getSignedReadUrl,
  type MediaFolder,
  resolveMediaUrl,
  uploadBufferToObjectStore,
} from '../services/storage.service';
import {
  emitCatalogUpdated,
  emitCourseDeleted,
  emitLessonDeleted,
  emitLiveEnded,
} from '../sockets';
import { publicCatalogCache } from '../utils/cache';

function slugify(title: string): string {
  return `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90)}-${Date.now().toString(36).slice(-4)}`;
}

function formatStartedOn(startDate?: string): string {
  if (!startDate) return "Dec'26";
  const d = new Date(startDate);
  if (Number.isNaN(d.getTime())) return startDate;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

export const coursePayloadSchema = z.object({
  title: z.string().trim().min(2).max(160),
  targetClass: z.string().trim().min(1).max(80),
  category: z.string().trim().max(80).default('Physics'),
  description: z.string().trim().max(4000).default(''),
  courseType: z.enum(['Recorded', 'Ongoing']),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
  price: z.number().min(0),
  isFree: z.boolean().optional(),
  language: z.string().trim().min(1).max(40),
  instructorName: z.string().trim().max(120).default('Pranavone Faculty'),
  durationText: z.string().trim().max(40).default('12h'),
  thumbnailKey: z.string().trim().optional(),
  thumbnailUrl: z.string().trim().optional(),
  bannerBg: z.string().trim().max(20).optional(),
  bannerAccent: z.string().trim().max(20).optional(),
  status: z.enum(['draft', 'published', 'unpublished']),
});

async function assertCourseOwnership(
  req: AdminRequest,
  courseId: string,
): Promise<void> {
  if (!isTeacherScoped(req) || !req.adminUser) return;
  const teacherId = req.adminUser.id;
  if (isMongoConnected()) {
    const course = await Course.findById(courseId)
      .select('createdBy teacherIds')
      .lean();
    if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');
    const isOwner =
      String(course.createdBy) === teacherId ||
      (course.teacherIds ?? []).some((id) => String(id) === teacherId);
    if (!isOwner) {
      throw new AppError(
        'You can only manage courses created by your own teacher account.',
        403,
        'TEACHER_FORBIDDEN',
      );
    }
    return;
  }
  const devCourse = devAuthStore.courses.get(courseId);
  if (!devCourse) throw new AppError('Course not found.', 404, 'NOT_FOUND');
  if (devCourse.createdBy !== teacherId) {
    throw new AppError(
      'You can only manage courses created by your own teacher account.',
      403,
      'TEACHER_FORBIDDEN',
    );
  }
}

export async function listAdminCoursesHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const teacherScopeId = getEffectiveTeacherScopeId(req);

  if (isMongoConnected()) {
    const query: Record<string, unknown> = { status: { $ne: 'archived' } };
    if (teacherScopeId) {
      query.$or = [
        { createdBy: teacherScopeId },
        { teacherIds: teacherScopeId },
      ];
    }
    const [courses, lessons] = await Promise.all([
      Course.find(query).sort({ createdAt: -1 }).lean(),
      Lesson.find().select('courseId pdfResources').lean(),
    ]);
    const items = courses.map((c) => {
      const cid = String(c._id);
      const cl = lessons.filter((l) => String(l.courseId) === cid);
      const resolvedThumb = c.thumbnailKey
        ? resolveMediaUrl(c.thumbnailKey)
        : c.thumbnailUrl
          ? resolveMediaUrl(c.thumbnailUrl)
          : '';
      return {
        ...c,
        id: cid,
        thumbnailUrl: resolvedThumb,
        lessonsCount: cl.length,
        pdfsCount: cl.reduce((sum, l) => sum + (l.pdfResources?.length ?? 0), 0),
      };
    });
    res.status(200).json({ success: true, data: items });
    return;
  }

  const allLessons = Array.from(devAuthStore.lessons.values());
  const items = Array.from(devAuthStore.courses.values())
    .filter((c) => c.status !== 'archived')
    .filter((c) => !teacherScopeId || c.createdBy === teacherScopeId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((c) => {
      const cl = allLessons.filter((l) => l.courseId === c._id);
      return {
        ...c,
        id: c._id,
        lessonsCount: cl.length,
        pdfsCount: cl.reduce((sum, l) => sum + l.pdfResources.length, 0),
      };
    });
  res.status(200).json({ success: true, data: items });
}

export async function createCourseHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) throw new AppError('Unauthorized', 401, 'ADMIN_UNAUTHORIZED');
  const payload = req.body as z.infer<typeof coursePayloadSchema>;
  const startedOnText = formatStartedOn(payload.startDate);

  const resolvedInstructorName =
    payload.instructorName && payload.instructorName !== 'Pranavone Faculty'
      ? payload.instructorName
      : req.adminUser.name || 'Pranavone Faculty';

  if (isMongoConnected()) {
    const created = await Course.create({
      title: payload.title,
      slug: slugify(payload.title),
      description: payload.description,
      category: payload.category || 'Physics',
      targetClass: payload.targetClass,
      courseType: payload.courseType,
      language: payload.language,
      startDate: payload.startDate ? new Date(payload.startDate) : undefined,
      endDate: payload.endDate ? new Date(payload.endDate) : undefined,
      startedOnText,
      instructorName: resolvedInstructorName,
      durationText: payload.durationText || '12h',
      thumbnailKey: payload.thumbnailKey,
      thumbnailUrl: payload.thumbnailUrl,
      bannerBg: payload.bannerBg || '#F3F4F6',
      bannerAccent: payload.bannerAccent || '#111827',
      price: payload.price,
      isFree: Boolean(payload.isFree || payload.price === 0),
      status: payload.status,
      teacherIds: [req.adminUser.id],
      createdBy: req.adminUser.id,
    });
    await recordAdminAudit(req, 'CREATE_COURSE', 'course', String(created._id), {
      title: created.title,
      status: created.status,
    });
    res.status(201).json({
      success: true,
      data: { ...created.toObject(), id: String(created._id) },
    });
    return;
  }

  const id = devAuthStore.newId();
  const now = new Date();
  const entry = {
    _id: id,
    title: payload.title,
    slug: slugify(payload.title),
    description: payload.description,
    category: payload.category || 'Physics',
    targetClass: payload.targetClass,
    courseType: payload.courseType,
    language: payload.language,
    startDate: payload.startDate ? new Date(payload.startDate) : undefined,
    endDate: payload.endDate ? new Date(payload.endDate) : undefined,
    startedOnText,
    instructorName: resolvedInstructorName,
    durationText: payload.durationText || '12h',
    thumbnailKey: payload.thumbnailKey,
    thumbnailUrl: payload.thumbnailUrl,
    bannerBg: payload.bannerBg || '#F3F4F6',
    bannerAccent: payload.bannerAccent || '#111827',
    price: payload.price,
    isFree: Boolean(payload.isFree || payload.price === 0),
    status: payload.status,
    enrollmentCount: 0,
    createdBy: req.adminUser.id,
    createdAt: now,
    updatedAt: now,
  };
  devAuthStore.courses.set(id, entry);
  await recordAdminAudit(req, 'CREATE_COURSE', 'course', id, {
    title: entry.title,
    status: entry.status,
  });
  res.status(201).json({ success: true, data: { ...entry, id } });
}

export async function getAdminCourseDetailHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  await assertCourseOwnership(req, id);

  if (isMongoConnected()) {
    const course = await Course.findById(id).lean();
    if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');

    const [sections, chapters, lessons] = await Promise.all([
      Subject.find({ courseId: id }).sort({ order: 1 }).lean(),
      Chapter.find({ courseId: id }).sort({ order: 1 }).lean(),
      Lesson.find({ courseId: id }).sort({ order: 1 }).lean(),
    ]);

    const hierarchy = sections.map((sec) => ({
      ...sec,
      id: String(sec._id),
      chapters: chapters
        .filter((ch) => String(ch.subjectId) === String(sec._id))
        .map((ch) => ({
          ...ch,
          id: String(ch._id),
          lessons: lessons
            .filter((l) => String(l.chapterId) === String(ch._id))
            .map((l) => ({
              ...l,
              id: String(l._id),
              thumbnailUrl: l.thumbnailKey
                ? resolveMediaUrl(l.thumbnailKey)
                : l.thumbnailUrl
                  ? resolveMediaUrl(l.thumbnailUrl)
                  : '',
              videoUrl: l.videoUrl ? resolveMediaUrl(l.videoUrl) : l.videoUrl,
            })),
        })),
    }));

    const resolvedCourseThumb = course.thumbnailKey
      ? resolveMediaUrl(course.thumbnailKey)
      : course.thumbnailUrl
        ? resolveMediaUrl(course.thumbnailUrl)
        : '';

    res.status(200).json({
      success: true,
      data: {
        course: { ...course, id: String(course._id), thumbnailUrl: resolvedCourseThumb },
        sections: hierarchy,
      },
    });
    return;
  }

  const course = devAuthStore.courses.get(id);
  if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');

  const sections = Array.from(devAuthStore.sections.values())
    .filter((s) => s.courseId === id)
    .sort((a, b) => a.order - b.order);
  const chapters = Array.from(devAuthStore.chapters.values())
    .filter((c) => c.courseId === id)
    .sort((a, b) => a.order - b.order);
  const lessons = Array.from(devAuthStore.lessons.values())
    .filter((l) => l.courseId === id)
    .sort((a, b) => a.order - b.order);

  const hierarchy = sections.map((sec) => ({
    ...sec,
    id: sec._id,
    chapters: chapters
      .filter((ch) => ch.subjectId === sec._id)
      .map((ch) => ({
        ...ch,
        id: ch._id,
        lessons: lessons
          .filter((l) => l.chapterId === ch._id)
          .map((l) => ({ ...l, id: l._id })),
      })),
  }));

  res.status(200).json({
    success: true,
    data: { course: { ...course, id: course._id }, sections: hierarchy },
  });
}

export async function updateCourseHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  await assertCourseOwnership(req, id);
  const payload = coursePayloadSchema.partial().parse(req.body);
  const updateFields: Record<string, unknown> = { ...payload };
  if (payload.startDate) {
    updateFields.startDate = new Date(payload.startDate);
    updateFields.startedOnText = formatStartedOn(payload.startDate);
  }
  if (payload.endDate) {
    updateFields.endDate = new Date(payload.endDate);
  }
  if (payload.price !== undefined) {
    updateFields.isFree = Boolean(payload.isFree || payload.price === 0);
  }

  if (isMongoConnected()) {
    const updated = await Course.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { new: true },
    ).lean();
    if (!updated) throw new AppError('Course not found.', 404, 'NOT_FOUND');
    await recordAdminAudit(req, 'UPDATE_COURSE', 'course', id, updateFields);
    res.status(200).json({
      success: true,
      data: { ...updated, id: String(updated._id) },
    });
    return;
  }

  const course = devAuthStore.courses.get(id);
  if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');
  Object.assign(course, updateFields, { updatedAt: new Date() });
  await recordAdminAudit(req, 'UPDATE_COURSE', 'course', id, updateFields);
  res.status(200).json({ success: true, data: { ...course, id } });
}

export async function deleteCourseHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  await assertCourseOwnership(req, id);

  if (isMongoConnected()) {
    const [course, lessons] = await Promise.all([
      Course.findByIdAndDelete(id).lean(),
      Lesson.find({ courseId: id })
        .select('videoKey videoUrl thumbnailKey thumbnailUrl pdfResources')
        .lean(),
    ]);
    await Promise.all([
      Subject.deleteMany({ courseId: id }),
      Chapter.deleteMany({ courseId: id }),
      Lesson.deleteMany({ courseId: id }),
      Enrollment.deleteMany({ courseId: id }),
      deleteMediaObject(course?.thumbnailKey || course?.thumbnailUrl),
      ...lessons.flatMap((l) => [
        deleteMediaObject(l.videoKey || l.videoUrl),
        deleteMediaObject(l.thumbnailKey || l.thumbnailUrl),
        ...(l.pdfResources ?? []).map((p) => deleteMediaObject(p.fileKey || p.fileUrl)),
      ]),
    ]);
  } else {
    const devCourse = devAuthStore.courses.get(id);
    devAuthStore.courses.delete(id);
    void deleteMediaObject(devCourse?.thumbnailKey || devCourse?.thumbnailUrl);
    for (const [sid, s] of devAuthStore.sections) {
      if (s.courseId === id) devAuthStore.sections.delete(sid);
    }
    for (const [cid, c] of devAuthStore.chapters) {
      if (c.courseId === id) devAuthStore.chapters.delete(cid);
    }
    for (const [lid, l] of devAuthStore.lessons) {
      if (l.courseId === id) {
        void deleteMediaObject(l.videoKey || l.videoUrl);
        void deleteMediaObject(l.thumbnailKey || l.thumbnailUrl);
        l.pdfResources.forEach((p) => void deleteMediaObject(p.fileKey || p.fileUrl));
        devAuthStore.lessons.delete(lid);
      }
    }
  }

  await recordAdminAudit(req, 'DELETE_COURSE', 'course', id);
  publicCatalogCache.clear();
  emitCourseDeleted(id);
  res.status(200).json({ success: true });
}

export const liveSessionActionSchema = z.object({
  action: z.enum(['start', 'end']),
  title: z.string().trim().max(160).optional(),
  chapter: z.string().trim().max(160).optional(),
  instructor: z.string().trim().max(120).optional(),
  videoUrl: z.string().trim().optional(),
  saveRecording: z.boolean().default(true),
});

export async function manageLiveSessionHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  await assertCourseOwnership(req, id);
  const payload = liveSessionActionSchema.parse(req.body);

  if (isMongoConnected()) {
    const course = await Course.findById(id);
    if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');

    if (payload.action === 'start') {
      course.courseType = 'Ongoing';
      course.liveSession = {
        isLive: true,
        title: payload.title || `${course.title} - Live Session`,
        chapter: payload.chapter || 'Live Classroom',
        instructor: payload.instructor || course.instructorName,
        startedAt: new Date(),
        viewerCount: 1,
        videoUrl: payload.videoUrl || '',
      };
      await course.save();
    } else {
      const prevLive = course.liveSession;
      if (payload.saveRecording && prevLive?.title) {
        let sec = await Subject.findOne({ courseId: course._id }).sort({ order: 1 });
        if (!sec) {
          sec = await Subject.create({
            courseId: course._id,
            title: 'Recorded Live Sessions',
            order: 0,
          });
        }
        let ch = await Chapter.findOne({ subjectId: sec._id }).sort({ order: 1 });
        if (!ch) {
          ch = await Chapter.create({
            courseId: course._id,
            subjectId: sec._id,
            title: prevLive.chapter || 'Live Recordings',
            order: 0,
          });
        }
        await Lesson.create({
          courseId: course._id,
          subjectId: sec._id,
          chapterId: ch._id,
          title: `${prevLive.title} (Recorded)`,
          description: 'Recorded live classroom session.',
          teacherName: prevLive.instructor || course.instructorName,
          videoUrl: payload.videoUrl || prevLive.videoUrl || '',
          durationText: 'Recorded',
          order: 0,
          isPublished: true,
          isLiveRecording: true,
        });
      }
      course.liveSession = undefined;
      course.courseType = 'Recorded';
      await course.save();
    }

    await recordAdminAudit(req, `LIVE_CLASS_${payload.action.toUpperCase()}`, 'course', id);
    if (payload.action === 'end') {
      emitLiveEnded(id);
    }
    res.status(200).json({ success: true, data: course });
    return;
  }

  const course = devAuthStore.courses.get(id);
  if (!course) throw new AppError('Course not found.', 404, 'NOT_FOUND');

  if (payload.action === 'start') {
    course.courseType = 'Ongoing';
    course.liveSession = {
      isLive: true,
      title: payload.title || `${course.title} - Live Session`,
      chapter: payload.chapter || 'Live Classroom',
      instructor: payload.instructor || course.instructorName,
      startedAt: new Date(),
      viewerCount: 1,
      videoUrl: payload.videoUrl || '',
    };
  } else {
    const prevLive = course.liveSession;
    if (payload.saveRecording && prevLive?.title) {
      let sec = Array.from(devAuthStore.sections.values()).find(
        (s) => s.courseId === id,
      );
      if (!sec) {
        const sid = devAuthStore.newId();
        sec = {
          _id: sid,
          courseId: id,
          title: 'Recorded Live Sessions',
          order: 0,
          createdAt: new Date(),
        };
        devAuthStore.sections.set(sid, sec);
      }
      let ch = Array.from(devAuthStore.chapters.values()).find(
        (c) => c.subjectId === sec!._id,
      );
      if (!ch) {
        const cid = devAuthStore.newId();
        ch = {
          _id: cid,
          courseId: id,
          subjectId: sec._id,
          title: prevLive.chapter || 'Live Recordings',
          order: 0,
          createdAt: new Date(),
        };
        devAuthStore.chapters.set(cid, ch);
      }
      const lid = devAuthStore.newId();
      devAuthStore.lessons.set(lid, {
        _id: lid,
        courseId: id,
        subjectId: sec._id,
        chapterId: ch._id,
        title: `${prevLive.title} (Recorded)`,
        description: 'Recorded live classroom session.',
        teacherName: prevLive.instructor || course.instructorName,
        order: 0,
        videoUrl: payload.videoUrl || prevLive.videoUrl || '',
        pdfResources: [],
        durationText: 'Recorded',
        isPublished: true,
        isLiveRecording: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    course.liveSession = undefined;
    course.courseType = 'Recorded';
  }

  await recordAdminAudit(req, `LIVE_CLASS_${payload.action.toUpperCase()}`, 'course', id);
  if (payload.action === 'end') {
    emitLiveEnded(id);
  }
  res.status(200).json({ success: true, data: course });
}

// Sections (Subject), Chapters, Lessons
export const sectionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  order: z.number().int().min(0).default(0),
});

export async function createSectionHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const courseId = String(req.params.courseId ?? '');
  await assertCourseOwnership(req, courseId);
  const payload = sectionSchema.parse(req.body);

  if (isMongoConnected()) {
    const sec = await Subject.create({ courseId, ...payload });
    await recordAdminAudit(req, 'CREATE_SECTION', 'section', String(sec._id));
    res.status(201).json({ success: true, data: { ...sec.toObject(), id: String(sec._id) } });
    return;
  }
  const id = devAuthStore.newId();
  const entry = { _id: id, courseId, ...payload, createdAt: new Date() };
  devAuthStore.sections.set(id, entry);
  await recordAdminAudit(req, 'CREATE_SECTION', 'section', id);
  res.status(201).json({ success: true, data: { ...entry, id } });
}

export async function updateSectionHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const payload = sectionSchema.partial().parse(req.body);
  if (isMongoConnected()) {
    const existing = await Subject.findById(id).select('courseId').lean();
    if (!existing) throw new AppError('Section not found.', 404, 'NOT_FOUND');
    await assertCourseOwnership(req, String(existing.courseId));
    const sec = await Subject.findByIdAndUpdate(id, { $set: payload }, { new: true }).lean();
    if (!sec) throw new AppError('Section not found.', 404, 'NOT_FOUND');
    res.status(200).json({ success: true, data: { ...sec, id: String(sec._id) } });
    return;
  }
  const sec = devAuthStore.sections.get(id);
  if (!sec) throw new AppError('Section not found.', 404, 'NOT_FOUND');
  await assertCourseOwnership(req, sec.courseId);
  Object.assign(sec, payload);
  res.status(200).json({ success: true, data: { ...sec, id } });
}

export async function deleteSectionHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const removedLessons: Array<{ courseId: string; lessonId: string }> = [];
  if (isMongoConnected()) {
    const existing = await Subject.findById(id).select('courseId').lean();
    if (existing) await assertCourseOwnership(req, String(existing.courseId));
    const lessons = await Lesson.find({ subjectId: id })
      .select('courseId videoKey videoUrl thumbnailKey thumbnailUrl pdfResources')
      .lean();
    for (const l of lessons) {
      removedLessons.push({ courseId: String(l.courseId), lessonId: String(l._id) });
    }
    await Promise.all([
      Subject.findByIdAndDelete(id),
      Chapter.deleteMany({ subjectId: id }),
      Lesson.deleteMany({ subjectId: id }),
      ...lessons.flatMap((l) => [
        deleteMediaObject(l.videoKey || l.videoUrl),
        deleteMediaObject(l.thumbnailKey || l.thumbnailUrl),
        ...(l.pdfResources ?? []).map((p) => deleteMediaObject(p.fileKey || p.fileUrl)),
      ]),
    ]);
  } else {
    const existing = devAuthStore.sections.get(id);
    if (existing) await assertCourseOwnership(req, existing.courseId);
    devAuthStore.sections.delete(id);
    for (const [cid, c] of devAuthStore.chapters) {
      if (c.subjectId === id) devAuthStore.chapters.delete(cid);
    }
    for (const [lid, l] of devAuthStore.lessons) {
      if (l.subjectId === id) {
        removedLessons.push({ courseId: l.courseId, lessonId: lid });
        void deleteMediaObject(l.videoKey || l.videoUrl);
        void deleteMediaObject(l.thumbnailKey || l.thumbnailUrl);
        l.pdfResources.forEach((p) => void deleteMediaObject(p.fileKey || p.fileUrl));
        devAuthStore.lessons.delete(lid);
      }
    }
  }
  await recordAdminAudit(req, 'DELETE_SECTION', 'section', id);
  publicCatalogCache.clear();
  for (const item of removedLessons) {
    emitLessonDeleted(item.courseId, item.lessonId);
  }
  emitCatalogUpdated('DELETE_SECTION', id);
  res.status(200).json({ success: true });
}

export const chapterSchema = z.object({
  courseId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(160),
  order: z.number().int().min(0).default(0),
});

export async function createChapterHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const subjectId = String(req.params.sectionId ?? '');
  const payload = chapterSchema.parse(req.body);
  await assertCourseOwnership(req, payload.courseId);
  if (isMongoConnected()) {
    const ch = await Chapter.create({ subjectId, ...payload });
    await recordAdminAudit(req, 'CREATE_CHAPTER', 'chapter', String(ch._id));
    res.status(201).json({ success: true, data: { ...ch.toObject(), id: String(ch._id) } });
    return;
  }
  const id = devAuthStore.newId();
  const entry = { _id: id, subjectId, ...payload, createdAt: new Date() };
  devAuthStore.chapters.set(id, entry);
  await recordAdminAudit(req, 'CREATE_CHAPTER', 'chapter', id);
  res.status(201).json({ success: true, data: { ...entry, id } });
}

export async function updateChapterHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const payload = chapterSchema.partial().parse(req.body);
  if (isMongoConnected()) {
    const existing = await Chapter.findById(id).select('courseId').lean();
    if (!existing) throw new AppError('Chapter not found.', 404, 'NOT_FOUND');
    await assertCourseOwnership(req, String(existing.courseId));
    const ch = await Chapter.findByIdAndUpdate(id, { $set: payload }, { new: true }).lean();
    if (!ch) throw new AppError('Chapter not found.', 404, 'NOT_FOUND');
    res.status(200).json({ success: true, data: { ...ch, id: String(ch._id) } });
    return;
  }
  const ch = devAuthStore.chapters.get(id);
  if (!ch) throw new AppError('Chapter not found.', 404, 'NOT_FOUND');
  await assertCourseOwnership(req, ch.courseId);
  Object.assign(ch, payload);
  res.status(200).json({ success: true, data: { ...ch, id } });
}

export async function deleteChapterHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const removedLessons: Array<{ courseId: string; lessonId: string }> = [];
  if (isMongoConnected()) {
    const existing = await Chapter.findById(id).select('courseId').lean();
    if (existing) await assertCourseOwnership(req, String(existing.courseId));
    const lessons = await Lesson.find({ chapterId: id })
      .select('courseId videoKey videoUrl thumbnailKey thumbnailUrl pdfResources')
      .lean();
    for (const l of lessons) {
      removedLessons.push({ courseId: String(l.courseId), lessonId: String(l._id) });
    }
    await Promise.all([
      Chapter.findByIdAndDelete(id),
      Lesson.deleteMany({ chapterId: id }),
      ...lessons.flatMap((l) => [
        deleteMediaObject(l.videoKey || l.videoUrl),
        deleteMediaObject(l.thumbnailKey || l.thumbnailUrl),
        ...(l.pdfResources ?? []).map((p) => deleteMediaObject(p.fileKey || p.fileUrl)),
      ]),
    ]);
  } else {
    const existing = devAuthStore.chapters.get(id);
    if (existing) await assertCourseOwnership(req, existing.courseId);
    devAuthStore.chapters.delete(id);
    for (const [lid, l] of devAuthStore.lessons) {
      if (l.chapterId === id) {
        removedLessons.push({ courseId: l.courseId, lessonId: lid });
        void deleteMediaObject(l.videoKey || l.videoUrl);
        void deleteMediaObject(l.thumbnailKey || l.thumbnailUrl);
        l.pdfResources.forEach((p) => void deleteMediaObject(p.fileKey || p.fileUrl));
        devAuthStore.lessons.delete(lid);
      }
    }
  }
  await recordAdminAudit(req, 'DELETE_CHAPTER', 'chapter', id);
  publicCatalogCache.clear();
  for (const item of removedLessons) {
    emitLessonDeleted(item.courseId, item.lessonId);
  }
  emitCatalogUpdated('DELETE_CHAPTER', id);
  res.status(200).json({ success: true });
}

export const lessonPayloadSchema = z.object({
  courseId: z.string().trim().min(1),
  subjectId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(3000).default(''),
  teacherName: z.string().trim().max(120).default('Pranavone Faculty'),
  durationText: z.string().trim().max(40).default('15:00'),
  fileSizeBytes: z.number().min(0).optional(),
  originalFileSizeBytes: z.number().min(0).optional(),
  compressionSavedBytes: z.number().min(0).optional(),
  compressionPercent: z.number().min(0).max(100).optional(),
  videoWidth: z.number().int().min(0).optional(),
  videoHeight: z.number().int().min(0).optional(),
  videoBitrateKbps: z.number().min(0).optional(),
  videoCodec: z.string().trim().max(40).optional(),
  videoFormat: z.string().trim().max(40).optional(),
  videoKey: z.string().trim().optional(),
  videoUrl: z.string().trim().optional(),
  thumbnailKey: z.string().trim().optional(),
  thumbnailUrl: z.string().trim().optional(),
  pdfResources: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        fileKey: z.string().trim().min(1),
        fileUrl: z.string().trim().default(''),
        sizeBytes: z.number().min(0).optional(),
      }),
    )
    .default([]),
  order: z.number().int().min(0).default(0),
  isPublished: z.boolean().default(true),
});

export async function createLessonHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const chapterId = String(req.params.chapterId ?? '');
  const payload = lessonPayloadSchema.parse(req.body);
  await assertCourseOwnership(req, payload.courseId);

  if (isMongoConnected()) {
    const lesson = await Lesson.create({
      chapterId,
      ...payload,
      type: 'video',
    });
    await recordAdminAudit(req, 'CREATE_LESSON', 'lesson', String(lesson._id), {
      title: lesson.title,
    });
    res.status(201).json({
      success: true,
      data: { ...lesson.toObject(), id: String(lesson._id) },
    });
    return;
  }

  const id = devAuthStore.newId();
  const now = new Date();
  const entry = {
    _id: id,
    chapterId,
    ...payload,
    isLiveRecording: false,
    createdAt: now,
    updatedAt: now,
  };
  devAuthStore.lessons.set(id, entry);
  await recordAdminAudit(req, 'CREATE_LESSON', 'lesson', id, { title: entry.title });
  res.status(201).json({ success: true, data: { ...entry, id } });
}

export async function updateLessonHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  const payload = lessonPayloadSchema.partial().parse(req.body);

  if (isMongoConnected()) {
    const existing = await Lesson.findById(id).select('courseId').lean();
    if (!existing) throw new AppError('Lesson not found.', 404, 'NOT_FOUND');
    await assertCourseOwnership(req, String(existing.courseId));
    const lesson = await Lesson.findByIdAndUpdate(
      id,
      { $set: payload },
      { new: true },
    ).lean();
    if (!lesson) throw new AppError('Lesson not found.', 404, 'NOT_FOUND');
    await recordAdminAudit(req, 'UPDATE_LESSON', 'lesson', id, { title: lesson.title });
    res.status(200).json({ success: true, data: { ...lesson, id: String(lesson._id) } });
    return;
  }

  const lesson = devAuthStore.lessons.get(id);
  if (!lesson) throw new AppError('Lesson not found.', 404, 'NOT_FOUND');
  await assertCourseOwnership(req, lesson.courseId);
  Object.assign(lesson, payload, { updatedAt: new Date() });
  await recordAdminAudit(req, 'UPDATE_LESSON', 'lesson', id, { title: lesson.title });
  res.status(200).json({ success: true, data: { ...lesson, id } });
}

export async function deleteLessonHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');
  let courseId = '';
  if (isMongoConnected()) {
    const existing = await Lesson.findById(id).select('courseId').lean();
    if (existing) {
      courseId = String(existing.courseId);
      await assertCourseOwnership(req, courseId);
    }
    const removed = await Lesson.findByIdAndDelete(id).lean();
    if (removed) {
      if (!courseId) courseId = String(removed.courseId);
      await Promise.all([
        deleteMediaObject(removed.videoKey || removed.videoUrl),
        deleteMediaObject(removed.thumbnailKey || removed.thumbnailUrl),
        ...(removed.pdfResources ?? []).map((p) =>
          deleteMediaObject(p.fileKey || p.fileUrl),
        ),
      ]);
    }
  } else {
    const removed = devAuthStore.lessons.get(id);
    if (removed) {
      courseId = removed.courseId;
      await assertCourseOwnership(req, courseId);
    }
    devAuthStore.lessons.delete(id);
    if (removed) {
      void deleteMediaObject(removed.videoKey || removed.videoUrl);
      void deleteMediaObject(removed.thumbnailKey || removed.thumbnailUrl);
      removed.pdfResources.forEach((p) => void deleteMediaObject(p.fileKey || p.fileUrl));
    }
  }
  await recordAdminAudit(req, 'DELETE_LESSON', 'lesson', id);
  publicCatalogCache.clear();
  if (courseId) {
    emitLessonDeleted(courseId, id);
  } else {
    emitCatalogUpdated('DELETE_LESSON', id);
  }
  res.status(200).json({ success: true });
}

export const reorderLessonsSchema = z.object({
  lessonIds: z.array(z.string().trim().min(1)).min(1),
});

export async function reorderLessonsHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const { lessonIds } = reorderLessonsSchema.parse(req.body);

  const firstId = lessonIds[0];
  if (isMongoConnected()) {
    if (firstId) {
      const first = await Lesson.findById(firstId).select('courseId').lean();
      if (first) await assertCourseOwnership(req, String(first.courseId));
    }
    await Promise.all(
      lessonIds.map((lid, idx) =>
        Lesson.findByIdAndUpdate(lid, { $set: { order: idx } }),
      ),
    );
  } else {
    if (firstId) {
      const first = devAuthStore.lessons.get(firstId);
      if (first) await assertCourseOwnership(req, first.courseId);
    }
    lessonIds.forEach((lid, idx) => {
      const l = devAuthStore.lessons.get(lid);
      if (l) l.order = idx;
    });
  }
  await recordAdminAudit(req, 'REORDER_LESSONS', 'lesson', undefined, {
    count: lessonIds.length,
  });
  res.status(200).json({ success: true });
}

export async function getAdminSignedReadUrlHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) throw new AppError('Unauthorized', 401, 'ADMIN_UNAUTHORIZED');
  const key = String(req.query.key ?? '').trim();
  if (!key) throw new AppError('Media key is required.', 400, 'MISSING_KEY');
  const signed = await getSignedReadUrl(key, req.adminUser.id, 3600);
  res.status(200).json({
    success: true,
    data: { url: signed.url, expiresAt: signed.expiresAt.toISOString() },
  });
}

export const adminEnrollmentSchema = z.object({
  courseId: z.string().trim().min(1),
  paymentStatus: z.enum(['free', 'paid']).default('paid'),
  amountPaid: z.number().min(0).default(0),
  transactionId: z.string().trim().max(120).optional(),
});

export async function grantStudentEnrollmentHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const studentId = String(req.params.id ?? '');
  const payload = adminEnrollmentSchema.parse(req.body);
  const course = await findPublishedCourse(payload.courseId);
  if (!course) {
    throw new AppError('Published course not found.', 404, 'COURSE_NOT_FOUND');
  }

  const result = await grantEnrollment({
    userId: studentId,
    course,
    paymentStatus: payload.paymentStatus,
    amountPaid: payload.amountPaid,
    transactionId: payload.transactionId,
  });

  await recordAdminAudit(req, 'GRANT_ENROLLMENT', 'enrollment', `${studentId}:${course.id}`, {
    courseId: course.id,
    paymentStatus: payload.paymentStatus,
  });

  res.status(result.created ? 201 : 200).json({
    success: true,
    data: { studentId, courseId: course.id, enrolled: true },
  });
}

export async function revokeStudentEnrollmentHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const studentId = String(req.params.id ?? '');
  const courseId = String(req.params.courseId ?? '');
  await revokeEnrollment(studentId, courseId);
  await recordAdminAudit(req, 'REVOKE_ENROLLMENT', 'enrollment', `${studentId}:${courseId}`);
  res.status(200).json({ success: true });
}

// Storage Presign & Direct Upload
export const presignSchema = z.object({
  folder: z.enum(['thumbnails', 'videos', 'pdfs', 'notifications']),
  fileName: z.string().trim().min(1).max(180),
  contentType: z.string().trim().min(3).max(120),
});

export async function presignUploadHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const payload = presignSchema.parse(req.body);
  const signed = await createPresignedUpload(payload);
  res.status(200).json({ success: true, data: signed });
}

export async function directUploadHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const file = req.file;
  if (!file) {
    throw new AppError('No file provided in upload.', 400, 'MISSING_FILE');
  }
  const folderRaw = String(req.body.folder ?? 'thumbnails');
  const allowed: MediaFolder[] = ['thumbnails', 'videos', 'pdfs', 'notifications'];
  const folder: MediaFolder = allowed.includes(folderRaw as MediaFolder)
    ? (folderRaw as MediaFolder)
    : 'thumbnails';

  const result = await uploadBufferToObjectStore({
    folder,
    fileName: file.originalname,
    contentType: file.mimetype,
    buffer: file.buffer,
  });

  await recordAdminAudit(req, 'UPLOAD_MEDIA', folder, result.fileKey, {
    sizeBytes: result.sizeBytes,
  });
  res.status(201).json({ success: true, data: result });
}

// Push Notifications (FCM + In-App Delivery)
export const campaignPayloadSchema = z.object({
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(2).max(1000),
  imageUrl: z.string().trim().optional(),
  type: z.enum([
    'general',
    'new_course',
    'new_video',
    'new_pdf',
    'live_reminder',
    'exam',
    'important',
  ]),
  targetAudience: z.enum([
    'all',
    'selected',
    'course',
    'app_version',
    'new_students',
    'active',
    'inactive',
  ]),
  targetCourseId: z.string().trim().optional(),
  targetAppVersion: z.string().trim().optional(),
  selectedUserIds: z.array(z.string().trim()).default([]),
  actionMode: z.enum(['send_now', 'schedule', 'draft']),
  scheduledAt: z.string().trim().optional(),
});

async function resolveTargetStudents(payload: {
  targetAudience: string;
  targetCourseId?: string;
  targetAppVersion?: string;
  selectedUserIds: string[];
}): Promise<Array<{ id: string; fcmToken?: string }>> {
  return resolveNotificationRecipients(payload);
}

export async function listCampaignsHandler(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  if (isMongoConnected()) {
    const items = await NotificationCampaign.find()
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.status(200).json({
      success: true,
      data: items.map((c) => ({ ...c, id: String(c._id) })),
    });
    return;
  }

  const items = Array.from(devAuthStore.campaigns.values())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((c) => ({ ...c, id: c._id }));
  res.status(200).json({ success: true, data: items });
}

export async function createCampaignHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) throw new AppError('Unauthorized', 401, 'ADMIN_UNAUTHORIZED');
  const payload = campaignPayloadSchema.parse(req.body);

  const recipients = await resolveTargetStudents(payload);
  const status =
    payload.actionMode === 'draft'
      ? 'draft'
      : payload.actionMode === 'schedule'
        ? 'scheduled'
        : 'sent';

  let deliveredCount = 0;
  let failedCount = 0;

  if (status === 'sent') {
    const fcmTokens = recipients.map((r) => r.fcmToken ?? '').filter(Boolean);
    const fcmResult = await dispatchFcmMulticast({
      tokens: fcmTokens,
      title: payload.title,
      body: payload.message,
      imageUrl: payload.imageUrl,
      data: {
        type: payload.type,
        ...(payload.targetCourseId ? { courseId: payload.targetCourseId } : {}),
      },
    });
    await pruneInvalidFcmTokens(fcmResult.invalidTokens);
    // Every targeted student receives the isolated in-app notification + FCM if token registered
    deliveredCount = Math.max(0, recipients.length - fcmResult.failedCount);
    failedCount = fcmResult.failedCount;
  }

  if (isMongoConnected()) {
    const campaign = await NotificationCampaign.create({
      title: payload.title,
      message: payload.message,
      imageUrl: payload.imageUrl,
      type: payload.type,
      targetAudience: payload.targetAudience,
      targetCourseId: payload.targetCourseId,
      targetAppVersion: payload.targetAppVersion,
      selectedUserIds: payload.selectedUserIds,
      status,
      scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : undefined,
      sentAt: status === 'sent' ? new Date() : undefined,
      stats: {
        totalRecipients: recipients.length,
        deliveredCount,
        failedCount,
        clickCount: 0,
      },
      createdBy: req.adminUser.id,
    });

    if (status === 'sent' && recipients.length > 0) {
      await Notification.insertMany(
        recipients.map((r) => ({
          userId: r.id,
          campaignId: campaign._id,
          title: payload.title,
          message: payload.message,
          imageUrl: payload.imageUrl,
          type: payload.type,
          courseId: payload.targetCourseId,
          read: false,
          clicked: false,
        })),
      );
    }

    await recordAdminAudit(
      req,
      `NOTIFICATION_${status.toUpperCase()}`,
      'notification_campaign',
      String(campaign._id),
      { recipients: recipients.length, targetAudience: payload.targetAudience },
    );

    res.status(201).json({
      success: true,
      data: { ...campaign.toObject(), id: String(campaign._id) },
    });
    return;
  }

  const cid = devAuthStore.newId();
  const now = new Date();
  const campEntry = {
    _id: cid,
    title: payload.title,
    message: payload.message,
    imageUrl: payload.imageUrl,
    type: payload.type,
    targetAudience: payload.targetAudience,
    targetCourseId: payload.targetCourseId,
    targetAppVersion: payload.targetAppVersion,
    selectedUserIds: payload.selectedUserIds,
    status: status as 'draft' | 'scheduled' | 'sent',
    scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : undefined,
    sentAt: status === 'sent' ? now : undefined,
    stats: {
      totalRecipients: recipients.length,
      deliveredCount,
      failedCount,
      clickCount: 0,
    },
    createdBy: req.adminUser.id,
    createdAt: now,
  };
  devAuthStore.campaigns.set(cid, campEntry);

  if (status === 'sent') {
    for (const r of recipients) {
      const nid = devAuthStore.newId();
      devAuthStore.notifications.set(nid, {
        _id: nid,
        userId: r.id,
        campaignId: cid,
        title: payload.title,
        message: payload.message,
        imageUrl: payload.imageUrl,
        type: payload.type,
        courseId: payload.targetCourseId,
        read: false,
        clicked: false,
        createdAt: now,
      });
    }
  }

  await recordAdminAudit(
    req,
    `NOTIFICATION_${status.toUpperCase()}`,
    'notification_campaign',
    cid,
    { recipients: recipients.length, targetAudience: payload.targetAudience },
  );

  res.status(201).json({ success: true, data: { ...campEntry, id: cid } });
}

export async function sendExistingCampaignHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  const id = String(req.params.id ?? '');

  if (isMongoConnected()) {
    const camp = await NotificationCampaign.findById(id);
    if (!camp) throw new AppError('Campaign not found.', 404, 'NOT_FOUND');

    const recipients = await resolveTargetStudents({
      targetAudience: camp.targetAudience,
      targetCourseId: camp.targetCourseId,
      targetAppVersion: camp.targetAppVersion,
      selectedUserIds: camp.selectedUserIds,
    });
    const fcmResult = await dispatchFcmMulticast({
      tokens: recipients.map((r) => r.fcmToken ?? '').filter(Boolean),
      title: camp.title,
      body: camp.message,
      imageUrl: camp.imageUrl,
    });
    await pruneInvalidFcmTokens(fcmResult.invalidTokens);

    camp.status = 'sent';
    camp.sentAt = new Date();
    camp.stats = {
      totalRecipients: recipients.length,
      deliveredCount: recipients.length - fcmResult.failedCount,
      failedCount: fcmResult.failedCount,
      clickCount: camp.stats.clickCount,
    };
    await camp.save();

    if (recipients.length > 0) {
      await Notification.insertMany(
        recipients.map((r) => ({
          userId: r.id,
          campaignId: camp._id,
          title: camp.title,
          message: camp.message,
          imageUrl: camp.imageUrl,
          type: camp.type,
          courseId: camp.targetCourseId,
          read: false,
          clicked: false,
        })),
      );
    }

    await recordAdminAudit(req, 'NOTIFICATION_SENT', 'notification_campaign', id);
    res.status(200).json({ success: true, data: { ...camp.toObject(), id } });
    return;
  }

  const camp = devAuthStore.campaigns.get(id);
  if (!camp) throw new AppError('Campaign not found.', 404, 'NOT_FOUND');

  const recipients = await resolveTargetStudents(camp);
  camp.status = 'sent';
  camp.sentAt = new Date();
  camp.stats.totalRecipients = recipients.length;
  camp.stats.deliveredCount = recipients.length;

  for (const r of recipients) {
    const nid = devAuthStore.newId();
    devAuthStore.notifications.set(nid, {
      _id: nid,
      userId: r.id,
      campaignId: id,
      title: camp.title,
      message: camp.message,
      imageUrl: camp.imageUrl,
      type: camp.type,
      courseId: camp.targetCourseId,
      read: false,
      clicked: false,
      createdAt: new Date(),
    });
  }

  await recordAdminAudit(req, 'NOTIFICATION_SENT', 'notification_campaign', id);
  res.status(200).json({ success: true, data: { ...camp, id } });
}
