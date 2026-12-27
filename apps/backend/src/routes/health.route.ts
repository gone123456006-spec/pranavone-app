import { Router } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { getKeepAliveStats } from '../services/keep-alive.service';

const MONGOOSE_STATE_MAP: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const readyState = mongoose.connection.readyState;
  const database = MONGOOSE_STATE_MAP[readyState] ?? 'disconnected';

  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'pranavone-backend',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
      database,
      keepAlive: getKeepAliveStats(),
    },
  });
});
