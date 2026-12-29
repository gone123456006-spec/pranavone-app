import { Types } from 'mongoose';
import { isMongoConnected } from '../middleware/admin.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  Chapter,
  Course,
  Lesson,
  Subject,
  UploadJob,
  type IUploadJob,
  type IUploadJobPdf,
  type UploadJobStatus,
} from '../models';
import { emitCatalogUpdated } from '../sockets';
import { publicCatalogCache } from '../utils/cache';
import { signUploadTransferToken } from '../utils/jwt';
import { logger } from '../utils/logger';
import { devAuthStore, type DevUploadJobEntry } from './dev-store.service';
import {
  cleanupStagingPrefix,
  composeStagingChunksToVideo,
  listStagingChunkIndices,
  saveStagingChunkBuffer,
} from './storage.service';

export const DEFAULT_UPLOAD_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB chunks (Render proxy friendly)
const ACTIVE_PROCESSING_IDS = new Set<string>();

export interface InitUploadJobInput {
  ownerId: string;
  ownerRole: 'admin' | 'teacher';
  ownerName: string;
  isTeacherScoped: boolean;
  clientUploadKey: string;
  courseId: string;
  sectionId?: string;
  chapterId?: string;
  editingLessonId?: string;
  lessonOrder?: number;
  title: string;
  description: string;
  teacherName: string;
  durationText: string;
  isPublished: boolean;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: IUploadJobPdf[];
  fileName: string;
  mimeType: string;
  totalBytes: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  chunkSize?: number;
}

export interface SerializedUploadJob {
  id: string;
  ownerId: string;
  ownerRole: 'admin' | 'teacher';
  ownerName: string;
  clientUploadKey: string;
  courseId: string;
  courseTitle: string;
  sectionId?: string;
  chapterId?: string;
  editingLessonId?: string;
  lessonId?: string;
  lessonOrder?: number;
  title: string;
  description: string;
  teacherName: string;
  durationText: string;
  isPublished: boolean;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: IUploadJobPdf[];
  fileName: string;
  mimeType: string;
  totalBytes: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
  progress: number;
  finalVideoKey?: string;
  finalVideoUrl?: string;
  status: UploadJobStatus;
  statusMessage: string;
  errorMessage?: string;
  retryCount: number;
  lastActivityAt: string;
  completedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
  uploadToken?: string;
}

function calcUploadedBytes(
  uploadedChunks: number[],
  totalBytes: number,
  chunkSize: number,
  totalChunks: number,
): { uploadedBytes: number; progress: number } {
  let bytes = 0;
  for (const idx of uploadedChunks) {
    if (idx < 0 || idx >= totalChunks) continue;
    const start = idx * chunkSize;
    const end = Math.min(totalBytes, start + chunkSize);
    bytes += Math.max(0, end - start);
  }
  const clamped = Math.min(totalBytes, bytes);
  const progress =
    totalBytes > 0 ? Math.min(100, Math.round((clamped / totalBytes) * 100)) : 0;
  return { uploadedBytes: clamped, progress };
}

function serializeMongoJob(
  doc: IUploadJob | (Record<string, unknown> & { _id: unknown }),
  includeTransferToken = false,
): SerializedUploadJob {
  const raw = doc as Record<string, unknown>;
  const id = String(raw._id);
  const ownerId = String(raw.ownerId);
  return {
    id,
    ownerId,
    ownerRole: (raw.ownerRole as 'admin' | 'teacher') ?? 'admin',
    ownerName: String(raw.ownerName ?? 'Instructor'),
    clientUploadKey: String(raw.clientUploadKey ?? ''),
    courseId: String(raw.courseId),
    courseTitle: String(raw.courseTitle ?? 'Course'),
    sectionId: raw.sectionId ? String(raw.sectionId) : undefined,
    chapterId: raw.chapterId ? String(raw.chapterId) : undefined,
    editingLessonId: raw.editingLessonId ? String(raw.editingLessonId) : undefined,
    lessonId: raw.lessonId ? String(raw.lessonId) : undefined,
    lessonOrder: typeof raw.lessonOrder === 'number' ? raw.lessonOrder : undefined,
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    teacherName: String(raw.teacherName ?? 'Faculty'),
    durationText: String(raw.durationText ?? '0:00'),
    isPublished: Boolean(raw.isPublished ?? true),
    thumbnailKey: raw.thumbnailKey ? String(raw.thumbnailKey) : undefined,
    thumbnailUrl: raw.thumbnailUrl ? String(raw.thumbnailUrl) : undefined,
    pdfResources: Array.isArray(raw.pdfResources)
      ? (raw.pdfResources as IUploadJobPdf[])
      : [],
    fileName: String(raw.fileName ?? ''),
    mimeType: String(raw.mimeType ?? 'video/mp4'),
    totalBytes: Number(raw.totalBytes ?? 0),
    originalFileSizeBytes:
      typeof raw.originalFileSizeBytes === 'number'
        ? raw.originalFileSizeBytes
        : undefined,
    compressionSavedBytes:
      typeof raw.compressionSavedBytes === 'number'
        ? raw.compressionSavedBytes
        : undefined,
    compressionPercent:
      typeof raw.compressionPercent === 'number'
        ? raw.compressionPercent
        : undefined,
    videoWidth: typeof raw.videoWidth === 'number' ? raw.videoWidth : undefined,
    videoHeight: typeof raw.videoHeight === 'number' ? raw.videoHeight : undefined,
    videoBitrateKbps:
      typeof raw.videoBitrateKbps === 'number' ? raw.videoBitrateKbps : undefined,
    videoCodec: raw.videoCodec ? String(raw.videoCodec) : undefined,
    videoFormat: raw.videoFormat ? String(raw.videoFormat) : undefined,
    chunkSize: Number(raw.chunkSize ?? DEFAULT_UPLOAD_CHUNK_SIZE),
    totalChunks: Number(raw.totalChunks ?? 1),
    uploadedChunks: Array.isArray(raw.uploadedChunks)
      ? [...(raw.uploadedChunks as number[])].sort((a, b) => a - b)
      : [],
    uploadedBytes: Number(raw.uploadedBytes ?? 0),
    progress: Number(raw.progress ?? 0),
    finalVideoKey: raw.finalVideoKey ? String(raw.finalVideoKey) : undefined,
    finalVideoUrl: raw.finalVideoUrl ? String(raw.finalVideoUrl) : undefined,
    status: (raw.status as UploadJobStatus) ?? 'pending',
    statusMessage: String(raw.statusMessage ?? ''),
    errorMessage: raw.errorMessage ? String(raw.errorMessage) : undefined,
    retryCount: Number(raw.retryCount ?? 0),
    lastActivityAt: new Date(
      (raw.lastActivityAt as Date | string) ?? Date.now(),
    ).toISOString(),
    completedAt: raw.completedAt
      ? new Date(raw.completedAt as Date | string).toISOString()
      : undefined,
    cancelledAt: raw.cancelledAt
      ? new Date(raw.cancelledAt as Date | string).toISOString()
      : undefined,
    createdAt: new Date(
      (raw.createdAt as Date | string) ?? Date.now(),
    ).toISOString(),
    updatedAt: new Date(
      (raw.updatedAt as Date | string) ?? Date.now(),
    ).toISOString(),
    ...(includeTransferToken
      ? { uploadToken: signUploadTransferToken(id, ownerId) }
      : {}),
  };
}

