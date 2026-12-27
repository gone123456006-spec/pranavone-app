import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface KeepAliveStats {
  enabled: boolean;
  running: boolean;
  targetUrl: string | null;
  intervalMs: number;
  totalPings: number;
  successfulPings: number;
  failedPings: number;
  lastPingAt: string | null;
  lastStatus: number | null;
  lastError: string | null;
}

const REQUEST_TIMEOUT_MS = 4000;

let activeTimer: NodeJS.Timeout | null = null;
let isShuttingDown = false;
let currentTargetUrl: string | null = null;

const stats = {
  totalPings: 0,
  successfulPings: 0,
  failedPings: 0,
  lastPingAt: null as string | null,
  lastStatus: null as number | null,
  lastError: null as string | null,
};

/**
 * Resolves the keep-alive URL in priority order:
 * explicit `KEEP_ALIVE_URL` -> `PUBLIC_BASE_URL` -> `RENDER_EXTERNAL_URL` -> loopback `127.0.0.1:PORT`.
 */
export function resolveKeepAliveUrl(): string {
  const base =
    env.KEEP_ALIVE_URL ||
    env.PUBLIC_BASE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://127.0.0.1:${env.PORT}`;

  const trimmed = base.replace(/\/+$/, '');
  if (trimmed.endsWith('/ping') || trimmed.endsWith('/health') || trimmed.endsWith('/healthz')) {
    return trimmed;
  }
  return `${trimmed}/ping`;
}

/** Sends a single keep-alive ping with an abort timeout and updates runtime telemetry. */
export async function executeKeepAlivePing(targetUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  stats.totalPings += 1;
  stats.lastPingAt = new Date().toISOString();

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'user-agent': 'pranavone-keep-alive/1.0',
        'cache-control': 'no-cache',
      },
    });
    stats.lastStatus = response.status;
    // Drain body cleanly to keep connection pooling healthy without leaks
    await response.arrayBuffer().catch(() => {});

    if (response.ok) {
      stats.successfulPings += 1;
      stats.lastError = null;
      return true;
    }

    stats.failedPings += 1;
    stats.lastError = `HTTP ${response.status}`;
    return false;
  } catch (err) {
    stats.failedPings += 1;
    stats.lastStatus = null;
    stats.lastError = err instanceof Error ? err.message : 'Ping failed';
    return false;
  } finally {
    clearTimeout(abortTimer);
  }
}

function scheduleNextTick(): void {
  if (isShuttingDown || !currentTargetUrl) return;
  activeTimer = setTimeout(() => {
    void tickKeepAlive();
  }, env.KEEP_ALIVE_INTERVAL_MS);
  activeTimer.unref?.();
}

async function tickKeepAlive(): Promise<void> {
  if (isShuttingDown || !currentTargetUrl) return;
  const previousError = stats.lastError;
  const ok = await executeKeepAlivePing(currentTargetUrl);
  if (!ok && stats.lastError !== previousError) {
    logger.warn(
      { targetUrl: currentTargetUrl, error: stats.lastError, status: stats.lastStatus },
      'Keep-alive ping warning',
    );
  }
  scheduleNextTick();
}

/**
 * Starts a non-overlapping keep-alive pinger (default every 1000ms) so the server
 * actively stays warm and sends continuous keep-alive requests without piling up timers.
 */
export function startKeepAliveService(overrideUrl?: string): void {
  if (env.NODE_ENV === 'test' || !env.KEEP_ALIVE_ENABLED) return;
  if (activeTimer) return;

  isShuttingDown = false;
  currentTargetUrl = overrideUrl ?? resolveKeepAliveUrl();
  logger.info(
    { targetUrl: currentTargetUrl, intervalMs: env.KEEP_ALIVE_INTERVAL_MS },
    'Keep-alive anti-sleep pinger started',
  );
  scheduleNextTick();
}

export function stopKeepAliveService(): void {
  isShuttingDown = true;
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  currentTargetUrl = null;
}

export function getKeepAliveStats(): KeepAliveStats {
  return {
    enabled: env.KEEP_ALIVE_ENABLED && env.NODE_ENV !== 'test',
    running: Boolean(activeTimer && !isShuttingDown),
    targetUrl: currentTargetUrl,
    intervalMs: env.KEEP_ALIVE_INTERVAL_MS,
    ...stats,
  };
}
