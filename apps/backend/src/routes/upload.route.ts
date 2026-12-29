import express, { Router } from 'express';
import {
  completeTransferUploadHandler,
  getTransferStatusHandler,
  requireUploadTransferToken,
  updateTransferStateHandler,
  updateTransferStateSchema,
  uploadTransferChunkHandler,
} from '../controllers/resumable-upload.controller';
import { validateBody } from '../middleware/validate.middleware';

export const uploadTransferRouter = Router();

/**
 * Session-independent resumable upload transfer endpoints.
 * Scoped per jobId via long-lived `x-upload-token` so uploads continue even after user logout.
 */
uploadTransferRouter.use('/transfer/:id', requireUploadTransferToken);

uploadTransferRouter.get('/transfer/:id/status', getTransferStatusHandler);

uploadTransferRouter.put(
  '/transfer/:id/chunk/:index',
  express.raw({ type: '*/*', limit: '10mb' }),
  uploadTransferChunkHandler,
);

uploadTransferRouter.patch(
  '/transfer/:id/state',
  validateBody(updateTransferStateSchema),
  updateTransferStateHandler,
);

uploadTransferRouter.post('/transfer/:id/complete', completeTransferUploadHandler);
