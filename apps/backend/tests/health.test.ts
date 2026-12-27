import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApp } from '../src/app';
import {
  executeKeepAlivePing,
  getKeepAliveStats,
  resolveKeepAliveUrl,
} from '../src/services/keep-alive.service';

describe('Render Health, Probe Endpoints & Keep-Alive Service', () => {
  it('responds 200 on /, /ping, /health, /healthz, and /api/v1/health and sends keep-alive pings', async () => {
    const app = createApp();
    const server = app.listen(0);

    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const base = `http://127.0.0.1:${address.port}`;

      for (const path of ['/', '/ping', '/health', '/healthz', '/api/v1/health']) {
        const res = await fetch(`${base}${path}`);
        assert.equal(res.status, 200, `Expected 200 on ${path}`);
        const json = (await res.json()) as { success: boolean };
        assert.equal(json.success, true);
      }

      const pingOk = await executeKeepAlivePing(`${base}/ping`);
      assert.equal(pingOk, true);

      const stats = getKeepAliveStats();
      assert.ok(stats.totalPings >= 1);
      assert.ok(stats.successfulPings >= 1);
      assert.equal(stats.lastStatus, 200);
      assert.equal(stats.lastError, null);
      assert.ok(resolveKeepAliveUrl().endsWith('/ping') || resolveKeepAliveUrl().includes('http'));
    } finally {
      server.close();
    }
  });
});
