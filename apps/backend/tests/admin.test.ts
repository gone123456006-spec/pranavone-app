import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Enrollment, Session, StudentProfile, User } from '../src/models';
import { firebaseVerifier } from '../src/services/firebase.service';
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

describe('Admin RBAC, Authorization & Student Secret Redaction', () => {
  const studentId = '507f1f77bcf86cd799439051';
  const courseMgrId = '507f1f77bcf86cd799439052';
  const superAdminId = '507f1f77bcf86cd799439053';

  afterEach(() => {
    mock.restoreAll();
  });

  it('rejects student JWTs on admin API endpoints', async () => {
    const app = createApp();
    const server = app.listen(0);
    const studentToken = signAccessToken({
      sub: studentId,
      role: 'student',
      sessionId: 'sess-student',
    });

    try {
      const res = await requestJson(
        server,
        'GET',
        '/api/v1/admin/dashboard',
        undefined,
        { authorization: `Bearer ${studentToken}` },
      );
      assert.equal(res.status, 403);
    } finally {
      server.close();
    }
  });

  it('enforces role-based access control: course_manager cannot access super_admin endpoints', async () => {
    const app = createApp();
    const server = app.listen(0);
    const mgrToken = signAccessToken({
      sub: courseMgrId,
      role: 'admin',
      sessionId: 'sess-cm',
    });

    try {
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        email: 'courses@pranavone.in',
        name: 'Course Lead',
        role: 'admin',
        adminRole: 'course_manager',
        isActive: true,
        accountStatus: 'active',
      }));

      const res = await requestJson(
        server,
        'GET',
        '/api/v1/admin/app-config',
        undefined,
        { authorization: `Bearer ${mgrToken}` },
      );
      assert.equal(res.status, 403);
    } finally {
      server.close();
    }
  });

  it('redacts passwordHash and refreshTokenHash from admin student detail view', async () => {
    const app = createApp();
    const server = app.listen(0);
    const adminToken = signAccessToken({
      sub: superAdminId,
      role: 'admin',
      sessionId: 'sess-sa',
    });

    try {
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        email: 'admin@pranavone.in',
        name: 'Super Admin',
        role: 'admin',
        adminRole: 'super_admin',
        isActive: true,
        accountStatus: 'active',
      }));

      mock.method(User, 'findOne', () => ({
        lean: async () => ({
          _id: studentId,
          name: 'Aarav Verma',
          phone: '+919876543210',
          email: 'aarav@example.com',
          passwordHash: '$2b$10$secretHashMustNeverLeak',
          role: 'student',
          accountStatus: 'active',
          profileCompleted: true,
          subscriptionStatus: 'free',
          createdAt: new Date(),
        }),
      }));

      mock.method(StudentProfile, 'findOne', () => ({
        lean: async () => ({
          userId: studentId,
          educationLevel: 'Class 11',
          state: 'Delhi',
        }),
      }));

      mock.method(Session, 'find', () => ({
        select: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => [
                {
                  _id: '507f1f77bcf86cd799439099',
                  deviceName: 'Pixel 9',
                  platform: 'android',
                  appVersion: '1.0.0',
                  revoked: false,
                  createdAt: new Date(),
                  lastUsedAt: new Date(),
                },
              ],
            }),
          }),
        }),
      }));

      mock.method(Enrollment, 'find', () => ({
        sort: () => ({
          lean: async () => [],
        }),
      }));

      const res = await requestJson(
        server,
        'GET',
        `/api/v1/admin/students/${studentId}`,
        undefined,
        { authorization: `Bearer ${adminToken}` },
      );

      assert.equal(res.status, 200);
      const serialized = JSON.stringify(res.data);
      assert.equal(serialized.includes('passwordHash'), false);
      assert.equal(serialized.includes('secretHashMustNeverLeak'), false);
      assert.equal(serialized.includes('refreshTokenHash'), false);
    } finally {
      server.close();
    }
  });

  it('enforces multi-teacher registration, profile isolation, and course ownership', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const app = createApp();
    const server = app.listen(0);
    const suffix = `${Date.now()}`;

    try {
      const regA = await requestJson(server, 'POST', '/api/v1/admin/auth/register', {
        name: 'Teacher Alpha',
        email: `alpha-${suffix}@pranavone.in`,
        password: 'Password@123',
        headline: 'Physics Mentor',
        subjects: ['Physics'],
      });
      assert.equal(regA.status, 201);
      const dataA = regA.data.data as {
        accessToken: string;
        admin: { id: string; adminRole: string; teacherVerificationStatus: string };
      };
      assert.equal(dataA.admin.adminRole, 'teacher');
      assert.equal(dataA.admin.teacherVerificationStatus, 'pending');

      const regB = await requestJson(server, 'POST', '/api/v1/admin/auth/register', {
        name: 'Teacher Beta',
        email: `beta-${suffix}@pranavone.in`,
        password: 'Password@123',
        headline: 'Chemistry Mentor',
        subjects: ['Chemistry'],
      });
      assert.equal(regB.status, 201);
      const dataB = regB.data.data as {
        accessToken: string;
        admin: { id: string };
      };

      // Unverified teacher cannot create courses yet
      const blockedBeforeVerify = await requestJson(
        server,
        'POST',
        '/api/v1/admin/courses',
        {
          title: `Blocked Batch ${suffix}`,
          description: 'Should fail until verified',
          targetClass: 'Class 12',
          courseType: 'Recorded',
          language: 'Hinglish',
          price: 999,
          status: 'published',
        },
        { authorization: `Bearer ${dataA.accessToken}` },
      );
      assert.equal(blockedBeforeVerify.status, 403);

      // Teachers cannot access Main Admin dashboard or students directory
      const blockedDashboard = await requestJson(
        server,
        'GET',
        '/api/v1/admin/dashboard',
        undefined,
        { authorization: `Bearer ${dataA.accessToken}` },
      );
      assert.equal(blockedDashboard.status, 403);

      // Main Admin signs in and verifies Teacher A and Teacher B
      const saLogin = await requestJson(server, 'POST', '/api/v1/admin/auth/login', {
        email: env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in',
        password: env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027',
      });
      assert.equal(saLogin.status, 200);
      const saToken = (saLogin.data.data as { accessToken: string }).accessToken;

      const verifyA = await requestJson(
        server,
        'PATCH',
        `/api/v1/admin/teachers/${dataA.admin.id}/verify`,
        { verificationStatus: 'approved' },
        { authorization: `Bearer ${saToken}` },
      );
      assert.equal(verifyA.status, 200);

      const verifyB = await requestJson(
        server,
        'PATCH',
        `/api/v1/admin/teachers/${dataB.admin.id}/verify`,
        { verificationStatus: 'approved' },
        { authorization: `Bearer ${saToken}` },
      );
      assert.equal(verifyB.status, 200);

      const createCourseRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/courses',
        {
          title: `Alpha Mechanics Batch ${suffix}`,
          description: 'Complete mechanics batch',
          targetClass: 'Class 12',
          courseType: 'Recorded',
          language: 'Hinglish',
          price: 1999,
          status: 'published',
        },
        { authorization: `Bearer ${dataA.accessToken}` },
      );
      assert.equal(createCourseRes.status, 201);
      const courseAId = (createCourseRes.data.data as { id: string }).id;

      // Teacher B must NOT see Teacher A's course
      const listB = await requestJson(
        server,
        'GET',
        '/api/v1/admin/courses',
        undefined,
        { authorization: `Bearer ${dataB.accessToken}` },
      );
      assert.equal(listB.status, 200);
      const coursesB = listB.data.data as Array<{ id: string }>;
      assert.equal(coursesB.some((c) => c.id === courseAId), false);

      // Teacher B must be blocked from modifying or deleting Teacher A's course
      const patchForbidden = await requestJson(
        server,
        'PATCH',
        `/api/v1/admin/courses/${courseAId}`,
        { title: 'Hijacked Title' },
        { authorization: `Bearer ${dataB.accessToken}` },
      );
      assert.equal(patchForbidden.status, 403);

      const deleteForbidden = await requestJson(
        server,
        'DELETE',
        `/api/v1/admin/courses/${courseAId}`,
        undefined,
        { authorization: `Bearer ${dataB.accessToken}` },
      );
      assert.equal(deleteForbidden.status, 403);

      // Teacher A can update their own profile
      const profileUpdate = await requestJson(
        server,
        'PUT',
        '/api/v1/admin/profile',
        {
          name: 'Dr. Teacher Alpha',
          headline: 'Senior JEE Physics Mentor',
          subjects: ['Physics', 'Mechanics'],
          city: 'Delhi',
        },
        { authorization: `Bearer ${dataA.accessToken}` },
      );
      assert.equal(profileUpdate.status, 200);
      const updatedProfile = profileUpdate.data.data as {
        name: string;
        teacherProfile: { city: string };
      };
      assert.equal(updatedProfile.name, 'Dr. Teacher Alpha');
      assert.equal(updatedProfile.teacherProfile.city, 'Delhi');

      // Teacher A must be blocked from Super Admin routes
      const superAdminOnly = await requestJson(
        server,
        'GET',
        '/api/v1/admin/users',
        undefined,
        { authorization: `Bearer ${dataA.accessToken}` },
      );
      assert.equal(superAdminOnly.status, 403);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      server.close();
    }
  });

  it('authenticates teachers via Firebase Google ID token and syncs Google profile photo', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const app = createApp();
    const server = app.listen(0);
    const suffix = `${Date.now()}`;

    try {
      mock.method(firebaseVerifier, 'verifyIdToken', async () => ({
        uid: `google-uid-${suffix}`,
        email: `google-teacher-${suffix}@gmail.com`,
        emailVerified: true,
        name: 'Prof. Rohan Verma',
        picture: 'https://lh3.googleusercontent.com/a/demo-teacher-dp',
      }));

      // First login creates a brand new isolated teacher account
      const firstRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/google',
        { idToken: 'valid-firebase-google-id-token-1234567890' },
      );
      assert.equal(firstRes.status, 201);
      const firstData = firstRes.data.data as {
        accessToken: string;
        isNewAccount: boolean;
        admin: {
          name: string;
          adminRole: string;
          profileCompleted: boolean;
          avatarUrl: string;
        };
      };
      assert.equal(firstData.isNewAccount, true);
      assert.equal(firstData.admin.adminRole, 'teacher');
      assert.equal(firstData.admin.profileCompleted, false);
      assert.equal(firstData.admin.name, 'Prof. Rohan Verma');
      assert.equal(
        firstData.admin.avatarUrl,
        'https://lh3.googleusercontent.com/a/demo-teacher-dp',
      );

      // Teacher completes their profile inside their account
      const completeRes = await requestJson(
        server,
        'PUT',
        '/api/v1/admin/profile',
        {
          name: 'Prof. Rohan Verma',
          headline: 'JEE Mathematics Mentor',
          subjects: ['Mathematics'],
          city: 'Jaipur',
        },
        { authorization: `Bearer ${firstData.accessToken}` },
      );
      assert.equal(completeRes.status, 200);
      assert.equal(
        (completeRes.data.data as { profileCompleted: boolean }).profileCompleted,
        true,
      );

      // Second login signs into the same teacher account without duplicating
      const secondRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/google',
        { idToken: 'valid-firebase-google-id-token-1234567890' },
      );
      assert.equal(secondRes.status, 200);
      const secondData = secondRes.data.data as {
        isNewAccount: boolean;
        admin: { profileCompleted: boolean };
      };
      assert.equal(secondData.isNewAccount, false);
      assert.equal(secondData.admin.profileCompleted, true);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      server.close();
    }
  });

  it('requires admin email + password followed by Google verification with any valid Google account', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const app = createApp();
    const server = app.listen(0);

    try {
      const adminEmail = env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in';
      const adminPassword = env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027';

      // Step 1 + 2: Verify email + password -> returns challengeToken (not full accessToken)
      const verifyRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/verify-credentials',
        { email: adminEmail, password: adminPassword },
      );
      assert.equal(verifyRes.status, 200);
      const challengeToken = (verifyRes.data.data as { challengeToken: string })
        .challengeToken;
      assert.ok(challengeToken);

      // Step 3: Complete with Google Firebase ID token -> returns real admin accessToken
      mock.method(firebaseVerifier, 'verifyIdToken', async () => ({
        uid: 'admin-google-uid-primary',
        email: 'owner@gmail.com',
        emailVerified: true,
        name: 'Pranavone Owner',
      }));

      const completeRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/complete-google',
        {
          challengeToken,
          idToken: 'valid-admin-google-firebase-token-123456',
        },
      );
      assert.equal(completeRes.status, 200);
      const completeData = completeRes.data.data as {
        accessToken: string;
        admin: { adminRole: string };
      };
      assert.ok(completeData.accessToken);
      assert.equal(completeData.admin.adminRole, 'super_admin');

      // Subsequent login with another valid Google account after email+password also succeeds
      mock.restoreAll();
      mock.method(firebaseVerifier, 'verifyIdToken', async () => ({
        uid: 'another-valid-google-uid',
        email: 'owner2@gmail.com',
        emailVerified: true,
      }));

      const secondGoogleRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/complete-google',
        {
          challengeToken,
          idToken: 'valid-other-google-firebase-token-123456',
        },
      );
      assert.equal(secondGoogleRes.status, 200);
      const secondData = secondGoogleRes.data.data as {
        accessToken: string;
        admin: { adminRole: string };
      };
      assert.ok(secondData.accessToken);
      assert.equal(secondData.admin.adminRole, 'super_admin');
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      server.close();
    }
  });
});
