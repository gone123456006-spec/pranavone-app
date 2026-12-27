import dns from 'node:dns';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { env } from './env';

export async function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI) {
    logger.warn('MONGODB_URI is not set; skipping database connection');
    return;
  }

  mongoose.set('strictQuery', true);

  const options: mongoose.ConnectOptions = {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 8000,
    socketTimeoutMS: 45000,
    autoIndex: env.NODE_ENV !== 'production',
  };

  try {
    await mongoose.connect(env.MONGODB_URI, options);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const isSrvDnsError =
      env.MONGODB_URI.startsWith('mongodb+srv://') &&
      (code === 'EBADRESP' || code === 'ECONNREFUSED' || code === 'ESERVFAIL');

    if (!isSrvDnsError) {
      throw err;
    }

    logger.warn(
      { code },
      'Local DNS failed SRV lookup for Atlas; retrying with public DNS (8.8.8.8, 1.1.1.1)',
    );
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    await mongoose.connect(env.MONGODB_URI, options);
  }

  logger.info(
    { database: mongoose.connection.name },
    'Connected to MongoDB Atlas',
  );
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}
