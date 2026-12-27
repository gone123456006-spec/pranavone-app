import mongoose from 'mongoose';
import { isMongoConnected } from '../middleware/admin.middleware';
import { AppError } from '../middleware/error.middleware';
import { Course, Enrollment, Lesson, User } from '../models';
import { devAuthStore } from './dev-store.service';

export interface CourseAccessInfo {
  id: string;
  title: string;
  price: number;
  isFree: boolean;
  status: string;
}

export interface LessonMediaInfo {
  id: string;
  courseId: string;
  title: string;
  videoKey?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  pdfResources: Array<{ title: string; fileKey: string; fileUrl: string; sizeBytes?: number }>;
}

function isValidId(id: string): boolean {
  return !isMongoConnected() || mongoose.isValidObjectId(id);
}

export function isCourseFree(course: { isFree?: boolean; price?: number }): boolean {
  return Boolean(course.isFree) || (course.price ?? 0) <= 0;
}

export async function findPublishedCourse(courseId: string): Promise<CourseAccessInfo | null> {
  if (!courseId || !isValidId(courseId)) return null;
  if (isMongoConnected()) {
    const c = await Course.findOne({ _id: courseId, status: 'published' })
      .select('title price isFree status')
      .lean();
    return c
      ? { id: String(c._id), title: c.title, price: c.price, isFree: c.isFree, status: c.status }
      : null;
  }
  const c = devAuthStore.courses.get(courseId);
  return c && c.status === 'published'
    ? { id: c._id, title: c.title, price: c.price, isFree: c.isFree, status: c.status }
    : null;
}

export async function findPublishedLesson(lessonId: string): Promise<LessonMediaInfo | null> {
  if (!lessonId || !isValidId(lessonId)) return null;
  if (isMongoConnected()) {
    const l = await Lesson.findOne({ _id: lessonId, isPublished: true })
      .select('courseId title videoKey videoUrl thumbnailUrl pdfResources')
      .lean();
    return l
      ? {
          id: String(l._id),
          courseId: String(l.courseId),
          title: l.title,
          videoKey: l.videoKey,
          videoUrl: l.videoUrl,
          thumbnailUrl: l.thumbnailUrl,
          pdfResources: l.pdfResources ?? [],
        }
      : null;
  }
  const l = devAuthStore.lessons.get(lessonId);
  return l && l.isPublished
    ? {
        id: l._id,
        courseId: l.courseId,
        title: l.title,
        videoKey: l.videoKey,
        videoUrl: l.videoUrl,
        thumbnailUrl: l.thumbnailUrl,
        pdfResources: l.pdfResources ?? [],
      }
    : null;
}

/** True only when THIS user holds an active (non-refunded, non-expired) enrollment. */
export async function hasActiveEnrollment(userId: string, courseId: string): Promise<boolean> {
  const now = new Date();
  if (isMongoConnected()) {
    const found = await Enrollment.exists({
      userId,
      courseId,
      paymentStatus: { $in: ['free', 'paid'] },
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }],
    });
    return Boolean(found);
  }
  return Array.from(devAuthStore.enrollments.values()).some(
    (e) => e.userId === userId && e.courseId === courseId && e.paymentStatus !== 'refunded',
  );
}

export async function assertCourseAccess(userId: string, course: CourseAccessInfo): Promise<void> {
  if (await hasActiveEnrollment(userId, course.id)) return;
  throw new AppError(
    isCourseFree(course)
      ? 'Enroll in this free course to start watching.'
      : 'Purchase this course to unlock its lessons.',
    403,
    isCourseFree(course) ? 'ENROLLMENT_REQUIRED' : 'PAYMENT_REQUIRED',
  );
}

