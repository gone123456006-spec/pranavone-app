import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { buildCorsOptions } from './config/cors';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { apiRouter } from './routes';
import { healthRouter } from './routes/health.route';
import { getKeepAliveStats } from './services/keep-alive.service';
import { logger } from './utils/logger';

const QUIET_PROBE_PATHS = new Set(['/', '/ping', '/health', '/healthz', '/api/v1/health']);

export function createApp(): express.Express {
  const app = express();

  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors(buildCorsOptions()));
  app.use(compression());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) => QUIET_PROBE_PATHS.has((req.url ?? '').split('?')[0] ?? ''),
      },
    }),
  );

  // Ultra-fast root & Render/keep-alive probe routes (bypass global rate limiter)
  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      service: 'pranavone-backend',
      status: 'ok',
      environment: env.NODE_ENV,
      health: '/health',
      api: '/api/v1/health',
      keepAlive: getKeepAliveStats(),
    });
  });

  app.get('/ping', (_req, res) => {
    res.status(200).json({
      success: true,
      status: 'alive',
      uptime: process.uptime(),
      ts: Date.now(),
    });
  });

  app.use('/health', healthRouter);
  app.use('/healthz', healthRouter);

  const globalApiLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: env.API_RATE_LIMIT_PER_5_MIN,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) =>
      env.NODE_ENV === 'test' ||
      req.path === '/health' ||
      req.path === '/ping' ||
      req.path.startsWith('/uploads/transfer/'),
    message: {
      success: false,
      message: 'Too many requests. Please slow down and try again shortly.',
      error: { code: 'RATE_LIMITED' },
    },
  });

  // Only serve public image folders statically in local dev; private videos/pdfs require signed URLs
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  app.use(
    '/uploads/thumbnails',
    express.static(path.join(uploadsRoot, 'thumbnails'), { maxAge: '7d' }),
  );
  app.use(
    '/uploads/notifications',
    express.static(path.join(uploadsRoot, 'notifications'), { maxAge: '7d' }),
  );

  app.use('/api/v1', globalApiLimiter, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