function serializeDevJob(
  entry: DevUploadJobEntry,
  includeTransferToken = false,
): SerializedUploadJob {
  return {
    id: entry._id,
    ownerId: entry.ownerId,
    ownerRole: entry.ownerRole,
    ownerName: entry.ownerName,
    clientUploadKey: entry.clientUploadKey,
    courseId: entry.courseId,
    courseTitle: entry.courseTitle,
    sectionId: entry.sectionId,
    chapterId: entry.chapterId,
    editingLessonId: entry.editingLessonId,
    lessonId: entry.lessonId,
    lessonOrder: entry.lessonOrder,
    title: entry.title,
    description: entry.description,
    teacherName: entry.teacherName,
    durationText: entry.durationText,
    isPublished: entry.isPublished,
    thumbnailKey: entry.thumbnailKey,
    thumbnailUrl: entry.thumbnailUrl,
    pdfResources: entry.pdfResources,
    fileName: entry.fileName,
    mimeType: entry.mimeType,
    totalBytes: entry.totalBytes,
    originalFileSizeBytes: entry.originalFileSizeBytes,
    compressionSavedBytes: entry.compressionSavedBytes,
    compressionPercent: entry.compressionPercent,
    videoWidth: entry.videoWidth,
    videoHeight: entry.videoHeight,
    videoBitrateKbps: entry.videoBitrateKbps,
    videoCodec: entry.videoCodec,
    videoFormat: entry.videoFormat,
    chunkSize: entry.chunkSize,
    totalChunks: entry.totalChunks,
    uploadedChunks: [...entry.uploadedChunks].sort((a, b) => a - b),
    uploadedBytes: entry.uploadedBytes,
    progress: entry.progress,
    finalVideoKey: entry.finalVideoKey,
    finalVideoUrl: entry.finalVideoUrl,
    status: entry.status,
    statusMessage: entry.statusMessage,
    errorMessage: entry.errorMessage,
    retryCount: entry.retryCount,
    lastActivityAt: entry.lastActivityAt.toISOString(),
    completedAt: entry.completedAt?.toISOString(),
    cancelledAt: entry.cancelledAt?.toISOString(),
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    ...(includeTransferToken
      ? { uploadToken: signUploadTransferToken(entry._id, entry.ownerId) }
      : {}),
  };
}

async function resolveTargetCourse(input: InitUploadJobInput): Promise<{
  courseTitle: string;
}> {
  if (isMongoConnected()) {
    const course = await Course.findById(input.courseId)
      .select('title createdBy teacherIds')
      .lean();
    if (!course) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    if (input.isTeacherScoped) {
      const isOwner =
        String(course.createdBy) === input.ownerId ||
        (course.teacherIds ?? []).some((t) => String(t) === input.ownerId);
      if (!isOwner) {
        throw new AppError(
          'You can only upload videos to your own courses.',
          403,
          'TEACHER_FORBIDDEN',
        );
      }
    }
    return { courseTitle: course.title };
  }

  const devCourse = devAuthStore.courses.get(input.courseId);
  if (!devCourse) {
    throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
  }
  if (input.isTeacherScoped && devCourse.createdBy !== input.ownerId) {
    throw new AppError(
      'You can only upload videos to your own courses.',
      403,
      'TEACHER_FORBIDDEN',
    );
  }
  return { courseTitle: devCourse.title };
}

/**
 * Reconciles recorded DB chunks with actual chunk objects in cloud/local staging
 * so recovery after server restarts or crashes is always accurate.
 */
async function reconcileStagingChunks(
  stagingPrefix: string,
  recordedChunks: number[],
): Promise<number[]> {
  try {
    const storageIndices = await listStagingChunkIndices(stagingPrefix);
    const merged = new Set<number>(recordedChunks);
    for (const idx of storageIndices) {
      merged.add(idx);
    }
    return Array.from(merged).sort((a, b) => a - b);
  } catch {
    return [...recordedChunks].sort((a, b) => a - b);
  }
}

