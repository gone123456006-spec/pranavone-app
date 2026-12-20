import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it, mock } from 'node:test';
import { createApp } from '../src/app';
import {
  Notification,
  PrivateMessage,
  User,
  UserSettings,
} from '../src/models';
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

describe('Data Isolation, IDOR Prevention & E2EE Security', () => {
  const userAId = '507f1f77bcf86cd799439011';
  const userBId = '507f1f77bcf86cd799439022';

  afterEach(() => {
    mock.restoreAll();
  });

  it('blocks unauthenticated access to protected routes', async () => {
    const app = createApp();
    const server = app.listen(0);
    try {
      const res = await requestJson(server, 'GET', '/api/v1/settings');
      assert.equal(res.status, 401);
    } finally {
      server.close();
    }
  });

  it('prevents IDOR on notifications: User A cannot read/modify User B notification', async () => {
    const app = createApp();
    const server = app.listen(0);
    const tokenA = signAccessToken({
      sub: userAId,
      role: 'student',
      sessionId: 'sess-a',
    });

    try {
      let capturedFilter: Record<string, unknown> | undefined;
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(
        Notification,
        'findOneAndUpdate',
        async (filter: Record<string, unknown>) => {
          capturedFilter = filter;
          return null;
        },
      );

      const res = await requestJson(
        server,
        'PATCH',
        '/api/v1/notifications/notif-owned-by-b/read',
        undefined,
        { authorization: `Bearer ${tokenA}` },
      );

      assert.equal(res.status, 404);
      assert.equal(capturedFilter?.userId, userAId);
      assert.notEqual(capturedFilter?.userId, userBId);
    } finally {
      server.close();
    }
  });

  it('prevents cross-user and traversal access on private media keys', async () => {
    const app = createApp();
    const server = app.listen(0);
    const tokenA = signAccessToken({
      sub: userAId,
      role: 'student',
      sessionId: 'sess-a',
    });

    try {
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));

      // User A accessing User B's photo -> 403
      const crossRes = await requestJson(
        server,
        'GET',
        `/api/v1/media/private?key=users/${userBId}/avatar.jpg`,
        undefined,
        { authorization: `Bearer ${tokenA}` },
      );
      assert.equal(crossRes.status, 403);

      // Path traversal attempt -> 403
      const traversalRes = await requestJson(
        server,
        'GET',
        `/api/v1/media/private?key=users/${userAId}/../${userBId}/avatar.jpg`,
        undefined,
        { authorization: `Bearer ${tokenA}` },
      );
      assert.equal(traversalRes.status, 403);

      // User A accessing own media -> 200
      const ownRes = await requestJson(
        server,
        'GET',
        `/api/v1/media/private?key=users/${userAId}/avatar.jpg`,
        undefined,
        { authorization: `Bearer ${tokenA}` },
      );
      assert.equal(ownRes.status, 200);
    } finally {
      server.close();
    }
  });

  it('stores only E2EE ciphertext and ignores spoofed senderId', async () => {
    const app = createApp();
    const server = app.listen(0);
    const tokenA = signAccessToken({
      sub: userAId,
      role: 'student',
      sessionId: 'sess-a',
    });

    try {
      let createdDoc: Record<string, unknown> | undefined;
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(
        PrivateMessage,
        'create',
        async (doc: Record<string, unknown>) => {
          createdDoc = doc;
          return {
            _id: 'msg-1',
            ...doc,
            createdAt: new Date(),
          };
        },
      );

      const res = await requestJson(
        server,
        'POST',
        '/api/v1/messages',
        {
          senderId: userBId, // Attempted spoofing
          recipientId: userBId,
          ciphertext: 'base64-encrypted-payload',
          iv: '1234567890abcdef',
          authTag: 'abcdef1234567890',
        },
        { authorization: `Bearer ${tokenA}` },
      );

      assert.equal(res.status, 201);
      assert.equal(createdDoc?.senderId, userAId);
      assert.equal(createdDoc?.ciphertext, 'base64-encrypted-payload');
      assert.equal('plaintext' in (createdDoc ?? {}), false);
    } finally {
      server.close();
    }
  });

  it('isolates UserSettings updates to authenticated userId', async () => {
    const app = createApp();
    const server = app.listen(0);
    const tokenA = signAccessToken({
      sub: userAId,
      role: 'student',
      sessionId: 'sess-a',
    });

    try {
      let capturedFilter: Record<string, unknown> | undefined;
      mock.method(User, 'findById', async (id: string) => ({
        _id: id,
        role: 'student',
        isActive: true,
        accountStatus: 'active',
      }));
      mock.method(
        UserSettings,
        'findOneAndUpdate',
        async (filter: Record<string, unknown>) => {
          capturedFilter = filter;
          return { userId: userAId, language: 'hi' };
        },
      );

      const res = await requestJson(
        server,
        'PUT',
        '/api/v1/settings',
        { userId: userBId, language: 'hi' },
        { authorization: `Bearer ${tokenA}` },
      );

      assert.equal(res.status, 200);
      assert.equal(capturedFilter?.userId, userAId);
    } finally {
      server.close();
    }
  });
});
