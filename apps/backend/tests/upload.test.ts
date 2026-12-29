import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { devAuthStore } from '../src/services/dev-store.service';
import { deleteMediaObject } from '../src/services/storage.service';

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
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

async function requestBinary(
  server: http.Server,
  method: string,
  path: string,
  chunk: Buffer,
  headers?: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const res = await fetch(`http://127.0.0.1:${address.port}${path}`, {
    method,
    headers: {
      'content-type': 'application/octet-stream',
      ...headers,
    },
    body: new Uint8Array(chunk),
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

describe('Persistent Resumable Background Video Upload System', () => {
  it('survives logout mid-upload, deduplicates retries, resumes chunks, and publishes lesson', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const app = createApp();
    const server = app.listen(0);

    try {
      const loginRes = await requestJson(server, 'POST', '/api/v1/admin/auth/login', {
        email: env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in',
        password: env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027',
      });
      assert.equal(loginRes.status, 200);
      const adminToken = (loginRes.data.data as { accessToken: string }).accessToken;

      const chunkSize = 256 * 1024;
      const chunk0 = Buffer.alloc(chunkSize, 0x61);
      const chunk1 = Buffer.alloc(1024 * 64, 0x62);
      const totalBytes = chunkSize + chunk1.byteLength;
      const clientKey = `dedup-test-${Date.now()}`;

      // 1. Initialize resumable upload
      const initRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/uploads/init',
        {
          clientUploadKey: clientKey,
          courseId: '1',
          title: 'Resumable Lecture Test',
          teacherName: 'Pranav Sir',
          durationText: '04:10',
          fileName: 'lecture-test.mp4',
          mimeType: 'video/mp4',
          totalBytes,
          originalFileSizeBytes: totalBytes * 2,
          compressionSavedBytes: totalBytes,
          compressionPercent: 50,
          videoWidth: 1920,
          videoHeight: 1080,
          videoBitrateKbps: 1850,
          videoCodec: 'H.264 (AVC)',
          videoFormat: 'MP4',
          chunkSize,
        },
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(initRes.status, 201);
      const initData = initRes.data.data as {
        job: { id: string; totalChunks: number };
        uploadToken: string;
        deduplicated: boolean;
      };
      assert.equal(initData.deduplicated, false);
      assert.equal(initData.job.totalChunks, 2);

      const jobId = initData.job.id;
      const uploadToken = initData.uploadToken;

      // 2. Upload chunk 0
      const put0 = await requestBinary(
        server,
        'PUT',
        `/api/v1/uploads/transfer/${jobId}/chunk/0`,
        chunk0,
        { 'x-upload-token': uploadToken },
      );
      assert.equal(put0.status, 200);
      assert.deepEqual(
        (put0.data.data as { uploadedChunks: number[] }).uploadedChunks,
        [0],
      );

      // 3. Re-initializing with same clientUploadKey deduplicates and preserves chunk 0
      const dupInit = await requestJson(
        server,
        'POST',
        '/api/v1/admin/uploads/init',
        {
          clientUploadKey: clientKey,
          courseId: '1',
          title: 'Resumable Lecture Test',
          teacherName: 'Pranav Sir',
          durationText: '04:10',
          fileName: 'lecture-test.mp4',
          mimeType: 'video/mp4',
          totalBytes,
          originalFileSizeBytes: totalBytes * 2,
          compressionSavedBytes: totalBytes,
          compressionPercent: 50,
          videoWidth: 1920,
          videoHeight: 1080,
          videoBitrateKbps: 1850,
          videoCodec: 'H.264 (AVC)',
          videoFormat: 'MP4',
          chunkSize,
        },
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(dupInit.status, 200);
      assert.equal((dupInit.data.data as { deduplicated: boolean }).deduplicated, true);
      assert.deepEqual(
        (dupInit.data.data as { job: { uploadedChunks: number[] } }).job.uploadedChunks,
        [0],
      );

      // 4. User logs out! Transfer MUST still continue and complete via uploadToken
      const logoutRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/auth/logout',
        {},
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(logoutRes.status, 200);

      // Status check works after logout via uploadToken and shows chunk 0 intact
      const statusAfterLogout = await requestJson(
        server,
        'GET',
        `/api/v1/uploads/transfer/${jobId}/status`,
        undefined,
        { 'x-upload-token': uploadToken },
      );
      assert.equal(statusAfterLogout.status, 200);
      assert.deepEqual(
        (statusAfterLogout.data.data as { uploadedChunks: number[] }).uploadedChunks,
        [0],
      );

      // Upload remaining chunk 1 while logged out
      const put1 = await requestBinary(
        server,
        'PUT',
        `/api/v1/uploads/transfer/${jobId}/chunk/1`,
        chunk1,
        { 'x-upload-token': uploadToken },
      );
      assert.equal(put1.status, 200);
      assert.equal((put1.data.data as { progress: number }).progress, 100);

      // Complete & process asynchronously while logged out
      const completeRes = await requestJson(
        server,
        'POST',
        `/api/v1/uploads/transfer/${jobId}/complete`,
        {},
        { 'x-upload-token': uploadToken },
      );
      assert.equal(completeRes.status, 202);

      // Wait briefly for background merge + Lesson publish (handles real Firebase Storage compose latency)
      let finalStatus = '';
      let finalLessonId: string | undefined;
      let finalVideoKey: string | undefined;
      for (let i = 0; i < 40; i += 1) {
        const poll = await requestJson(
          server,
          'GET',
          `/api/v1/uploads/transfer/${jobId}/status`,
          undefined,
          { 'x-upload-token': uploadToken },
        );
        const pollData = poll.data.data as {
          status: string;
          lessonId?: string;
          finalVideoKey?: string;
        };
        finalStatus = pollData.status;
        finalLessonId = pollData.lessonId;
        finalVideoKey = pollData.finalVideoKey;
        if (finalStatus === 'completed' || finalStatus === 'failed') break;
        await new Promise((r) => setTimeout(r, 250));
      }

      assert.equal(finalStatus, 'completed');
      assert.ok(finalLessonId);
      const savedLesson = devAuthStore.lessons.get(finalLessonId);
      assert.ok(savedLesson);
      assert.equal(savedLesson.fileSizeBytes, totalBytes);
      assert.equal(savedLesson.originalFileSizeBytes, totalBytes * 2);
      assert.equal(savedLesson.compressionSavedBytes, totalBytes);
      assert.equal(savedLesson.compressionPercent, 50);
      assert.equal(savedLesson.videoWidth, 1920);
      assert.equal(savedLesson.videoHeight, 1080);
      assert.equal(savedLesson.videoBitrateKbps, 1850);
      assert.equal(savedLesson.videoCodec, 'H.264 (AVC)');
      assert.equal(savedLesson.videoFormat, 'MP4');
      await deleteMediaObject(finalVideoKey);
      devAuthStore.lessons.delete(finalLessonId);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      server.close();
    }
  });

  it('never deletes partial upload on logout/disconnect and cleans up only on explicit cancel', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const app = createApp();
    const server = app.listen(0);

    try {
      const loginRes = await requestJson(server, 'POST', '/api/v1/admin/auth/login', {
        email: env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in',
        password: env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027',
      });
      const adminToken = (loginRes.data.data as { accessToken: string }).accessToken;

      const chunkSize = 256 * 1024;
      const initRes = await requestJson(
        server,
        'POST',
        '/api/v1/admin/uploads/init',
        {
          clientUploadKey: `cancel-test-${Date.now()}`,
          courseId: '1',
          title: 'Cancel Safety Test',
          fileName: 'cancel-test.mp4',
          totalBytes: chunkSize * 2,
          chunkSize,
        },
        { authorization: `Bearer ${adminToken}` },
      );
      const { job, uploadToken } = initRes.data.data as {
        job: { id: string };
        uploadToken: string;
      };

      await requestBinary(
        server,
        'PUT',
        `/api/v1/uploads/transfer/${job.id}/chunk/0`,
        Buffer.alloc(chunkSize, 0x63),
        { 'x-upload-token': uploadToken },
      );

      // Simulate client disconnect/pause
      const pauseRes = await requestJson(
        server,
        'PATCH',
        `/api/v1/uploads/transfer/${job.id}/state`,
        { status: 'paused', statusMessage: 'Offline' },
        { 'x-upload-token': uploadToken },
      );
      assert.equal(pauseRes.status, 200);
      assert.equal((pauseRes.data.data as { status: string }).status, 'paused');

      // Chunks remain preserved until explicit cancel
      const jobsList = await requestJson(
        server,
        'GET',
        '/api/v1/admin/uploads/jobs',
        undefined,
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(jobsList.status, 200);
      const found = (jobsList.data.data as Array<{ id: string; uploadedChunks: number[] }>).find(
        (j) => j.id === job.id,
      );
      assert.ok(found);
      assert.deepEqual(found.uploadedChunks, [0]);

      // Explicit cancel deletes staging chunks and rejects further chunk uploads
      const cancelRes = await requestJson(
        server,
        'POST',
        `/api/v1/admin/uploads/jobs/${job.id}/cancel`,
        {},
        { authorization: `Bearer ${adminToken}` },
      );
      assert.equal(cancelRes.status, 200);
      assert.equal((cancelRes.data.data as { status: string }).status, 'cancelled');

      const rejectedChunk = await requestBinary(
        server,
        'PUT',
        `/api/v1/uploads/transfer/${job.id}/chunk/1`,
        Buffer.alloc(chunkSize, 0x64),
        { 'x-upload-token': uploadToken },
      );
      assert.equal(rejectedChunk.status, 409);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      server.close();
    }
  });
});