export async function grantEnrollment(params: {
  userId: string;
  course: CourseAccessInfo;
  paymentStatus: 'free' | 'paid';
  amountPaid?: number;
  transactionId?: string;
}): Promise<{ created: boolean }> {
  const { userId, course } = params;
  const now = new Date();

  if (isMongoConnected()) {
    const result = await Enrollment.updateOne(
      { userId, courseId: course.id },
      {
        $set: {
          courseTitle: course.title,
          paymentStatus: params.paymentStatus,
          amountPaid: params.amountPaid ?? 0,
          currency: 'INR',
          ...(params.transactionId ? { transactionId: params.transactionId } : {}),
        },
        $setOnInsert: { enrolledAt: now },
      },
      { upsert: true },
    );
    const created = result.upsertedCount > 0;
    await User.updateOne({ _id: userId }, { $addToSet: { enrolledCourseIds: course.id } });
    if (created) {
      await Course.updateOne({ _id: course.id }, { $inc: { enrollmentCount: 1 } });
    }
    return { created };
  }

  const existing = Array.from(devAuthStore.enrollments.values()).find(
    (e) => e.userId === userId && e.courseId === course.id,
  );
  if (existing) {
    existing.paymentStatus = params.paymentStatus;
    existing.amountPaid = params.amountPaid ?? existing.amountPaid;
    return { created: false };
  }
  const id = devAuthStore.newId();
  devAuthStore.enrollments.set(id, {
    _id: id,
    userId,
    courseId: course.id,
    courseTitle: course.title,
    amountPaid: params.amountPaid ?? 0,
    currency: 'INR',
    paymentStatus: params.paymentStatus,
    transactionId: params.transactionId,
    enrolledAt: now,
  });
  const user = devAuthStore.users.get(userId);
  if (user) {
    user.enrolledCourseIds = Array.from(new Set([...(user.enrolledCourseIds ?? []), course.id]));
  }
  const devCourse = devAuthStore.courses.get(course.id);
  if (devCourse) devCourse.enrollmentCount += 1;
  return { created: true };
}

export async function revokeEnrollment(userId: string, courseId: string): Promise<boolean> {
  if (isMongoConnected()) {
    const res = await Enrollment.deleteOne({ userId, courseId });
    await User.updateOne({ _id: userId }, { $pull: { enrolledCourseIds: courseId } });
    if (res.deletedCount > 0) {
      await Course.updateOne(
        { _id: courseId, enrollmentCount: { $gt: 0 } },
        { $inc: { enrollmentCount: -1 } },
      );
    }
    return res.deletedCount > 0;
  }
  for (const [id, e] of devAuthStore.enrollments) {
    if (e.userId === userId && e.courseId === courseId) {
      devAuthStore.enrollments.delete(id);
      const user = devAuthStore.users.get(userId);
      if (user) user.enrolledCourseIds = (user.enrolledCourseIds ?? []).filter((c) => c !== courseId);
      const devCourse = devAuthStore.courses.get(courseId);
      if (devCourse && devCourse.enrollmentCount > 0) devCourse.enrollmentCount -= 1;
      return true;
    }
  }
  return false;
}

export async function listUserEnrollments(userId: string) {
  if (isMongoConnected()) {
    const items = await Enrollment.find({ userId, paymentStatus: { $in: ['free', 'paid'] } })
      .select('courseId courseTitle paymentStatus enrolledAt expiresAt')
      .sort({ enrolledAt: -1 })
      .lean();
    return items.map((e) => ({
      courseId: String(e.courseId),
      courseTitle: e.courseTitle,
      paymentStatus: e.paymentStatus,
      enrolledAt: e.enrolledAt,
      expiresAt: e.expiresAt ?? null,
    }));
  }
  return Array.from(devAuthStore.enrollments.values())
    .filter((e) => e.userId === userId && e.paymentStatus !== 'refunded')
    .map((e) => ({
      courseId: e.courseId,
      courseTitle: e.courseTitle,
      paymentStatus: e.paymentStatus,
      enrolledAt: e.enrolledAt,
      expiresAt: null,
    }));
}
