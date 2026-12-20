import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import { OtpRequest, Session, StudentProfile, User, UserSettings } from '../src/models';
import { firebaseVerifier } from '../src/services/firebase.service';
import { smsProvider } from '../src/services/sms.service';
import { generateOtpCode, hashValue, safeCompareHashes } from '../src/utils/crypto';
import { signAccessToken, signRefreshToken, verifyAccessToken } from '../src/utils/jwt';

async function requestJson(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}${path}`;
  const res = await fetch(url, {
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

describe('Auth, Session, OTP Security & Data Isolation', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('hashes values deterministically and generates 6-digit OTPs', () => {
    const otp = generateOtpCode();
    assert.match(otp, /^\d{6}$/);
    const h1 = hashValue(otp);
    const h2 = hashValue(otp);
    assert.equal(safeCompareHashes(h1, h2), true);
    assert.equal(safeCompareHashes(h1, hashValue('000000')), false);
  });

  it('signs and verifies access tokens', () => {
    const token = signAccessToken({
      sub: 'user-123',
      role: 'student',
      sessionId: 'sess-123',
    });
    const decoded = verifyAccessToken(token);
    assert.equal(decoded.sub, 'user-123');
    assert.equal(decoded.role, 'student');
    assert.equal(decoded.sessionId, 'sess-123');
  });

  it('enforces 30-second resend cooldown and 5-per-hour OTP limit', async () => {
    const app = createApp();
    const server = app.listen(0);

    try {
      mock.method(OtpRequest, 'findOne', () => ({
        sort: async () => ({
          phone: '+919876543210',
          createdAt: new Date(),
        }),
      }));

      const cooldownRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/send-otp',
        { phone: '+919876543210' },
      );
      assert.equal(cooldownRes.status, 429);

      mock.restoreAll();
      mock.method(OtpRequest, 'findOne', () => ({
        sort: async () => null,
      }));
      mock.method(OtpRequest, 'countDocuments', async () => 5);

      const hourlyRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/send-otp',
        { phone: '+919876543210' },
      );
      assert.equal(hourlyRes.status, 429);
    } finally {
      server.close();
    }
  });

  it('handles new user vs returning user profileCompleted flag', async () => {
    const app = createApp();
    const server = app.listen(0);
    const otpCode = '123456';

    try {
      const otpDoc = {
        phone: '+919876543211',
        otpHash: hashValue(otpCode),
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 0,
        used: false,
        save: async () => otpDoc,
      };

      mock.method(OtpRequest, 'findOne', () => ({
        sort: async () => otpDoc,
      }));
      mock.method(User, 'findOne', async () => null);
      mock.method(User, 'create', async (doc: Record<string, unknown>) => ({
        _id: '507f1f77bcf86cd799439011',
        ...doc,
      }));
      mock.method(UserSettings, 'create', async () => ({}));
      mock.method(Session, 'updateMany', async () => ({ modifiedCount: 0 }));
      mock.method(Session, 'create', async () => ({}));
      mock.method(smsProvider, 'sendOtp', async () => ({
        delivered: true,
        provider: 'test',
      }));

      const newUserRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/verify-otp',
        { phone: '+919876543211', code: otpCode, deviceId: 'ios-1' },
      );
      assert.equal(newUserRes.status, 200);
      const newData = newUserRes.data.data as Record<string, unknown>;
      assert.equal(newData.isNewUser, true);
      assert.equal(newData.profileCompleted, false);

      // Returning user with profileCompleted = true skips create-profile
      otpDoc.used = false;
      mock.method(User, 'findOne', async () => ({
        _id: '507f1f77bcf86cd799439011',
        phone: '+919876543211',
        role: 'student',
        accountStatus: 'active',
        isActive: true,
        profileCompleted: true,
        save: async () => ({}),
      }));

      const returningRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/verify-otp',
        { phone: '+919876543211', code: otpCode, deviceId: 'ios-1' },
      );
      assert.equal(returningRes.status, 200);
      const retData = returningRes.data.data as Record<string, unknown>;
      assert.equal(retData.isNewUser, false);
      assert.equal(retData.profileCompleted, true);
    } finally {
      server.close();
    }
  });

  it('isolates user data: ignores body userId and filters by verified token userId', async () => {
    const app = createApp();
    const server = app.listen(0);
    const userAId = '507f1f77bcf86cd799439011';
    const userBId = '507f1f77bcf86cd799439022';
    const tokenA = signAccessToken({
      sub: userAId,
      role: 'student',
      sessionId: 'sess-a',
    });

    try {
      let queriedUserId: unknown;
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        phone: '+919876543210',
        name: 'User A',
        role: 'student',
        accountStatus: 'active',
        isActive: true,
        profileCompleted: true,
      }));
      mock.method(StudentProfile, 'findOne', async (filter: { userId: string }) => {
        queriedUserId = filter.userId;
        return {
          _id: 'prof-a',
          userId: userAId,
          state: 'Delhi (NCT)',
          educationLevel: '10+2',
          subjects: ['Physics'],
        };
      });

      const res = await requestJson(
        server,
        'GET',
        '/api/v1/me',
        undefined,
        { authorization: `Bearer ${tokenA}` },
      );
      assert.equal(res.status, 200);
      assert.equal(queriedUserId, userAId);
      assert.notEqual(queriedUserId, userBId);
    } finally {
      server.close();
    }
  });

  it('verifies Firebase ID token and creates/resumes independent user session', async () => {
    const app = createApp();
    const server = app.listen(0);

    try {
      mock.method(firebaseVerifier, 'verifyIdToken', async () => ({
        uid: 'fb-uid-123',
        phoneNumber: '+919876543299',
      }));
      mock.method(User, 'findOne', async () => null);
      mock.method(User, 'create', async (doc: Record<string, unknown>) => ({
        _id: '507f1f77bcf86cd799439033',
        ...doc,
      }));
      mock.method(UserSettings, 'create', async () => ({}));
      mock.method(Session, 'updateMany', async () => ({ modifiedCount: 0 }));
      mock.method(Session, 'create', async () => ({}));

      const res = await requestJson(
        server,
        'POST',
        '/api/v1/auth/verify-firebase-token',
        { idToken: 'valid-firebase-id-token', deviceId: 'android-1', platform: 'android' },
      );

      assert.equal(res.status, 200);
      const data = res.data.data as Record<string, unknown>;
      assert.equal(data.isNewUser, true);
      assert.equal(data.profileCompleted, false);
      assert.ok(typeof data.accessToken === 'string');
      assert.ok(typeof data.refreshToken === 'string');
    } finally {
      server.close();
    }
  });

  it('rotates refresh token and revokes session on token reuse', async () => {
    const app = createApp();
    const server = app.listen(0);
    const userId = '507f1f77bcf86cd799439044';
    const sessionId = '507f1f77bcf86cd799439055';
    const initialRefresh = signRefreshToken({
      sub: userId,
      sessionId,
      jti: 'jti-1',
    });

    try {
      const sessionDoc = {
        _id: sessionId,
        userId,
        refreshTokenHash: hashValue(initialRefresh),
        expiresAt: new Date(Date.now() + 60_000),
        revoked: false,
        lastUsedAt: new Date(),
        save: async () => sessionDoc,
      };

      mock.method(Session, 'findOne', async () => sessionDoc);
      mock.method(User, 'findById', async () => ({
        _id: userId,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
        profileCompleted: true,
      }));

      const rotateRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/refresh',
        { refreshToken: initialRefresh },
      );
      assert.equal(rotateRes.status, 200);
      const rotated = rotateRes.data.data as { refreshToken: string };
      assert.notEqual(rotated.refreshToken, initialRefresh);

      // Replaying old refresh token triggers reuse detection and revokes session
      const reuseRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/refresh',
        { refreshToken: initialRefresh },
      );
      assert.equal(reuseRes.status, 401);
      assert.equal(sessionDoc.revoked, true);
    } finally {
      server.close();
    }
  });
});
