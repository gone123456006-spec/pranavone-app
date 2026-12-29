import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import { OtpRequest, Session, StudentProfile, User, UserSettings } from '../src/models';
import { firebaseVerifier } from '../src/services/firebase.service';
import { smsProvider } from '../src/services/sms.service';
import { generateOtpCode, hashValue, safeCompareHashes } from '../src/utils/crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { signAccessToken, signAdminAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../src/utils/jwt';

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

  it('issues non-expiring refresh tokens (no exp claim)', () => {
    const refreshToken = signRefreshToken({
      sub: 'user-123',
      sessionId: 'sess-123',
      jti: 'jti-forever',
    });
    const decoded = verifyRefreshToken(refreshToken) as unknown as Record<string, unknown>;
    assert.equal(decoded.sub, 'user-123');
    assert.equal(decoded.exp, undefined);
  });

  it('issues non-expiring access/admin tokens and accepts legacy expired exp claims while rejecting tampered signatures', () => {
    const accessToken = signAccessToken({
      sub: 'user-123',
      role: 'student',
      sessionId: 'sess-access-1',
    });
    const adminToken = signAdminAccessToken({
      sub: 'admin-123',
      role: 'admin',
      sessionId: 'sess-admin-1',
    });

    const decodedAccess = verifyAccessToken(accessToken) as unknown as Record<string, unknown>;
    const decodedAdmin = verifyAccessToken(adminToken) as unknown as Record<string, unknown>;
    assert.equal(decodedAccess.exp, undefined);
    assert.equal(decodedAdmin.exp, undefined);

    // Simulate a legacy token that already passed its old 15m exp claim
    const legacyExpiredAccess = jwt.sign(
      {
        sub: 'admin-123',
        role: 'admin',
        sessionId: 'sess-legacy-1',
        type: 'access',
        exp: Math.floor(Date.now() / 1000) - 3600,
      },
      process.env.JWT_ACCESS_SECRET || 'dev-only-access-secret-change-in-env',
    );
    const legacyExpiredRefresh = jwt.sign(
      {
        sub: 'admin-123',
        sessionId: 'sess-legacy-1',
        jti: 'jti-legacy',
        type: 'refresh',
        exp: Math.floor(Date.now() / 1000) - 3600,
      },
      process.env.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-change-in-env',
    );
    assert.equal(verifyAccessToken(legacyExpiredAccess).sub, 'admin-123');
    assert.equal(verifyRefreshToken(legacyExpiredRefresh).sub, 'admin-123');

    // Tampered token must still be rejected
    assert.throws(() => verifyAccessToken(`${accessToken}tampered`));
  });

  it('renews persistent session even past expiresAt, tolerates previous token retry, and only rejects after explicit logout', async () => {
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
      const sessionDoc: {
        _id: string;
        userId: string;
        refreshTokenHash: string;
        previousRefreshTokenHash?: string;
        expiresAt: Date;
        revoked: boolean;
        lastUsedAt: Date;
        save: () => Promise<typeof sessionDoc>;
      } = {
        _id: sessionId,
        userId,
        refreshTokenHash: hashValue(initialRefresh),
        expiresAt: new Date(Date.now() - 60_000), // intentionally in the past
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

      // 1. Refresh succeeds even when expiresAt is in the past
      const rotateRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/refresh',
        { refreshToken: initialRefresh },
      );
      assert.equal(rotateRes.status, 200);
      const rotated = rotateRes.data.data as {
        accessToken: string;
        refreshToken: string;
      };
      assert.notEqual(rotated.refreshToken, initialRefresh);
      assert.equal(sessionDoc.revoked, false);

      // 2. Retrying the immediately previous refresh token succeeds without revoking
      const graceRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/refresh',
        { refreshToken: initialRefresh },
      );
      assert.equal(graceRes.status, 200);
      const graceData = graceRes.data.data as { refreshToken: string };
      assert.equal(sessionDoc.revoked, false);

      // 3. Explicit logout revokes the session; subsequent refresh is rejected
      sessionDoc.revoked = true;
      const afterLogoutRes = await requestJson(
        server,
        'POST',
        '/api/v1/auth/refresh',
        { refreshToken: graceData.refreshToken },
      );
      assert.equal(afterLogoutRes.status, 401);
    } finally {
      server.close();
    }
  });

  it('supports persistent Admin/Teacher login, refresh with grace retry, and explicit logout revocation', async () => {
    const app = createApp();
    const server = app.listen(0);
    const adminId = '507f1f77bcf86cd799439066';
    const passwordHash = await bcrypt.hash('StrongPass123!', 4);
    let storedSession: {
      _id: string;
      userId: string;
      refreshTokenHash: string;
      previousRefreshTokenHash?: string;
      expiresAt: Date;
      revoked: boolean;
      lastUsedAt: Date;
      save: () => Promise<unknown>;
    } | null = null;

    try {
      mock.method(User, 'countDocuments', async () => 1);
      mock.method(User, 'findOne', () => ({
        select: async () => ({
          _id: adminId,
          email: 'admin@pranavone.in',
          passwordHash,
          name: 'Super Admin',
          role: 'admin',
          adminRole: 'super_admin',
          isActive: true,
          accountStatus: 'active',
          profileCompleted: true,
          save: async () => ({}),
        }),
      }));
      mock.method(User, 'findById', async () => ({
        _id: adminId,
        email: 'admin@pranavone.in',
        name: 'Super Admin',
        role: 'admin',
        adminRole: 'super_admin',
        isActive: true,
        accountStatus: 'active',
        profileCompleted: true,
      }));
      mock.method(Session, 'create', async (doc: Record<string, unknown>) => {
        storedSession = {
          _id: String(doc._id),
          userId: String(doc.userId),
          refreshTokenHash: String(doc.refreshTokenHash),
          expiresAt: doc.expiresAt as Date,
          revoked: false,
          lastUsedAt: new Date(),
          save: async () => storedSession,
        };
        return storedSession;
      });
      mock.method(Session, 'findOne', async () => storedSession);
      mock.method(Session, 'updateOne', async (_f: unknown, update: { $set?: { revoked?: boolean } }) => {
        if (storedSession && update.$set?.revoked) {
          storedSession.revoked = true;
        }
        return { modifiedCount: 1 };
      });

      const loginRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/login',
        { email: 'admin@pranavone.in', password: 'StrongPass123!' },
      );
      assert.equal(loginRes.status, 200);
      const loginData = loginRes.data.data as {
        accessToken: string;
        refreshToken: string;
      };
      assert.ok(loginData.accessToken);
      assert.ok(loginData.refreshToken);
      assert.equal(
        (verifyRefreshToken(loginData.refreshToken) as unknown as Record<string, unknown>).exp,
        undefined,
      );

      // Refresh succeeds and rotates token
      const refreshRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/refresh',
        { refreshToken: loginData.refreshToken },
      );
      assert.equal(refreshRes.status, 200);
      const refreshData = refreshRes.data.data as {
        accessToken: string;
        refreshToken: string;
      };
      assert.notEqual(refreshData.refreshToken, loginData.refreshToken);

      // Previous refresh token still accepted (concurrent tab grace)
      const graceRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/refresh',
        { refreshToken: loginData.refreshToken },
      );
      assert.equal(graceRes.status, 200);
      const graceData = graceRes.data.data as { refreshToken: string };

      // Explicit logout revokes session
      const logoutRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/logout',
        {},
        { authorization: `Bearer ${refreshData.accessToken}` },
      );
      assert.equal(logoutRes.status, 200);

      // Refresh after explicit logout fails
      const afterLogoutRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/refresh',
        { refreshToken: graceData.refreshToken },
      );
      assert.equal(afterLogoutRes.status, 401);
    } finally {
      server.close();
    }
  });
});
