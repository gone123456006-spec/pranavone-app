import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  type AdminRequest,
  isTeacherScoped,
  recordAdminAudit,
} from '../middleware/admin.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  cancelUploadJobExplicitly,
  getVerifiedUploadJobStatus,
  initOrResumeUploadJob,
  listUploadJobsForOwner,
  recordUploadChunk,
  retryUploadJob,
  updateUploadJobClientState,
  finalizeUploadJob,
} from '../services/resumable-upload.service';
import { verifyUploadTransferToken } from '../utils/jwt';

export interface UploadTransferRequest extends Request {
  uploadTransfer?: {
    jobId: string;
    ownerId: string;
  };
}

export const initUploadJobSchema = z.object({
  clientUploadKey: z.string().trim().min(4).max(200),
  courseId: z.string().trim().min(1),
  sectionId: z.string().trim().optional(),
  chapterId: z.string().trim().optional(),
  editingLessonId: z.string().trim().optional(),
  lessonOrder: z.number().int().min(0).optional(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(3000).default(''),
  teacherName: z.string().trim().max(120).default('Pranavone Faculty'),
  durationText: z.string().trim().max(40).default('0:00'),
  isPublished: z.boolean().default(true),
  thumbnailKey: z.string().trim().optional(),
  thumbnailUrl: z.string().trim().optional(),
  pdfResources: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        fileKey: z.string().trim().min(1),
        fileUrl: z.string().trim().default(''),
        sizeBytes: z.number().min(0).optional(),
      }),
    )
    .default([]),
  fileName: z.string().trim().min(1).max(220),
  mimeType: z.string().trim().min(3).max(120).default('video/mp4'),
  totalBytes: z.number().int().min(1).max(10 * 1024 * 1024 * 1024),
  originalFileSizeBytes: z.number().min(0).optional(),
  compressionSavedBytes: z.number().min(0).optional(),
  compressionPercent: z.number().min(0).max(100).optional(),
  videoWidth: z.number().int().min(0).optional(),
  videoHeight: z.number().int().min(0).optional(),
  videoBitrateKbps: z.number().min(0).optional(),
  videoCodec: z.string().trim().max(40).optional(),
  videoFormat: z.string().trim().max(40).optional(),
  chunkSize: z.number().int().min(256 * 1024).max(8 * 1024 * 1024).optional(),
});

export const updateTransferStateSchema = z.object({
  status: z.enum(['paused', 'retrying', 'uploading', 'failed']),
  statusMessage: z.string().trim().max(240).optional(),
  errorMessage: z.string().trim().max(500).optional(),
  retryCount: z.number().int().min(0).optional(),
});

export function requireUploadTransferToken(
  req: UploadTransferRequest,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const rawHeader = req.headers['x-upload-token'];
    const token =
      typeof rawHeader === 'string' && rawHeader.trim()
        ? rawHeader.trim()
        : '';

    if (!token) {
      throw new AppError(
        'Upload transfer token is required.',
        401,
        'UPLOAD_TOKEN_REQUIRED',
      );
    }

    const decoded = verifyUploadTransferToken(token);
    const paramJobId = String(req.params.id ?? '');
    if (decoded.jobId !== paramJobId) {
      throw new AppError(
        'Upload token does not match this job.',
        403,
        'UPLOAD_TOKEN_MISMATCH',
      );
    }

    req.uploadTransfer = {
      jobId: decoded.jobId,
      ownerId: decoded.ownerId,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export async function initUploadJobHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const payload = initUploadJobSchema.parse(req.body);
  const { job, deduplicated } = await initOrResumeUploadJob({
    ownerId: req.adminUser.id,
    ownerRole: req.adminUser.userRole,
    ownerName: req.adminUser.name,
    isTeacherScoped: isTeacherScoped(req),
    ...payload,
  });

  await recordAdminAudit(
    req,
    deduplicated ? 'RESUME_UPLOAD_JOB' : 'INIT_UPLOAD_JOB',
    'upload_job',
    job.id,
    { fileName: job.fileName, totalBytes: job.totalBytes },
  );

  res.status(deduplicated ? 200 : 201).json({
    success: true,
    data: {
      job,
      uploadToken: job.uploadToken,
      deduplicated,
    },
  });
}

export async function listAdminUploadJobsHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const jobs = await listUploadJobsForOwner({
    requesterId: req.adminUser.id,
    requesterRole: req.adminUser.adminRole,
    isTeacherScoped: isTeacherScoped(req),
    includeTransferTokens: true,
  });
  res.status(200).json({ success: true, data: jobs });
}

