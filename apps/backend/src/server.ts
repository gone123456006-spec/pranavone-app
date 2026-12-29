import http from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import {
  startKeepAliveService,
  stopKeepAliveService,
} from './services/keep-alive.service';
import {
  startNotificationScheduler,
  stopNotificationScheduler,
} from './services/notification-scheduler.service';
import { recoverInterruptedUploadJobs } from './services/resumable-upload.service';
import { initSockets } from './sockets';
import { logger } from './utils/logger';

async function bootstrap(): Promise<void> {
  await connectDatabase();

  const app = createApp();
  const server = http.createServer(app);

  // Align HTTP keep-alive timeouts above Render's reverse proxy timeout (60s) to avoid 502s.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  initSockets(server);
  startNotificationScheduler();
  void recoverInterruptedUploadJobs();

  server.listen(env.PORT, '0.0.0.0', () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV, render: Boolean(process.env.RENDER) },
      'Backend server listening',
    );
    startKeepAliveService();
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down server');
    stopKeepAliveService();
    stopNotificationScheduler();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Failed to start backend server');
  process.exit(1);
});