export async function initOrResumeUploadJob(
  input: InitUploadJobInput,
): Promise<{ job: SerializedUploadJob; deduplicated: boolean }> {
  const { courseTitle } = await resolveTargetCourse(input);
  const chunkSize = Math.max(
    256 * 1024,
    Math.min(8 * 1024 * 1024, input.chunkSize ?? DEFAULT_UPLOAD_CHUNK_SIZE),
  );
  const totalChunks = Math.max(1, Math.ceil(input.totalBytes / chunkSize));
  const now = new Date();

  if (isMongoConnected()) {
    const existing = await UploadJob.findOne({
      ownerId: input.ownerId,
      clientUploadKey: input.clientUploadKey,
      status: {
        $in: ['pending', 'uploading', 'paused', 'retrying', 'processing', 'failed'],
      },
    });

    if (existing) {
      const verified = await reconcileStagingChunks(
        existing.stagingPrefix,
        existing.uploadedChunks,
      );
      const stats = calcUploadedBytes(
        verified,
        existing.totalBytes,
        existing.chunkSize,
        existing.totalChunks,
      );
      existing.uploadedChunks = verified;
      existing.uploadedBytes = stats.uploadedBytes;
      existing.progress = stats.progress;
      existing.lastActivityAt = now;
      if (existing.status === 'paused' || existing.status === 'failed') {
        existing.status = 'uploading';
        existing.statusMessage = 'Resuming upload from saved checkpoint';
        existing.errorMessage = undefined;
      }
      await existing.save();
      return {
        job: serializeMongoJob(existing, true),
        deduplicated: true,
      };
    }

    const jobId = new Types.ObjectId();
    const created = await UploadJob.create({
      _id: jobId,
      ownerId: input.ownerId,
      ownerRole: input.ownerRole,
      ownerName: input.ownerName,
      clientUploadKey: input.clientUploadKey,
      courseId: input.courseId,
      courseTitle,
      sectionId: input.sectionId || undefined,
      chapterId: input.chapterId || undefined,
      editingLessonId: input.editingLessonId || undefined,
      lessonOrder: input.lessonOrder,
      title: input.title.trim(),
      description: input.description.trim(),
      teacherName: input.teacherName.trim() || 'Pranavone Faculty',
      durationText: input.durationText.trim() || '0:00',
      isPublished: input.isPublished,
      thumbnailKey: input.thumbnailKey,
      thumbnailUrl: input.thumbnailUrl,
      pdfResources: input.pdfResources,
      fileName: input.fileName,
      mimeType: input.mimeType || 'video/mp4',
      totalBytes: input.totalBytes,
      originalFileSizeBytes: input.originalFileSizeBytes,
      compressionSavedBytes: input.compressionSavedBytes,
      compressionPercent: input.compressionPercent,
      videoWidth: input.videoWidth,
      videoHeight: input.videoHeight,
      videoBitrateKbps: input.videoBitrateKbps,
      videoCodec: input.videoCodec,
      videoFormat: input.videoFormat,
      chunkSize,
      totalChunks,
      uploadedChunks: [],
      uploadedBytes: 0,
      progress: 0,
      stagingPrefix: `uploads-staging/${String(jobId)}`,
      status: 'uploading',
      statusMessage: 'Uploading chunks...',
      lastActivityAt: now,
    });

    return {
      job: serializeMongoJob(created, true),
      deduplicated: false,
    };
  }

  // Dev memory store mode
  for (const existing of devAuthStore.uploadJobs.values()) {
    if (
      existing.ownerId === input.ownerId &&
      existing.clientUploadKey === input.clientUploadKey &&
      ['pending', 'uploading', 'paused', 'retrying', 'processing', 'failed'].includes(
        existing.status,
      )
    ) {
      const verified = await reconcileStagingChunks(
        existing.stagingPrefix,
        existing.uploadedChunks,
      );
      const stats = calcUploadedBytes(
        verified,
        existing.totalBytes,
        existing.chunkSize,
        existing.totalChunks,
      );
      existing.uploadedChunks = verified;
      existing.uploadedBytes = stats.uploadedBytes;
      existing.progress = stats.progress;
      existing.lastActivityAt = now;
      if (existing.status === 'paused' || existing.status === 'failed') {
        existing.status = 'uploading';
        existing.statusMessage = 'Resuming upload from saved checkpoint';
        existing.errorMessage = undefined;
      }
      return { job: serializeDevJob(existing, true), deduplicated: true };
    }
  }

  const id = devAuthStore.newId();
  const created: DevUploadJobEntry = {
    _id: id,
    ownerId: input.ownerId,
    ownerRole: input.ownerRole,
    ownerName: input.ownerName,
    clientUploadKey: input.clientUploadKey,
    courseId: input.courseId,
    courseTitle,
    sectionId: input.sectionId,
    chapterId: input.chapterId,
    editingLessonId: input.editingLessonId,
    lessonOrder: input.lessonOrder,
    title: input.title.trim(),
    description: input.description.trim(),
    teacherName: input.teacherName.trim() || 'Pranavone Faculty',
    durationText: input.durationText.trim() || '0:00',
    isPublished: input.isPublished,
    thumbnailKey: input.thumbnailKey,
    thumbnailUrl: input.thumbnailUrl,
    pdfResources: input.pdfResources,
    fileName: input.fileName,
    mimeType: input.mimeType || 'video/mp4',
    totalBytes: input.totalBytes,
    originalFileSizeBytes: input.originalFileSizeBytes,
    compressionSavedBytes: input.compressionSavedBytes,
    compressionPercent: input.compressionPercent,
    videoWidth: input.videoWidth,
    videoHeight: input.videoHeight,
    videoBitrateKbps: input.videoBitrateKbps,
    videoCodec: input.videoCodec,
    videoFormat: input.videoFormat,
    chunkSize,
    totalChunks,
    uploadedChunks: [],
    uploadedBytes: 0,
    progress: 0,
    stagingPrefix: `uploads-staging/${id}`,
    status: 'uploading',
    statusMessage: 'Uploading chunks...',
    retryCount: 0,
    lastActivityAt: now,
    createdAt: now,
    updatedAt: now,
  };
  devAuthStore.uploadJobs.set(id, created);
  return { job: serializeDevJob(created, true), deduplicated: false };
}

