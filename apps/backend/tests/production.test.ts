import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import {
  AuditLog,
  Chapter,
  Course,
  Enrollment,
  Lesson,
  Notification,
  NotificationCampaign,
  Subject,
  User,
} from '../src/models';
import { processDueScheduledCampaigns } from '../src/services/notification-scheduler.service';
import {
  normalizeMediaKey,
  verifyMediaStreamToken,
} from '../src/services/storage.service';
import { publicCatalogCache } from '../src/utils/cache';
import { signAccessToken } from '../src/utils/jwt';

async function requestJson(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown>; headers: Headers }> {
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const res = await fetch(`http://127.0.0.1:${address.port}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data, headers: res.headers };
}

describe('Production Backend: Signed Media, Enrollments, FCM & Scheduler', () => {
  const studentA = '507f1f77bcf86cd799439061';
  const courseId = '507f1f77bcf86cd799439071';
  const lessonId = '507f1f77bcf86cd799439081';

  afterEach(() => {
    mock.restoreAll();
  });

  it('rejects path traversal and unauthorized folders in Firebase Storage keys', () => {
    assert.equal(normalizeMediaKey('videos/lecture-1.mp4'), 'videos/lecture-1.mp4');
    assert.throws(() => normalizeMediaKey('../secrets/env'));
    assert.throws(() => normalizeMediaKey('private/unknown.mp4'));
    assert.throws(() => verifyMediaStreamToken('forged.jwt.token'));
  });

  it('blocks unenrolled students from accessing paid course lesson media', async () => {
    const app = createApp();
    const server = app.listen(0);
    const token = signAccessToken({
      sub: studentA,
      role: 'student',
      sessionId: 'sess-enr-1',
    });

    try {
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(Course, 'findOne', () => ({
        select: () => ({
          lean: async () => ({
            _id: courseId,
            title: 'Paid JEE Batch',
            price: 4999,
            isFree: false,
            status: 'published',
          }),
        }),
      }));
      mock.method(Enrollment, 'exists', async () => null);

      const res = await requestJson(
        server,
        'GET',
        `/api/v1/courses/${courseId}/lessons/${lessonId}/media`,
        undefined,
        { authorization: `Bearer ${token}` },
      );

      assert.equal(res.status, 403);
      assert.equal(
        (res.data.error as { code?: string })?.code,
        'PAYMENT_REQUIRED',
      );
    } finally {
      server.close();
    }
  });

  it('issues short-lived signed video & PDF URLs to enrolled students only', async () => {
    const app = createApp();
    const server = app.listen(0);
    const token = signAccessToken({
      sub: studentA,
      role: 'student',
      sessionId: 'sess-enr-2',
    });

    try {
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(Course, 'findOne', () => ({
        select: () => ({
          lean: async () => ({
            _id: courseId,
            title: 'Paid JEE Batch',
            price: 4999,
            isFree: false,
            status: 'published',
          }),
        }),
      }));
      mock.method(Enrollment, 'exists', async () => ({ _id: 'enr-1' }));
      mock.method(Lesson, 'findOne', () => ({
        select: () => ({
          lean: async () => ({
            _id: lessonId,
            courseId,
            title: 'Electrostatics Lecture 1',
            videoKey: 'videos/electrostatics-1.mp4',
            pdfResources: [
              {
                title: 'Class 01 Notes.pdf',
                fileKey: 'pdfs/class-01.pdf',
                fileUrl: '',
              },
            ],
          }),
        }),
      }));

      const res = await requestJson(
        server,
        'GET',
        `/api/v1/courses/${courseId}/lessons/${lessonId}/media`,
        undefined,
        { authorization: `Bearer ${token}` },
      );

      assert.equal(res.status, 200);
      const data = res.data.data as {
        videoUrl: string;
        pdfUrl: string;
        expiresAt: string;
      };
      assert.ok(
        data.videoUrl.includes('/api/v1/media/stream?token=') ||
          data.videoUrl.includes('X-Goog-Signature='),
      );
      assert.ok(
        data.pdfUrl.includes('/api/v1/media/stream?token=') ||
          data.pdfUrl.includes('X-Goog-Signature='),
      );
      assert.ok(data.expiresAt);
    } finally {
      server.close();
    }
  });

  it('registers FCM token strictly for the authenticated user', async () => {
    const app = createApp();
    const server = app.listen(0);
    const token = signAccessToken({
      sub: studentA,
      role: 'student',
      sessionId: 'sess-fcm-1',
    });

    try {
      let updatedUserId = '';
      let updatedToken = '';
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(
        User,
        'findByIdAndUpdate',
        async (id: string, update: { $set?: { fcmToken?: string } }) => {
          updatedUserId = String(id);
          updatedToken = update.$set?.fcmToken ?? '';
          return null;
        },
      );

      const res = await requestJson(
        server,
        'POST',
        '/api/v1/devices/fcm-token',
        { fcmToken: 'fcm-device-token-1234567890', platform: 'android' },
        { authorization: `Bearer ${token}` },
      );

      assert.equal(res.status, 200);
      assert.equal(updatedUserId, studentA);
      assert.equal(updatedToken, 'fcm-device-token-1234567890');
    } finally {
      server.close();
    }
  });

  it('dispatches due scheduled notification campaigns via worker', async () => {
    let savedStatus = '';
    let insertedCount = 0;

    const fakeCamp = {
      _id: '507f1f77bcf86cd799439091',
      title: 'Exam Reminder',
      message: 'Mock test opens at 6 PM',
      type: 'exam',
      targetAudience: 'all',
      selectedUserIds: [] as string[],
      status: 'scheduled',
      stats: {
        totalRecipients: 0,
        deliveredCount: 0,
        failedCount: 0,
        clickCount: 0,
      },
      save: async function () {
        savedStatus = this.status;
      },
    };

    mock.method(NotificationCampaign, 'find', () => ({
      sort: () => ({
        limit: async () => [fakeCamp],
      }),
    }));
    mock.method(User, 'find', () => ({
      select: () => ({
        lean: async () => [{ _id: studentA, fcmToken: 'tok-abc' }],
      }),
    }));
    mock.method(Notification, 'insertMany', async (docs: unknown[]) => {
      insertedCount = docs.length;
      return docs;
    });

    const processed = await processDueScheduledCampaigns(new Date());
    assert.equal(processed, 1);
    assert.equal(savedStatus, 'sent');
    assert.equal(insertedCount, 1);
  });

  it('serves GET /api/v1/courses with no-cache headers and immediately reflects course and lesson deletions', async () => {
    const app = createApp();
    const server = app.listen(0);
    const adminId = '507f1f77bcf86cd799439051';
    const adminToken = signAccessToken({
      sub: adminId,
      role: 'admin',
      sessionId: 'sess-admin-del-1',
    });

    const cid = '507f1f77bcf86cd799439101';
    const sid = '507f1f77bcf86cd799439102';
    const chid = '507f1f77bcf86cd799439103';
    const lid1 = '507f1f77bcf86cd799439104';
    const lid2 = '507f1f77bcf86cd799439105';
    const now = new Date();

    const coursesStore = [
      {
        _id: cid,
        title: 'Sync Test Physics',
        slug: 'sync-test-physics',
        category: 'Physics',
        targetClass: 'Class 12',
        language: 'English',
        courseType: 'Recorded',
        startedOnText: "Dec'26",
        price: 0,
        isFree: true,
        instructorName: 'Test Faculty',
        durationText: '2h',
        description: 'Deletion sync test course',
        bannerBg: '#F3F4F6',
        bannerAccent: '#111827',
        status: 'published',
        createdAt: now,
        updatedAt: now,
      },
    ];
    const sectionsStore = [
      { _id: sid, courseId: cid, title: 'Section 1', order: 0 },
    ];
    const chaptersStore = [
      { _id: chid, courseId: cid, subjectId: sid, title: 'Chapter 1', order: 0 },
    ];
    const lessonsStore = [
      {
        _id: lid1,
        courseId: cid,
        subjectId: sid,
        chapterId: chid,
        title: 'Lesson 1',
        description: '',
        teacherName: 'Test Faculty',
        durationText: '10:00',
        pdfResources: [],
        order: 0,
        isPublished: true,
      },
      {
        _id: lid2,
        courseId: cid,
        subjectId: sid,
        chapterId: chid,
        title: 'Lesson 2',
        description: '',
        teacherName: 'Test Faculty',
        durationText: '12:00',
        pdfResources: [],
        order: 1,
        isPublished: true,
      },
    ];

    mock.method(User, 'findById', async (id: string) =>
      id === adminId
        ? {
            _id: adminId,
            email: 'admin@pranavone.test',
            name: 'Admin',
            role: 'admin',
            adminRole: 'super_admin',
            isActive: true,
            accountStatus: 'active',
            profileCompleted: true,
          }
        : null,
    );
    mock.method(AuditLog, 'create', async () => ({}));
    mock.method(Course, 'find', () => ({
      sort: () => ({
        lean: async () => [...coursesStore],
      }),
    }));
    mock.method(Course, 'findByIdAndDelete', (id: string) => ({
      lean: async () => {
        const idx = coursesStore.findIndex((c) => c._id === id);
        if (idx === -1) return null;
        const [removed] = coursesStore.splice(idx, 1);
        return removed;
      },
    }));
    mock.method(Subject, 'find', () => ({
      sort: () => ({
        lean: async () => [...sectionsStore],
      }),
    }));
    mock.method(Subject, 'deleteMany', async () => {
      sectionsStore.length = 0;
      return { deletedCount: 1 };
    });
    mock.method(Chapter, 'find', () => ({
      sort: () => ({
        lean: async () => [...chaptersStore],
      }),
    }));
    mock.method(Chapter, 'deleteMany', async () => {
      chaptersStore.length = 0;
      return { deletedCount: 1 };
    });
    mock.method(Lesson, 'find', (filter: { courseId?: string | { $in?: string[] } }) => {
      const match = lessonsStore.filter((l) =>
        typeof filter?.courseId === 'string' ? l.courseId === filter.courseId : true,
      );
      return {
        sort: () => ({ lean: async () => [...match] }),
        select: () => ({ lean: async () => [...match] }),
      };
    });
    mock.method(Lesson, 'findById', (id: string) => ({
      select: () => ({
        lean: async () => lessonsStore.find((l) => l._id === id) ?? null,
      }),
    }));
    mock.method(Lesson, 'findByIdAndDelete', (id: string) => ({
      lean: async () => {
        const idx = lessonsStore.findIndex((l) => l._id === id);
        if (idx === -1) return null;
        const [removed] = lessonsStore.splice(idx, 1);
        return removed;
      },
    }));
    mock.method(Lesson, 'deleteMany', async (filter: { courseId?: string }) => {
      const before = lessonsStore.length;
      for (let i = lessonsStore.length - 1; i >= 0; i -= 1) {
        if (!filter?.courseId || lessonsStore[i]?.courseId === filter.courseId) {
          lessonsStore.splice(i, 1);
        }
      }
      return { deletedCount: before - lessonsStore.length };
    });
    mock.method(Enrollment, 'deleteMany', async () => ({ deletedCount: 0 }));

    publicCatalogCache.clear();

    try {
      // Initial fetch warms publicCatalogCache and verifies Cache-Control headers
      const initial = await requestJson(server, 'GET', '/api/v1/courses');
      assert.equal(initial.status, 200);
      const cacheHeader = initial.headers.get('cache-control') ?? '';
      assert.ok(cacheHeader.includes('no-cache'), `Expected no-cache in ${cacheHeader}`);
      assert.ok(cacheHeader.includes('no-store'), `Expected no-store in ${cacheHeader}`);
      const initialCourses = initial.data.data as Array<{
        id: string;
        videos: Array<{ id: string }>;
        sections: Array<{ chapters: Array<{ lessons: Array<{ id: string }> }> }>;
      }>;
      const initialMatch = initialCourses.find((c) => c.id === cid);
      assert.ok(initialMatch);
      assert.equal(initialMatch.videos.length, 2);

      // Delete one lesson and verify immediate removal from cached catalog endpoint
      const delLesson = await requestJson(
        server,
        'DELETE',
        `/api/v1/admin/lessons/${lid1}`,
        undefined,
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(delLesson.status, 200);

      const afterLessonDel = await requestJson(server, 'GET', '/api/v1/courses');
      assert.equal(afterLessonDel.status, 200);
      const afterLessonCourses = afterLessonDel.data.data as Array<{
        id: string;
        videos: Array<{ id: string }>;
        sections: Array<{ chapters: Array<{ lessons: Array<{ id: string }> }> }>;
      }>;
      const updatedMatch = afterLessonCourses.find((c) => c.id === cid);
      assert.ok(updatedMatch);
      assert.deepEqual(
        updatedMatch.videos.map((v) => v.id),
        [lid2],
      );
      assert.deepEqual(
        updatedMatch.sections[0]?.chapters[0]?.lessons.map((l) => l.id),
        [lid2],
      );

      // Delete the course and verify immediate removal from cached catalog endpoint
      const delCourse = await requestJson(
        server,
        'DELETE',
        `/api/v1/admin/courses/${cid}`,
        undefined,
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(delCourse.status, 200);

      const afterCourseDel = await requestJson(server, 'GET', '/api/v1/courses');
      assert.equal(afterCourseDel.status, 200);
      const afterCourseList = afterCourseDel.data.data as Array<{ id: string }>;
      assert.equal(
        afterCourseList.some((c) => c.id === cid),
        false,
      );
    } finally {
      publicCatalogCache.clear();
      server.close();
    }
  });
});
