import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import {
  Course,
  Enrollment,
  Lesson,
  Notification,
  NotificationCampaign,
  User,
} from '../src/models';
import { processDueScheduledCampaigns } from '../src/services/notification-scheduler.service';
import {
  normalizeMediaKey,
  verifyMediaStreamToken,
} from '../src/services/storage.service';
import { signAccessToken } from '../src/utils/jwt';

async function requestJson(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown> }> {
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
  return { status: res.status, data };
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
});