export async function getAdminUploadJobHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const jobId = String(req.params.id ?? '');
  const job = await getVerifiedUploadJobStatus(
    jobId,
    req.adminUser.id,
    req.adminUser.adminRole === 'super_admin',
  );
  res.status(200).json({ success: true, data: job });
}

export async function cancelAdminUploadJobHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const jobId = String(req.params.id ?? '');
  const job = await cancelUploadJobExplicitly({
    jobId,
    requesterId: req.adminUser.id,
    allowAllOwners: req.adminUser.adminRole === 'super_admin',
  });
  await recordAdminAudit(req, 'CANCEL_UPLOAD_JOB', 'upload_job', jobId);
  res.status(200).json({ success: true, data: job });
}

export async function retryAdminUploadJobHandler(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  if (!req.adminUser) {
    throw new AppError('Authentication required.', 401, 'ADMIN_UNAUTHORIZED');
  }
  const jobId = String(req.params.id ?? '');
  const job = await retryUploadJob({
    jobId,
    requesterId: req.adminUser.id,
    allowAllOwners: req.adminUser.adminRole === 'super_admin',
  });
  await recordAdminAudit(req, 'RETRY_UPLOAD_JOB', 'upload_job', jobId);
  res.status(200).json({
    success: true,
    data: {
      job,
      uploadToken: job.uploadToken,
    },
  });
}

// =========================================================================
// Session-Independent Transfer Handlers (continue running even after logout)
// =========================================================================

export async function getTransferStatusHandler(
  req: UploadTransferRequest,
  res: Response,
): Promise<void> {
  if (!req.uploadTransfer) {
    throw new AppError('Upload token required.', 401, 'UPLOAD_TOKEN_REQUIRED');
  }
  const job = await getVerifiedUploadJobStatus(
    req.uploadTransfer.jobId,
    req.uploadTransfer.ownerId,
    false,
  );
  res.status(200).json({ success: true, data: job });
}

export async function uploadTransferChunkHandler(
  req: UploadTransferRequest,
  res: Response,
): Promise<void> {
  if (!req.uploadTransfer) {
    throw new AppError('Upload token required.', 401, 'UPLOAD_TOKEN_REQUIRED');
  }
  const chunkIndex = Number.parseInt(String(req.params.index ?? '-1'), 10);
  const buffer = Buffer.isBuffer(req.body)
    ? req.body
    : req.file?.buffer
      ? req.file.buffer
      : null;

  if (!buffer || buffer.byteLength === 0) {
    throw new AppError('Chunk binary payload is required.', 400, 'EMPTY_CHUNK');
  }

  const job = await recordUploadChunk({
    jobId: req.uploadTransfer.jobId,
    chunkIndex,
    buffer,
  });

  res.status(200).json({ success: true, data: job });
}

export async function updateTransferStateHandler(
  req: UploadTransferRequest,
  res: Response,
): Promise<void> {
  if (!req.uploadTransfer) {
    throw new AppError('Upload token required.', 401, 'UPLOAD_TOKEN_REQUIRED');
  }
  const payload = updateTransferStateSchema.parse(req.body);
  const job = await updateUploadJobClientState({
    jobId: req.uploadTransfer.jobId,
    ...payload,
  });
  res.status(200).json({ success: true, data: job });
}

export async function completeTransferUploadHandler(
  req: UploadTransferRequest,
  res: Response,
): Promise<void> {
  if (!req.uploadTransfer) {
    throw new AppError('Upload token required.', 401, 'UPLOAD_TOKEN_REQUIRED');
  }
  const job = await finalizeUploadJob(req.uploadTransfer.jobId);
  res.status(202).json({ success: true, data: job });
}