export async function listUploadJobsForOwner(params: {
  requesterId: string;
  requesterRole: string;
  isTeacherScoped: boolean;
  includeTransferTokens?: boolean;
}): Promise<SerializedUploadJob[]> {
  if (isMongoConnected()) {
    const query: Record<string, unknown> = {};
    if (params.isTeacherScoped) {
      query.ownerId = params.requesterId;
    } else if (params.requesterRole !== 'super_admin') {
      query.ownerId = params.requesterId;
    }
    const jobs = await UploadJob.find(query)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return jobs.map((j) =>
      serializeMongoJob(
        j as unknown as Record<string, unknown> & { _id: unknown },
        Boolean(params.includeTransferTokens),
      ),
    );
  }

  return Array.from(devAuthStore.uploadJobs.values())
    .filter((j) => {
      if (params.isTeacherScoped || params.requesterRole !== 'super_admin') {
        return j.ownerId === params.requesterId;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 50)
    .map((j) => serializeDevJob(j, Boolean(params.includeTransferTokens)));
}

export async function getVerifiedUploadJobStatus(
  jobId: string,
  requesterId?: string,
  allowAllOwners = false,
): Promise<SerializedUploadJob> {
  if (isMongoConnected()) {
    const job = await UploadJob.findById(jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (!allowAllOwners && requesterId && String(job.ownerId) !== requesterId) {
      throw new AppError('Not authorized for this upload.', 403, 'FORBIDDEN');
    }

    if (
      ['pending', 'uploading', 'paused', 'retrying', 'failed'].includes(job.status)
    ) {
      const verified = await reconcileStagingChunks(
        job.stagingPrefix,
        job.uploadedChunks,
      );
      if (verified.length !== job.uploadedChunks.length) {
        const stats = calcUploadedBytes(
          verified,
          job.totalBytes,
          job.chunkSize,
          job.totalChunks,
        );
        job.uploadedChunks = verified;
        job.uploadedBytes = stats.uploadedBytes;
        job.progress = stats.progress;
        await job.save();
      }
    }

    return serializeMongoJob(job, false);
  }

  const devJob = devAuthStore.uploadJobs.get(jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (!allowAllOwners && requesterId && devJob.ownerId !== requesterId) {
    throw new AppError('Not authorized for this upload.', 403, 'FORBIDDEN');
  }
  if (
    ['pending', 'uploading', 'paused', 'retrying', 'failed'].includes(devJob.status)
  ) {
    const verified = await reconcileStagingChunks(
      devJob.stagingPrefix,
      devJob.uploadedChunks,
    );
    const stats = calcUploadedBytes(
      verified,
      devJob.totalBytes,
      devJob.chunkSize,
      devJob.totalChunks,
    );
    devJob.uploadedChunks = verified;
    devJob.uploadedBytes = stats.uploadedBytes;
    devJob.progress = stats.progress;
  }
  return serializeDevJob(devJob, false);
}

export async function recordUploadChunk(params: {
  jobId: string;
  chunkIndex: number;
  buffer: Buffer;
}): Promise<SerializedUploadJob> {
  const { jobId, chunkIndex, buffer } = params;
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    throw new AppError('Invalid chunk index.', 400, 'INVALID_CHUNK_INDEX');
  }

  if (isMongoConnected()) {
    const job = await UploadJob.findById(jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (job.status === 'cancelled') {
      throw new AppError('Upload was cancelled by user.', 409, 'UPLOAD_CANCELLED');
    }
    if (job.status === 'completed' || job.status === 'processing') {
      return serializeMongoJob(job, false);
    }
    if (chunkIndex >= job.totalChunks) {
      throw new AppError('Chunk index out of range.', 400, 'INVALID_CHUNK_INDEX');
    }

    const expectedStart = chunkIndex * job.chunkSize;
    const expectedSize = Math.min(job.chunkSize, job.totalBytes - expectedStart);
    if (buffer.byteLength !== expectedSize) {
      throw new AppError(
        `Invalid chunk size. Expected ${expectedSize} bytes, got ${buffer.byteLength}.`,
        400,
        'INVALID_CHUNK_SIZE',
      );
    }

    // Idempotent dedup: skip re-writing if chunk already stored
    if (!job.uploadedChunks.includes(chunkIndex)) {
      await saveStagingChunkBuffer({
        stagingPrefix: job.stagingPrefix,
        chunkIndex,
        buffer,
      });
    }

    const updatedSet = new Set(job.uploadedChunks);
    updatedSet.add(chunkIndex);
    const nextChunks = Array.from(updatedSet).sort((a, b) => a - b);
    const stats = calcUploadedBytes(
      nextChunks,
      job.totalBytes,
      job.chunkSize,
      job.totalChunks,
    );

    const updated = await UploadJob.findOneAndUpdate(
      { _id: jobId, status: { $ne: 'cancelled' } },
      {
        $addToSet: { uploadedChunks: chunkIndex },
        $set: {
          uploadedBytes: stats.uploadedBytes,
          progress: stats.progress,
          status: 'uploading',
          statusMessage: `Uploading (${stats.progress}%) · chunk ${nextChunks.length}/${job.totalChunks}`,
          errorMessage: '',
          lastActivityAt: new Date(),
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new AppError('Upload was cancelled by user.', 409, 'UPLOAD_CANCELLED');
    }
    return serializeMongoJob(updated, false);
  }

  const devJob = devAuthStore.uploadJobs.get(jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (devJob.status === 'cancelled') {
    throw new AppError('Upload was cancelled by user.', 409, 'UPLOAD_CANCELLED');
  }
  if (devJob.status === 'completed' || devJob.status === 'processing') {
    return serializeDevJob(devJob, false);
  }
  if (chunkIndex >= devJob.totalChunks) {
    throw new AppError('Chunk index out of range.', 400, 'INVALID_CHUNK_INDEX');
  }
  const expectedStart = chunkIndex * devJob.chunkSize;
  const expectedSize = Math.min(devJob.chunkSize, devJob.totalBytes - expectedStart);
  if (buffer.byteLength !== expectedSize) {
    throw new AppError(
      `Invalid chunk size. Expected ${expectedSize} bytes, got ${buffer.byteLength}.`,
      400,
      'INVALID_CHUNK_SIZE',
    );
  }

  if (!devJob.uploadedChunks.includes(chunkIndex)) {
    await saveStagingChunkBuffer({
      stagingPrefix: devJob.stagingPrefix,
      chunkIndex,
      buffer,
    });
    devJob.uploadedChunks.push(chunkIndex);
    devJob.uploadedChunks.sort((a, b) => a - b);
  }
  const stats = calcUploadedBytes(
    devJob.uploadedChunks,
    devJob.totalBytes,
    devJob.chunkSize,
    devJob.totalChunks,
  );
  devJob.uploadedBytes = stats.uploadedBytes;
  devJob.progress = stats.progress;
  devJob.status = 'uploading';
  devJob.statusMessage = `Uploading (${stats.progress}%) · chunk ${devJob.uploadedChunks.length}/${devJob.totalChunks}`;
  devJob.errorMessage = undefined;
  devJob.lastActivityAt = new Date();
  devJob.updatedAt = new Date();

  return serializeDevJob(devJob, false);
}

export async function updateUploadJobClientState(params: {
  jobId: string;
  status: 'paused' | 'retrying' | 'uploading' | 'failed';
  statusMessage?: string;
  errorMessage?: string;
  retryCount?: number;
}): Promise<SerializedUploadJob> {
  const now = new Date();
  if (isMongoConnected()) {
    const job = await UploadJob.findById(params.jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (
      job.status === 'completed' ||
      job.status === 'cancelled' ||
      job.status === 'processing'
    ) {
      return serializeMongoJob(job, false);
    }
    job.status = params.status;
    if (params.statusMessage !== undefined) job.statusMessage = params.statusMessage;
    if (params.errorMessage !== undefined) job.errorMessage = params.errorMessage;
    if (typeof params.retryCount === 'number') job.retryCount = params.retryCount;
    job.lastActivityAt = now;
    await job.save();
    return serializeMongoJob(job, false);
  }

  const devJob = devAuthStore.uploadJobs.get(params.jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (
    devJob.status === 'completed' ||
    devJob.status === 'cancelled' ||
    devJob.status === 'processing'
  ) {
    return serializeDevJob(devJob, false);
  }
  devJob.status = params.status;
  if (params.statusMessage !== undefined) devJob.statusMessage = params.statusMessage;
  if (params.errorMessage !== undefined) devJob.errorMessage = params.errorMessage;
  if (typeof params.retryCount === 'number') devJob.retryCount = params.retryCount;
  devJob.lastActivityAt = now;
  devJob.updatedAt = now;
  return serializeDevJob(devJob, false);
}

async function attachVideoToCourseLessonMongo(job: IUploadJob, videoKey: string) {
  let sectionId = job.sectionId ? String(job.sectionId) : '';
  let chapterId = job.chapterId ? String(job.chapterId) : '';
  let lessonOrder = job.lessonOrder;

  if (!sectionId) {
    const existingSection = await Subject.findOne({ courseId: job.courseId })
      .sort({ order: 1 })
      .lean();
    if (existingSection) {
      sectionId = String(existingSection._id);
    } else {
      const sec = await Subject.create({
        courseId: job.courseId,
        title: 'Section 1: Video Lectures',
        order: 0,
      });
      sectionId = String(sec._id);
    }
  }

  if (!chapterId) {
    const existingChapter = await Chapter.findOne({
      courseId: job.courseId,
      subjectId: sectionId,
    })
      .sort({ order: 1 })
      .lean();
    if (existingChapter) {
      chapterId = String(existingChapter._id);
    } else {
      const ch = await Chapter.create({
        courseId: job.courseId,
        subjectId: sectionId,
        title: 'Chapter 1: All Lessons',
        order: 0,
      });
      chapterId = String(ch._id);
    }
  }

  if (lessonOrder === undefined) {
    lessonOrder = await Lesson.countDocuments({ chapterId });
  }

  if (job.editingLessonId) {
    const updated = await Lesson.findByIdAndUpdate(
      job.editingLessonId,
      {
        $set: {
          title: job.title,
          description: job.description,
          teacherName: job.teacherName,
          durationText: job.durationText,
          fileSizeBytes: job.totalBytes,
          ...(job.originalFileSizeBytes !== undefined
            ? { originalFileSizeBytes: job.originalFileSizeBytes }
            : {}),
          ...(job.compressionSavedBytes !== undefined
            ? { compressionSavedBytes: job.compressionSavedBytes }
            : {}),
          ...(job.compressionPercent !== undefined
            ? { compressionPercent: job.compressionPercent }
            : {}),
          ...(job.videoWidth !== undefined ? { videoWidth: job.videoWidth } : {}),
          ...(job.videoHeight !== undefined ? { videoHeight: job.videoHeight } : {}),
          ...(job.videoBitrateKbps !== undefined
            ? { videoBitrateKbps: job.videoBitrateKbps }
            : {}),
          ...(job.videoCodec ? { videoCodec: job.videoCodec } : {}),
          ...(job.videoFormat ? { videoFormat: job.videoFormat } : {}),
          videoKey,
          videoUrl: '',
          ...(job.thumbnailKey ? { thumbnailKey: job.thumbnailKey } : {}),
          ...(job.thumbnailUrl ? { thumbnailUrl: job.thumbnailUrl } : {}),
          ...(job.pdfResources.length > 0
            ? { pdfResources: job.pdfResources }
            : {}),
          isPublished: job.isPublished,
        },
      },
      { new: true },
    );
    if (updated) {
      return {
        lessonId: String(updated._id),
        sectionId,
        chapterId,
      };
    }
  }

  const created = await Lesson.create({
    courseId: job.courseId,
    subjectId: sectionId,
    chapterId,
    title: job.title,
    description: job.description,
    teacherName: job.teacherName,
    durationText: job.durationText,
    fileSizeBytes: job.totalBytes,
    originalFileSizeBytes: job.originalFileSizeBytes,
    compressionSavedBytes: job.compressionSavedBytes,
    compressionPercent: job.compressionPercent,
    videoWidth: job.videoWidth,
    videoHeight: job.videoHeight,
    videoBitrateKbps: job.videoBitrateKbps,
    videoCodec: job.videoCodec,
    videoFormat: job.videoFormat,
    videoKey,
    videoUrl: '',
    thumbnailKey: job.thumbnailKey,
    thumbnailUrl: job.thumbnailUrl,
    pdfResources: job.pdfResources,
    order: lessonOrder,
    isPublished: job.isPublished,
    type: 'video',
  });

  return {
    lessonId: String(created._id),
    sectionId,
    chapterId,
  };
}

async function attachVideoToCourseLessonDev(
  job: DevUploadJobEntry,
  videoKey: string,
) {
  let sectionId = job.sectionId ?? '';
  let chapterId = job.chapterId ?? '';
  let lessonOrder = job.lessonOrder;

  if (!sectionId) {
    const existing = Array.from(devAuthStore.sections.values())
      .filter((s) => s.courseId === job.courseId)
      .sort((a, b) => a.order - b.order)[0];
    if (existing) {
      sectionId = existing._id;
    } else {
      sectionId = devAuthStore.newId();
      devAuthStore.sections.set(sectionId, {
        _id: sectionId,
        courseId: job.courseId,
        title: 'Section 1: Video Lectures',
        order: 0,
        createdAt: new Date(),
      });
    }
  }

  if (!chapterId) {
    const existing = Array.from(devAuthStore.chapters.values())
      .filter((c) => c.courseId === job.courseId && c.subjectId === sectionId)
      .sort((a, b) => a.order - b.order)[0];
    if (existing) {
      chapterId = existing._id;
    } else {
      chapterId = devAuthStore.newId();
      devAuthStore.chapters.set(chapterId, {
        _id: chapterId,
        courseId: job.courseId,
        subjectId: sectionId,
        title: 'Chapter 1: All Lessons',
        order: 0,
        createdAt: new Date(),
      });
    }
  }

  if (lessonOrder === undefined) {
    lessonOrder = Array.from(devAuthStore.lessons.values()).filter(
      (l) => l.chapterId === chapterId,
    ).length;
  }

  if (job.editingLessonId) {
    const existingLesson = devAuthStore.lessons.get(job.editingLessonId);
    if (existingLesson) {
      existingLesson.title = job.title;
      existingLesson.description = job.description;
      existingLesson.teacherName = job.teacherName;
      existingLesson.durationText = job.durationText;
      existingLesson.fileSizeBytes = job.totalBytes;
      if (job.originalFileSizeBytes !== undefined) {
        existingLesson.originalFileSizeBytes = job.originalFileSizeBytes;
      }
      if (job.compressionSavedBytes !== undefined) {
        existingLesson.compressionSavedBytes = job.compressionSavedBytes;
      }
      if (job.compressionPercent !== undefined) {
        existingLesson.compressionPercent = job.compressionPercent;
      }
      if (job.videoWidth !== undefined) existingLesson.videoWidth = job.videoWidth;
      if (job.videoHeight !== undefined) existingLesson.videoHeight = job.videoHeight;
      if (job.videoBitrateKbps !== undefined) {
        existingLesson.videoBitrateKbps = job.videoBitrateKbps;
      }
      if (job.videoCodec) existingLesson.videoCodec = job.videoCodec;
      if (job.videoFormat) existingLesson.videoFormat = job.videoFormat;
      existingLesson.videoKey = videoKey;
      existingLesson.videoUrl = '';
      if (job.thumbnailKey) existingLesson.thumbnailKey = job.thumbnailKey;
      if (job.thumbnailUrl) existingLesson.thumbnailUrl = job.thumbnailUrl;
      if (job.pdfResources.length > 0) {
        existingLesson.pdfResources = job.pdfResources;
      }
      existingLesson.isPublished = job.isPublished;
      existingLesson.updatedAt = new Date();
      return { lessonId: existingLesson._id, sectionId, chapterId };
    }
  }

  const lessonId = devAuthStore.newId();
  const now = new Date();
  devAuthStore.lessons.set(lessonId, {
    _id: lessonId,
    courseId: job.courseId,
    subjectId: sectionId,
    chapterId,
    title: job.title,
    description: job.description,
    teacherName: job.teacherName,
    durationText: job.durationText,
    fileSizeBytes: job.totalBytes,
    originalFileSizeBytes: job.originalFileSizeBytes,
    compressionSavedBytes: job.compressionSavedBytes,
    compressionPercent: job.compressionPercent,
    videoWidth: job.videoWidth,
    videoHeight: job.videoHeight,
    videoBitrateKbps: job.videoBitrateKbps,
    videoCodec: job.videoCodec,
    videoFormat: job.videoFormat,
    videoKey,
    videoUrl: '',
    thumbnailKey: job.thumbnailKey,
    thumbnailUrl: job.thumbnailUrl,
    pdfResources: job.pdfResources,
    order: lessonOrder,
    isPublished: job.isPublished,
    isLiveRecording: false,
    createdAt: now,
    updatedAt: now,
  });

  return { lessonId, sectionId, chapterId };
}

/**
 * Runs server-side video composition & course lesson publishing independently
 * of the client HTTP connection or login session.
 */
async function processUploadJobInBackground(jobId: string): Promise<void> {
  if (ACTIVE_PROCESSING_IDS.has(jobId)) return;
  ACTIVE_PROCESSING_IDS.add(jobId);

  try {
    if (isMongoConnected()) {
      const job = await UploadJob.findById(jobId);
      if (!job || job.status === 'completed' || job.status === 'cancelled') {
        return;
      }

      const composed = await composeStagingChunksToVideo({
        stagingPrefix: job.stagingPrefix,
        totalChunks: job.totalChunks,
        fileName: job.fileName,
        contentType: job.mimeType,
      });

      const lessonMeta = await attachVideoToCourseLessonMongo(job, composed.fileKey);

      job.finalVideoKey = composed.fileKey;
      job.lessonId = new Types.ObjectId(lessonMeta.lessonId);
      job.sectionId = new Types.ObjectId(lessonMeta.sectionId);
      job.chapterId = new Types.ObjectId(lessonMeta.chapterId);
      job.status = 'completed';
      job.progress = 100;
      job.uploadedBytes = job.totalBytes;
      job.statusMessage = 'Completed & published to course';
      job.errorMessage = '';
      job.completedAt = new Date();
      job.lastActivityAt = new Date();
      await job.save();

      // Safe cleanup: only delete temporary chunk objects AFTER completion succeeds
      await cleanupStagingPrefix(job.stagingPrefix);
      publicCatalogCache.clear();
      emitCatalogUpdated(`UPLOAD_JOB_COMPLETED ${jobId}`);
      return;
    }

    const devJob = devAuthStore.uploadJobs.get(jobId);
    if (!devJob || devJob.status === 'completed' || devJob.status === 'cancelled') {
      return;
    }

    const composed = await composeStagingChunksToVideo({
      stagingPrefix: devJob.stagingPrefix,
      totalChunks: devJob.totalChunks,
      fileName: devJob.fileName,
      contentType: devJob.mimeType,
    });

    const lessonMeta = await attachVideoToCourseLessonDev(devJob, composed.fileKey);
    devJob.finalVideoKey = composed.fileKey;
    devJob.lessonId = lessonMeta.lessonId;
    devJob.sectionId = lessonMeta.sectionId;
    devJob.chapterId = lessonMeta.chapterId;
    devJob.status = 'completed';
    devJob.progress = 100;
    devJob.uploadedBytes = devJob.totalBytes;
    devJob.statusMessage = 'Completed & published to course';
    devJob.errorMessage = undefined;
    devJob.completedAt = new Date();
    devJob.lastActivityAt = new Date();
    devJob.updatedAt = new Date();

    await cleanupStagingPrefix(devJob.stagingPrefix);
    publicCatalogCache.clear();
    emitCatalogUpdated(`UPLOAD_JOB_COMPLETED ${jobId}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Background video processing failed.';
    logger.error({ err, jobId }, 'Background upload processing failed');
    // IMPORTANT: Never delete chunks or source files when processing fails
    if (isMongoConnected()) {
      await UploadJob.findByIdAndUpdate(jobId, {
        $set: {
          status: 'failed',
          statusMessage: 'Processing failed — chunks preserved, ready to retry',
          errorMessage: msg,
          lastActivityAt: new Date(),
        },
      }).catch(() => {});
    } else {
      const devJob = devAuthStore.uploadJobs.get(jobId);
      if (devJob && devJob.status !== 'cancelled') {
        devJob.status = 'failed';
        devJob.statusMessage = 'Processing failed — chunks preserved, ready to retry';
        devJob.errorMessage = msg;
        devJob.lastActivityAt = new Date();
      }
    }
  } finally {
    ACTIVE_PROCESSING_IDS.delete(jobId);
  }
}

export async function finalizeUploadJob(jobId: string): Promise<SerializedUploadJob> {
  if (isMongoConnected()) {
    const job = await UploadJob.findById(jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (job.status === 'cancelled') {
      throw new AppError('Upload was cancelled by user.', 409, 'UPLOAD_CANCELLED');
    }
    if (job.status === 'completed') {
      return serializeMongoJob(job, false);
    }

    const verified = await reconcileStagingChunks(
      job.stagingPrefix,
      job.uploadedChunks,
    );
    const missing: number[] = [];
    for (let i = 0; i < job.totalChunks; i += 1) {
      if (!verified.includes(i)) missing.push(i);
    }
    if (missing.length > 0) {
      const stats = calcUploadedBytes(
        verified,
        job.totalBytes,
        job.chunkSize,
        job.totalChunks,
      );
      job.uploadedChunks = verified;
      job.uploadedBytes = stats.uploadedBytes;
      job.progress = stats.progress;
      job.status = 'paused';
      job.statusMessage = `Missing ${missing.length} chunk(s) — resume to complete`;
      await job.save();
      throw new AppError(
        `Missing ${missing.length} chunk(s) before finalization.`,
        409,
        'INCOMPLETE_CHUNKS',
      );
    }

    job.uploadedChunks = verified;
    job.uploadedBytes = job.totalBytes;
    job.progress = 100;
    job.status = 'processing';
    job.statusMessage = 'Finalizing video in cloud storage...';
    job.errorMessage = '';
    job.lastActivityAt = new Date();
    await job.save();

    void processUploadJobInBackground(jobId);
    return serializeMongoJob(job, false);
  }

  const devJob = devAuthStore.uploadJobs.get(jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (devJob.status === 'cancelled') {
    throw new AppError('Upload was cancelled by user.', 409, 'UPLOAD_CANCELLED');
  }
  if (devJob.status === 'completed') {
    return serializeDevJob(devJob, false);
  }

  const verified = await reconcileStagingChunks(
    devJob.stagingPrefix,
    devJob.uploadedChunks,
  );
  if (verified.length < devJob.totalChunks) {
    devJob.uploadedChunks = verified;
    const stats = calcUploadedBytes(
      verified,
      devJob.totalBytes,
      devJob.chunkSize,
      devJob.totalChunks,
    );
    devJob.uploadedBytes = stats.uploadedBytes;
    devJob.progress = stats.progress;
    devJob.status = 'paused';
    throw new AppError(
      'Missing chunks before finalization.',
      409,
      'INCOMPLETE_CHUNKS',
    );
  }

  devJob.uploadedChunks = verified;
  devJob.uploadedBytes = devJob.totalBytes;
  devJob.progress = 100;
  devJob.status = 'processing';
  devJob.statusMessage = 'Finalizing video in cloud storage...';
  devJob.errorMessage = undefined;
  devJob.lastActivityAt = new Date();
  devJob.updatedAt = new Date();

  void processUploadJobInBackground(jobId);
  return serializeDevJob(devJob, false);
}

/**
 * Only deletes staging chunks when the user EXPLICITLY confirms cancellation.
 * Never invoked on logout, browser close, network drops, or session expiry.
 */
export async function cancelUploadJobExplicitly(params: {
  jobId: string;
  requesterId: string;
  allowAllOwners: boolean;
}): Promise<SerializedUploadJob> {
  if (isMongoConnected()) {
    const job = await UploadJob.findById(params.jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (!params.allowAllOwners && String(job.ownerId) !== params.requesterId) {
      throw new AppError('Not authorized to cancel this upload.', 403, 'FORBIDDEN');
    }
    if (job.status === 'completed') {
      throw new AppError(
        'Upload is already completed. Delete the lesson instead if needed.',
        409,
        'ALREADY_COMPLETED',
      );
    }

    job.status = 'cancelled';
    job.statusMessage = 'Cancelled by user';
    job.cancelledAt = new Date();
    job.lastActivityAt = new Date();
    await job.save();
    await cleanupStagingPrefix(job.stagingPrefix);
    return serializeMongoJob(job, false);
  }

  const devJob = devAuthStore.uploadJobs.get(params.jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (!params.allowAllOwners && devJob.ownerId !== params.requesterId) {
    throw new AppError('Not authorized to cancel this upload.', 403, 'FORBIDDEN');
  }
  if (devJob.status === 'completed') {
    throw new AppError('Upload is already completed.', 409, 'ALREADY_COMPLETED');
  }
  devJob.status = 'cancelled';
  devJob.statusMessage = 'Cancelled by user';
  devJob.cancelledAt = new Date();
  devJob.lastActivityAt = new Date();
  await cleanupStagingPrefix(devJob.stagingPrefix);
  return serializeDevJob(devJob, false);
}

/**
 * Retries a failed or paused upload:
 * - If all chunks are already uploaded, immediately re-runs server-side composition.
 * - Otherwise marks as 'uploading' and returns a fresh uploadToken so the client resumes from the exact missing chunk.
 */
export async function retryUploadJob(params: {
  jobId: string;
  requesterId: string;
  allowAllOwners: boolean;
}): Promise<SerializedUploadJob> {
  if (isMongoConnected()) {
    const job = await UploadJob.findById(params.jobId);
    if (!job) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
    if (!params.allowAllOwners && String(job.ownerId) !== params.requesterId) {
      throw new AppError('Not authorized to retry this upload.', 403, 'FORBIDDEN');
    }
    if (job.status === 'cancelled' || job.status === 'completed') {
      return serializeMongoJob(job, false);
    }

    const verified = await reconcileStagingChunks(
      job.stagingPrefix,
      job.uploadedChunks,
    );
    const stats = calcUploadedBytes(
      verified,
      job.totalBytes,
      job.chunkSize,
      job.totalChunks,
    );
    job.uploadedChunks = verified;
    job.uploadedBytes = stats.uploadedBytes;
    job.progress = stats.progress;
    job.retryCount += 1;
    job.errorMessage = '';
    job.lastActivityAt = new Date();

    if (verified.length >= job.totalChunks) {
      job.status = 'processing';
      job.statusMessage = 'Retrying video processing in background...';
      await job.save();
      void processUploadJobInBackground(params.jobId);
      return serializeMongoJob(job, false);
    }

    job.status = 'retrying';
    job.statusMessage = `Ready to resume from ${stats.progress}% (${verified.length}/${job.totalChunks} chunks saved)`;
    await job.save();
    return serializeMongoJob(job, true);
  }

  const devJob = devAuthStore.uploadJobs.get(params.jobId);
  if (!devJob) throw new AppError('Upload job not found.', 404, 'UPLOAD_NOT_FOUND');
  if (!params.allowAllOwners && devJob.ownerId !== params.requesterId) {
    throw new AppError('Not authorized to retry this upload.', 403, 'FORBIDDEN');
  }
  if (devJob.status === 'cancelled' || devJob.status === 'completed') {
    return serializeDevJob(devJob, false);
  }

  const verified = await reconcileStagingChunks(
    devJob.stagingPrefix,
    devJob.uploadedChunks,
  );
  const stats = calcUploadedBytes(
    verified,
    devJob.totalBytes,
    devJob.chunkSize,
    devJob.totalChunks,
  );
  devJob.uploadedChunks = verified;
  devJob.uploadedBytes = stats.uploadedBytes;
  devJob.progress = stats.progress;
  devJob.retryCount += 1;
  devJob.errorMessage = undefined;
  devJob.lastActivityAt = new Date();

  if (verified.length >= devJob.totalChunks) {
    devJob.status = 'processing';
    devJob.statusMessage = 'Retrying video processing in background...';
    void processUploadJobInBackground(params.jobId);
    return serializeDevJob(devJob, false);
  }

  devJob.status = 'retrying';
  devJob.statusMessage = `Ready to resume from ${stats.progress}%`;
  return serializeDevJob(devJob, true);
}

/**
 * Called on server boot to recover any upload jobs that were mid-processing
 * when a previous server instance restarted or redeployed.
 */
export async function recoverInterruptedUploadJobs(): Promise<void> {
  try {
    if (!isMongoConnected()) return;
    const stuckProcessing = await UploadJob.find({
      status: 'processing',
    })
      .select('_id')
      .lean();
    for (const item of stuckProcessing) {
      logger.info({ jobId: String(item._id) }, 'Recovering interrupted upload job');
      void processUploadJobInBackground(String(item._id));
    }
  } catch (err) {
    logger.warn({ err }, 'Upload recovery scan skipped');
  }
}
