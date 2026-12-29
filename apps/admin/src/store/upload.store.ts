'use client';

import axios from 'axios';
import { create } from 'zustand';
import { ADMIN_API_BASE, adminApi, uploadMediaFile } from '@/lib/api';
import {
  compressVideoFile,
  formatFileSize,
  getVideoDurationText,
} from '@/lib/media-compress';
import {
  deletePersistedUpload,
  getPersistedUpload,
  listPersistedUploads,
  savePersistedUpload,
} from '@/lib/upload-idb';

export type UploadJobStatus =
  | 'pending'
  | 'uploading'
  | 'paused'
  | 'retrying'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface UploadJob {
  id: string;
  ownerId?: string;
  clientUploadKey?: string;
  fileName: string;
  mimeType?: string;
  title: string;
  courseId: string;
  courseTitle: string;
  thumbnailUrl?: string;
  status: UploadJobStatus;
  statusText: string;
  progress: number;
  uploadedBytes: number;
  totalBytes: number;
  originalBytes?: number;
  savedPercent?: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  speedBytesPerSec: number;
  etaSeconds: number | null;
  retryCount: number;
  hasLocalFile: boolean;
  uploadToken?: string;
  error?: string;
  createdAt: number;
}

export interface StartCourseVideoUploadInput {
  courseId: string;
  courseTitle: string;
  sectionId?: string;
  chapterId?: string;
  order?: number;
  editingLessonId?: string;
  title: string;
  teacherName: string;
  durationText?: string;
  description: string;
  videoFile?: File | null;
  videoUrl?: string;
  videoKey?: string;
  thumbnailFile?: File | null;
  thumbnailUrl?: string;
  thumbnailKey?: string;
  pdfFiles?: File[];
  existingPdfs?: Array<{
    title: string;
    fileKey: string;
    fileUrl: string;
    sizeBytes?: number;
  }>;
  isPublished?: boolean;
  startMinimized?: boolean;
  skipCompression?: boolean;
  originalBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  onComplete?: () => void;
}

interface ServerUploadJobDto {
  id: string;
  ownerId: string;
  clientUploadKey: string;
  courseId: string;
  courseTitle: string;
  title: string;
  fileName: string;
  mimeType: string;
  totalBytes: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
  progress: number;
  thumbnailUrl?: string;
  status: UploadJobStatus;
  statusMessage: string;
  errorMessage?: string;
  retryCount: number;
  createdAt: string;
  uploadToken?: string;
}

const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024;
const activeRunners = new Map<string, AbortController>();
const processingPollers = new Set<string>();
const completionCallbacks = new Map<string, () => void>();
const jobProgressFloors = new Map<string, number>();
let recoveryInFlight: Promise<void> | null = null;

function scaleChunkProgress(jobId: string, chunkPct: number): number {
  const floor = jobProgressFloors.get(jobId) ?? 0;
  return Math.min(99, Math.round(floor + (chunkPct / 100) * (99 - floor)));
}

function mapServerDtoToJob(
  dto: ServerUploadJobDto,
  existing?: UploadJob,
  hasLocalFile = existing?.hasLocalFile ?? false,
): UploadJob {
  const displayProgress =
    dto.status === 'completed'
      ? 100
      : dto.status === 'processing'
        ? 99
        : dto.status === 'uploading'
          ? scaleChunkProgress(dto.id, dto.progress)
          : dto.progress;
  const displayStatusText =
    dto.status === 'uploading'
      ? `Uploading video (${displayProgress}%)...`
      : dto.statusMessage || dto.status;
  return {
    id: dto.id,
    ownerId: dto.ownerId,
    clientUploadKey: dto.clientUploadKey,
    fileName: dto.fileName,
    mimeType: dto.mimeType,
    title: dto.title,
    courseId: dto.courseId,
    courseTitle: dto.courseTitle,
    thumbnailUrl: dto.thumbnailUrl || existing?.thumbnailUrl,
    status: dto.status,
    statusText: displayStatusText,
    progress: displayProgress,
    uploadedBytes: dto.uploadedBytes,
    totalBytes: dto.totalBytes,
    chunkSize: dto.chunkSize,
    totalChunks: dto.totalChunks,
    uploadedChunks: dto.uploadedChunks ?? [],
    speedBytesPerSec: existing?.speedBytesPerSec ?? 0,
    etaSeconds: existing?.etaSeconds ?? null,
    retryCount: dto.retryCount ?? 0,
    hasLocalFile,
    uploadToken: dto.uploadToken || existing?.uploadToken,
    error: dto.errorMessage || undefined,
    createdAt: new Date(dto.createdAt).getTime() || Date.now(),
  };
}

function buildClientUploadKey(input: {
  courseId: string;
  title: string;
  fileName: string;
  totalBytes: number;
  lastModified: number;
  editingLessonId?: string;
}): string {
  return [
    input.courseId,
    input.editingLessonId || 'new',
    input.fileName,
    input.totalBytes,
    input.lastModified,
    input.title.trim().slice(0, 40),
  ].join('::');
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const s = Math.ceil(seconds);
  if (s < 60) return `${s}s left`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins < 60) return `${mins}m ${rem}s left`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m left`;
}

interface UploadStoreState {
  jobs: UploadJob[];
  minimized: boolean;
  cancelConfirmJobId: string | null;
  isOnline: boolean;
  setMinimized: (minimized: boolean) => void;
  toggleMinimized: () => void;
  setOnline: (online: boolean) => void;
  requestCancelConfirm: (id: string | null) => void;
  confirmCancelUpload: (id: string) => Promise<void>;
  pauseUpload: (id: string) => Promise<void>;
  resumeUpload: (id: string) => Promise<void>;
  retryUpload: (id: string) => Promise<void>;
  attachFileAndResume: (id: string, file: File) => Promise<boolean>;
  dismissFinishedJob: (id: string) => void;
  hydrateAndRecoverUploads: (authenticatedUserId?: string) => Promise<void>;
  handleConnectivityRestored: () => void;
  startCourseVideoUpload: (input: StartCourseVideoUploadInput) => Promise<string>;
}

function upsertJobState(
  set: (fn: (s: UploadStoreState) => Partial<UploadStoreState>) => void,
  nextJob: UploadJob,
) {
  set((s) => {
    const idx = s.jobs.findIndex((j) => j.id === nextJob.id);
    if (idx >= 0) {
      const copy = [...s.jobs];
      copy[idx] = { ...copy[idx], ...nextJob };
      return { jobs: copy };
    }
    return { jobs: [nextJob, ...s.jobs] };
  });
}

async function pollServerProcessing(
  jobId: string,
  uploadToken: string,
  get: () => UploadStoreState,
  set: (fn: (s: UploadStoreState) => Partial<UploadStoreState>) => void,
): Promise<void> {
  if (processingPollers.has(jobId)) return;
  processingPollers.add(jobId);

  try {
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const current = get().jobs.find((j) => j.id === jobId);
      if (current?.status === 'cancelled') break;

      try {
        const res = await axios.get(
          `${ADMIN_API_BASE}/uploads/transfer/${jobId}/status`,
          {
            headers: { 'x-upload-token': uploadToken },
            timeout: 15000,
          },
        );
        const dto = res.data.data as ServerUploadJobDto;
        const mapped = mapServerDtoToJob(dto, current);
        upsertJobState(set, mapped);

        if (dto.status === 'completed') {
          jobProgressFloors.delete(jobId);
          await deletePersistedUpload(jobId);
          completionCallbacks.get(jobId)?.();
          completionCallbacks.delete(jobId);
          break;
        }
        if (dto.status === 'failed' || dto.status === 'cancelled') {
          if (dto.status === 'cancelled') jobProgressFloors.delete(jobId);
          break;
        }
      } catch {
        // Keep polling gracefully on transient network hiccups
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  } finally {
    processingPollers.delete(jobId);
  }
}

async function runChunkTransferLoop(
  jobId: string,
  get: () => UploadStoreState,
  set: (fn: (s: UploadStoreState) => Partial<UploadStoreState>) => void,
): Promise<void> {
  if (activeRunners.has(jobId)) return;

  const controller = new AbortController();
  activeRunners.set(jobId, controller);

  try {
    const persisted = await getPersistedUpload(jobId);
    const storeJob = get().jobs.find((j) => j.id === jobId);
    const uploadToken = storeJob?.uploadToken || persisted?.uploadToken;
    const blob = persisted?.file;

    if (!uploadToken) return;

    // 1. Always verify server checkpoint first so we never restart from 0%
    let serverDto: ServerUploadJobDto;
    try {
      const statusRes = await axios.get(
        `${ADMIN_API_BASE}/uploads/transfer/${jobId}/status`,
        {
          headers: { 'x-upload-token': uploadToken },
          signal: controller.signal,
          timeout: 15000,
        },
      );
      serverDto = statusRes.data.data as ServerUploadJobDto;
    } catch (err) {
      if (controller.signal.aborted) return;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 404 || status === 401 || status === 403) {
        return;
      }
      // Network offline while checking status: mark retrying cleanly
      if (storeJob) {
        upsertJobState(set, {
          ...storeJob,
          status: typeof navigator !== 'undefined' && !navigator.onLine ? 'paused' : 'retrying',
          statusText:
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'Paused offline — will resume when online'
              : 'Connection interrupted — retrying...',
        });
      }
      return;
    }

    upsertJobState(set, mapServerDtoToJob(serverDto, storeJob, Boolean(blob)));

    if (serverDto.status === 'cancelled') {
      await deletePersistedUpload(jobId);
      return;
    }
    if (serverDto.status === 'completed') {
      await deletePersistedUpload(jobId);
      completionCallbacks.get(jobId)?.();
      completionCallbacks.delete(jobId);
      return;
    }
    if (serverDto.status === 'processing') {
      void pollServerProcessing(jobId, uploadToken, get, set);
      return;
    }

    if (!blob) {
      // File was started on another browser/device; preserve checkpoint and wait for file re-attach
      upsertJobState(set, {
        ...mapServerDtoToJob(serverDto, storeJob, false),
        status: 'paused',
        statusText: `Saved ${serverDto.progress}% — select video file to resume`,
      });
      return;
    }

    const completedSet = new Set<number>(serverDto.uploadedChunks);
    const totalChunks = serverDto.totalChunks;
    const chunkSize = serverDto.chunkSize;
    const totalBytes = serverDto.totalBytes;

    let rollingSpeed = storeJob?.speedBytesPerSec ?? 0;

    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (controller.signal.aborted) return;
      if (completedSet.has(idx)) continue;

      const latestState = get().jobs.find((j) => j.id === jobId);
      if (latestState?.status === 'paused' || latestState?.status === 'cancelled') {
        return;
      }

      const start = idx * chunkSize;
      const end = Math.min(totalBytes, start + chunkSize);
      const chunkSlice = blob.slice(start, end);
      const chunkBytes = end - start;

      let sent = false;
      let chunkRetry = 0;

      while (!sent) {
        if (controller.signal.aborted) return;

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          upsertJobState(set, {
            ...(get().jobs.find((j) => j.id === jobId) ?? mapServerDtoToJob(serverDto)),
            status: 'paused',
            statusText: 'Internet disconnected — auto-resumes when back online',
            speedBytesPerSec: 0,
            etaSeconds: null,
          });
          await axios
            .patch(
              `${ADMIN_API_BASE}/uploads/transfer/${jobId}/state`,
              {
                status: 'paused',
                statusMessage: 'Waiting for internet connection',
              },
              { headers: { 'x-upload-token': uploadToken } },
            )
            .catch(() => {});
          return;
        }

        const chunkStartedAt = performance.now();
        try {
          const putRes = await axios.put(
            `${ADMIN_API_BASE}/uploads/transfer/${jobId}/chunk/${idx}`,
            chunkSlice,
            {
              headers: {
                'Content-Type': 'application/octet-stream',
                'x-upload-token': uploadToken,
              },
              timeout: 120000,
              signal: controller.signal,
              onUploadProgress: (evt) => {
                const liveLoaded = Math.min(chunkBytes, evt.loaded || 0);
                const prevBytes = get().jobs.find((j) => j.id === jobId)?.uploadedBytes ?? 0;
                const liveTotalUploaded = Math.min(
                  totalBytes,
                  Math.max(prevBytes, completedSet.size * chunkSize + liveLoaded),
                );
                const elapsedSec = Math.max(
                  0.1,
                  (performance.now() - chunkStartedAt) / 1000,
                );
                const instSpeed = liveLoaded / elapsedSec;
                const smoothedSpeed =
                  rollingSpeed > 0 ? rollingSpeed * 0.7 + instSpeed * 0.3 : instSpeed;
                const remaining = Math.max(0, totalBytes - liveTotalUploaded);
                const eta = smoothedSpeed > 0 ? remaining / smoothedSpeed : null;
                const rawPct =
                  totalBytes > 0
                    ? Math.min(100, Math.round((liveTotalUploaded / totalBytes) * 100))
                    : 0;
                const pct = scaleChunkProgress(jobId, rawPct);

                const cur = get().jobs.find((j) => j.id === jobId);
                if (cur && cur.status === 'uploading') {
                  upsertJobState(set, {
                    ...cur,
                    uploadedBytes: liveTotalUploaded,
                    progress: pct,
                    speedBytesPerSec: smoothedSpeed,
                    etaSeconds: eta,
                    statusText: `Uploading video (${pct}%)...`,
                  });
                }
              },
            },
          );

          const elapsedSec = Math.max(
            0.05,
            (performance.now() - chunkStartedAt) / 1000,
          );
          const instantSpeed = chunkBytes / elapsedSec;
          rollingSpeed =
            rollingSpeed > 0 ? rollingSpeed * 0.65 + instantSpeed * 0.35 : instantSpeed;

          const updatedDto = putRes.data.data as ServerUploadJobDto;
          completedSet.add(idx);
          const remainingBytes = Math.max(0, totalBytes - updatedDto.uploadedBytes);
          const eta = rollingSpeed > 0 ? remainingBytes / rollingSpeed : null;

          upsertJobState(set, {
            ...mapServerDtoToJob(updatedDto, get().jobs.find((j) => j.id === jobId), true),
            speedBytesPerSec: rollingSpeed,
            etaSeconds: eta,
          });
          sent = true;
        } catch (err) {
          if (controller.signal.aborted) return;

          const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
          if (statusCode === 409) {
            // Explicitly cancelled on server
            await deletePersistedUpload(jobId);
            return;
          }

          chunkRetry += 1;
          const waitMs = Math.min(20000, 1500 * Math.pow(2, Math.min(chunkRetry - 1, 4)));
          const cur = get().jobs.find((j) => j.id === jobId);
          if (cur) {
            upsertJobState(set, {
              ...cur,
              status: 'retrying',
              retryCount: cur.retryCount + 1,
              speedBytesPerSec: 0,
              etaSeconds: null,
              statusText: `Network issue — retrying chunk ${idx + 1} (attempt ${chunkRetry})...`,
            });
          }

          await axios
            .patch(
              `${ADMIN_API_BASE}/uploads/transfer/${jobId}/state`,
              {
                status: 'retrying',
                statusMessage: `Retrying chunk ${idx + 1} (attempt ${chunkRetry})`,
                retryCount: (cur?.retryCount ?? 0) + 1,
              },
              { headers: { 'x-upload-token': uploadToken } },
            )
            .catch(() => {});

          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
    }

    // All chunks verified on server -> trigger background server-side merge & publish
    const beforeComplete = get().jobs.find((j) => j.id === jobId);
    if (beforeComplete) {
      upsertJobState(set, {
        ...beforeComplete,
        status: 'processing',
        progress: 100,
        speedBytesPerSec: 0,
        etaSeconds: null,
        statusText: 'Processing video in background...',
      });
    }

    const completeRes = await axios.post(
      `${ADMIN_API_BASE}/uploads/transfer/${jobId}/complete`,
      {},
      {
        headers: { 'x-upload-token': uploadToken },
        timeout: 30000,
      },
    );
    const processingDto = completeRes.data.data as ServerUploadJobDto;
    upsertJobState(
      set,
      mapServerDtoToJob(processingDto, get().jobs.find((j) => j.id === jobId), true),
    );
    void pollServerProcessing(jobId, uploadToken, get, set);
  } catch (err) {
    if (controller.signal.aborted) return;
    const msg =
      (err as { response?: { data?: { message?: string } } })?.response?.data
        ?.message ??
      (err instanceof Error ? err.message : 'Upload interrupted');
    const cur = get().jobs.find((j) => j.id === jobId);
    if (cur && cur.status !== 'cancelled' && cur.status !== 'completed') {
      upsertJobState(set, {
        ...cur,
        status: 'failed',
        speedBytesPerSec: 0,
        etaSeconds: null,
        statusText: 'Upload failed — chunks saved, click Retry',
        error: msg,
      });
    }
  } finally {
    activeRunners.delete(jobId);
  }
}

export const useUploadStore = create<UploadStoreState>((set, get) => ({
  jobs: [],
  minimized: false,
  cancelConfirmJobId: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

  setMinimized: (minimized) => set({ minimized }),
  toggleMinimized: () => set((s) => ({ minimized: !s.minimized })),
  setOnline: (isOnline) => set({ isOnline }),
  requestCancelConfirm: (id) => set({ cancelConfirmJobId: id }),

  confirmCancelUpload: async (id) => {
    set({ cancelConfirmJobId: null });
    jobProgressFloors.delete(id);
    activeRunners.get(id)?.abort();
    activeRunners.delete(id);

    if (!id.startsWith('prep-') && !id.startsWith('fb-')) {
      try {
        await adminApi.post(`/admin/uploads/jobs/${id}/cancel`);
      } catch {
        // Even if user logged out or server unreachable, still clear local job when user explicitly confirms cancel
      }
    }
    await deletePersistedUpload(id);
    set((s) => ({
      jobs: s.jobs.map((j) =>
        j.id === id
          ? {
              ...j,
              status: 'cancelled',
              statusText: 'Cancelled by user',
              speedBytesPerSec: 0,
              etaSeconds: null,
            }
          : j,
      ),
    }));
  },

  pauseUpload: async (id) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job || job.status === 'completed' || job.status === 'cancelled') return;

    activeRunners.get(id)?.abort();
    activeRunners.delete(id);

    const persisted = await getPersistedUpload(id);
    if (persisted) {
      await savePersistedUpload({ ...persisted, localPaused: true });
    }

    upsertJobState(set, {
      ...job,
      status: 'paused',
      speedBytesPerSec: 0,
      etaSeconds: null,
      statusText: `Paused at ${job.progress}%`,
    });

    const token = job.uploadToken || persisted?.uploadToken;
    if (token) {
      await axios
        .patch(
          `${ADMIN_API_BASE}/uploads/transfer/${id}/state`,
          { status: 'paused', statusMessage: `Paused at ${job.progress}%` },
          { headers: { 'x-upload-token': token } },
        )
        .catch(() => {});
    }
  },

  resumeUpload: async (id) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job || job.status === 'completed' || job.status === 'cancelled') return;

    const persisted = await getPersistedUpload(id);
    if (persisted) {
      await savePersistedUpload({ ...persisted, localPaused: false });
    }

    upsertJobState(set, {
      ...job,
      status: 'uploading',
      error: undefined,
      statusText: `Resuming from ${job.progress}%...`,
    });
    void runChunkTransferLoop(id, get, set);
  },

  retryUpload: async (id) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job || job.status === 'completed' || job.status === 'cancelled') return;

    const persisted = await getPersistedUpload(id);
    if (persisted) {
      await savePersistedUpload({ ...persisted, localPaused: false });
    }

    try {
      const res = await adminApi.post(`/admin/uploads/jobs/${id}/retry`);
      const data = res.data.data as {
        job: ServerUploadJobDto;
        uploadToken?: string;
      };
      const merged = mapServerDtoToJob(
        { ...data.job, uploadToken: data.uploadToken || data.job.uploadToken },
        job,
        Boolean(persisted?.file),
      );
      upsertJobState(set, merged);
      if (merged.status === 'processing' && merged.uploadToken) {
        void pollServerProcessing(id, merged.uploadToken, get, set);
      } else {
        void runChunkTransferLoop(id, get, set);
      }
      return;
    } catch {
      // Fallback to uploadToken directly if user is currently logged out
      if (job.uploadToken || persisted?.uploadToken) {
        void runChunkTransferLoop(id, get, set);
      }
    }
  },

  attachFileAndResume: async (id, file) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job) return false;
    if (job.totalBytes > 0 && file.size !== job.totalBytes) {
      upsertJobState(set, {
        ...job,
        error: `Selected file size (${file.size} B) does not match original (${job.totalBytes} B). Please select "${job.fileName}".`,
      });
      return false;
    }

    const existingIdb = await getPersistedUpload(id);
    const token = job.uploadToken || existingIdb?.uploadToken || '';
    if (!token) return false;

    await savePersistedUpload({
      jobId: id,
      uploadToken: token,
      ownerId: job.ownerId || existingIdb?.ownerId || '',
      clientUploadKey: job.clientUploadKey || existingIdb?.clientUploadKey || id,
      courseId: job.courseId,
      courseTitle: job.courseTitle,
      title: job.title,
      fileName: job.fileName,
      mimeType: job.mimeType || file.type || 'video/mp4',
      totalBytes: job.totalBytes,
      chunkSize: job.chunkSize,
      totalChunks: job.totalChunks,
      thumbnailUrl: job.thumbnailUrl,
      localPaused: false,
      file,
      updatedAt: Date.now(),
    });

    upsertJobState(set, {
      ...job,
      hasLocalFile: true,
      error: undefined,
      status: 'uploading',
      statusText: `Resuming from ${job.progress}%...`,
    });
    void runChunkTransferLoop(id, get, set);
    return true;
  },

  dismissFinishedJob: (id) => {
    void deletePersistedUpload(id);
    set((s) => ({
      jobs: s.jobs.filter((j) => j.id !== id),
    }));
  },

  handleConnectivityRestored: () => {
    set({ isOnline: true });
    for (const job of get().jobs) {
      if (
        (job.status === 'paused' || job.status === 'retrying' || job.status === 'uploading') &&
        job.hasLocalFile &&
        !activeRunners.has(job.id)
      ) {
        void getPersistedUpload(job.id).then((rec) => {
          if (rec && !rec.localPaused) {
            void runChunkTransferLoop(job.id, get, set);
          }
        });
      }
    }
  },

  hydrateAndRecoverUploads: async (authenticatedUserId) => {
    if (recoveryInFlight) {
      await recoveryInFlight;
      return;
    }

    recoveryInFlight = (async () => {
      const idbRecords = await listPersistedUploads();
      const idbMap = new Map(idbRecords.map((r) => [r.jobId, r]));

      // 1. Recover any IndexedDB-persisted uploads immediately using their session-independent uploadToken
      //    (works across page refresh AND even while logged out!)
      for (const rec of idbRecords) {
        if (!rec.uploadToken) continue;
        try {
          const res = await axios.get(
            `${ADMIN_API_BASE}/uploads/transfer/${rec.jobId}/status`,
            {
              headers: { 'x-upload-token': rec.uploadToken },
              timeout: 12000,
            },
          );
          const dto = res.data.data as ServerUploadJobDto;
          const job = mapServerDtoToJob(
            { ...dto, uploadToken: rec.uploadToken },
            get().jobs.find((j) => j.id === rec.jobId),
            Boolean(rec.file),
          );
          upsertJobState(set, job);

          if (dto.status === 'completed' || dto.status === 'cancelled') {
            await deletePersistedUpload(rec.jobId);
          } else if (dto.status === 'processing') {
            void pollServerProcessing(rec.jobId, rec.uploadToken, get, set);
          } else if (
            rec.file &&
            !rec.localPaused &&
            ['pending', 'uploading', 'retrying', 'paused'].includes(dto.status)
          ) {
            void runChunkTransferLoop(rec.jobId, get, set);
          }
        } catch (err) {
          const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
          if (statusCode === 404 || statusCode === 401 || statusCode === 403) {
            await deletePersistedUpload(rec.jobId);
          }
        }
      }

      // 2. If logged in, also sync all backend jobs owned by this user (recovers jobs started elsewhere)
      const hasToken =
        typeof window !== 'undefined' &&
        Boolean(window.localStorage.getItem('pranavone_admin_token'));

      if (authenticatedUserId || hasToken) {
        try {
          const listRes = await adminApi.get('/admin/uploads/jobs');
          const remoteJobs = (listRes.data.data as ServerUploadJobDto[]) ?? [];
          for (const dto of remoteJobs) {
            if (dto.status === 'cancelled') continue;
            const localRec = idbMap.get(dto.id);
            const merged = mapServerDtoToJob(
              dto,
              get().jobs.find((j) => j.id === dto.id),
              Boolean(localRec?.file),
            );
            upsertJobState(set, merged);

            if (localRec && dto.uploadToken && dto.uploadToken !== localRec.uploadToken) {
              await savePersistedUpload({ ...localRec, uploadToken: dto.uploadToken });
            }

            if (dto.status === 'processing' && dto.uploadToken) {
              void pollServerProcessing(dto.id, dto.uploadToken, get, set);
            } else if (
              localRec?.file &&
              !localRec.localPaused &&
              dto.uploadToken &&
              ['pending', 'uploading', 'retrying'].includes(dto.status) &&
              !activeRunners.has(dto.id)
            ) {
              void runChunkTransferLoop(dto.id, get, set);
            }
          }
        } catch {
          // Ignore when auth token not ready
        }
      }
    })();

    try {
      await recoveryInFlight;
    } finally {
      recoveryInFlight = null;
    }
  },

  startCourseVideoUpload: async (input) => {
    // Non-video link/direct URL quick lesson creation still uses direct lesson save
    if (!input.videoFile) {
      const localId = `url-${Date.now()}`;
      upsertJobState(set, {
        id: localId,
        fileName: input.title,
        title: input.title,
        courseId: input.courseId,
        courseTitle: input.courseTitle,
        thumbnailUrl: input.thumbnailUrl,
        status: 'processing',
        statusText: 'Saving lesson...',
        progress: 90,
        uploadedBytes: 0,
        totalBytes: 0,
        chunkSize: DEFAULT_CHUNK_SIZE,
        totalChunks: 1,
        uploadedChunks: [],
        speedBytesPerSec: 0,
        etaSeconds: null,
        retryCount: 0,
        hasLocalFile: false,
        createdAt: Date.now(),
      });

      try {
        let thumbKey = input.thumbnailKey ?? '';
        let thumbUrl = input.thumbnailUrl ?? '';
        if (input.thumbnailFile) {
          const uploadedThumb = await uploadMediaFile(input.thumbnailFile, 'thumbnails');
          thumbKey = uploadedThumb.fileKey;
          thumbUrl = uploadedThumb.publicUrl;
        }
        const pdfs = [...(input.existingPdfs ?? [])];
        if (input.pdfFiles?.length) {
          for (const pdf of input.pdfFiles) {
            const up = await uploadMediaFile(pdf, 'pdfs');
            pdfs.push({
              title: pdf.name,
              fileKey: up.fileKey,
              fileUrl: up.publicUrl || up.fileKey,
              sizeBytes: up.sizeBytes,
            });
          }
        }
        let sectionId = input.sectionId;
        let chapterId = input.chapterId;
        let lessonOrder = input.order;
        if (!sectionId || !chapterId || lessonOrder === undefined) {
          const detailRes = await adminApi.get(`/admin/courses/${input.courseId}`);
          const detail = detailRes.data.data as {
            sections?: Array<{
              id: string;
              chapters?: Array<{ id: string; lessons?: Array<{ id: string }> }>;
            }>;
          };
          if (!sectionId) sectionId = detail.sections?.[0]?.id;
          const matchedSection = detail.sections?.find((s) => s.id === sectionId);
          if (!chapterId) chapterId = matchedSection?.chapters?.[0]?.id;
          const matchedChapter = matchedSection?.chapters?.find(
            (c) => c.id === chapterId,
          );
          if (lessonOrder === undefined) {
            lessonOrder = matchedChapter?.lessons?.length ?? 0;
          }
          if (!sectionId) {
            const secRes = await adminApi.post(
              `/admin/courses/${input.courseId}/sections`,
              { title: 'Section 1: Video Lectures', order: 0 },
            );
            sectionId = (secRes.data.data as { id: string }).id;
            chapterId = undefined;
            lessonOrder = 0;
          }
          if (!chapterId) {
            const chRes = await adminApi.post(`/admin/sections/${sectionId}/chapters`, {
              courseId: input.courseId,
              title: 'Chapter 1: All Lessons',
              order: 0,
            });
            chapterId = (chRes.data.data as { id: string }).id;
            lessonOrder = 0;
          }
        }
        const lessonPayload = {
          courseId: input.courseId,
          subjectId: sectionId,
          title: input.title.trim(),
          description: input.description.trim(),
          teacherName: input.teacherName.trim() || 'Faculty',
          durationText: input.durationText?.trim() || '0:00',
          videoKey: input.videoKey || undefined,
          videoUrl: input.videoUrl?.trim() || undefined,
          thumbnailKey: thumbKey || undefined,
          thumbnailUrl: thumbUrl || undefined,
          pdfResources: pdfs,
          order: lessonOrder,
          isPublished: input.isPublished ?? true,
        };
        if (input.editingLessonId) {
          await adminApi.patch(`/admin/lessons/${input.editingLessonId}`, lessonPayload);
        } else {
          await adminApi.post(`/admin/chapters/${chapterId}/lessons`, lessonPayload);
        }
        upsertJobState(set, {
          ...(get().jobs.find((j) => j.id === localId)!),
          status: 'completed',
          progress: 100,
          statusText: 'Completed & published',
        });
        input.onComplete?.();
      } catch (err) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ?? 'Failed to save lesson.';
        upsertJobState(set, {
          ...(get().jobs.find((j) => j.id === localId)!),
          status: 'failed',
          statusText: 'Failed',
          error: msg,
        });
      }
      return localId;
    }

    const rawVideoFile = input.videoFile;
    const prepId = `prep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const prepController = new AbortController();
    activeRunners.set(prepId, prepController);

    const effectiveOriginalBytes = input.originalBytes ?? rawVideoFile.size;
    const effectiveSavedPercent = input.compressionPercent ?? 0;
    const clientUploadKey = buildClientUploadKey({
      courseId: input.courseId,
      title: input.title,
      fileName: rawVideoFile.name,
      totalBytes: rawVideoFile.size,
      lastModified: rawVideoFile.lastModified,
      editingLessonId: input.editingLessonId,
    });

    // Show immediately in Upload Dashboard & minimized tray so user can keep working right away
    upsertJobState(set, {
      id: prepId,
      clientUploadKey,
      fileName: rawVideoFile.name,
      title: input.title.trim(),
      courseId: input.courseId,
      courseTitle: input.courseTitle,
      thumbnailUrl: input.thumbnailUrl,
      status: 'uploading',
      statusText: 'Uploading video (0%)...',
      progress: 0,
      uploadedBytes: 0,
      totalBytes: rawVideoFile.size,
      originalBytes: effectiveOriginalBytes,
      savedPercent: effectiveSavedPercent,
      chunkSize: DEFAULT_CHUNK_SIZE,
      totalChunks: Math.max(1, Math.ceil(rawVideoFile.size / DEFAULT_CHUNK_SIZE)),
      uploadedChunks: [],
      speedBytesPerSec: 0,
      etaSeconds: null,
      retryCount: 0,
      hasLocalFile: true,
      createdAt: Date.now(),
    });
    set({ minimized: Boolean(input.startMinimized) });

    void (async () => {
      try {
        const detectedDuration =
          input.durationText?.trim() ||
          (await getVideoDurationText(rawVideoFile)) ||
          '0:00';

        // 1. Silently auto-analyze & optimize video before uploading (invisible YouTube-style flow)
        const compressed = input.skipCompression
          ? {
              file: rawVideoFile,
              originalBytes: effectiveOriginalBytes,
              compressedBytes: rawVideoFile.size,
              savedPercent: effectiveSavedPercent,
              wasCompressed: effectiveSavedPercent > 0,
            }
          : await compressVideoFile(
              rawVideoFile,
              (pct) => {
                const cur = get().jobs.find((j) => j.id === prepId);
                if (!cur || cur.status === 'cancelled') return;
                const scaled = Math.min(25, Math.round((pct / 100) * 25));
                upsertJobState(set, {
                  ...cur,
                  status: 'uploading',
                  progress: Math.max(cur.progress, scaled),
                  statusText: `Uploading video (${Math.max(cur.progress, scaled)}%)...`,
                });
              },
              undefined,
              prepController.signal,
            );

        if (prepController.signal.aborted) return;

        const videoFile = compressed.file;
        const progressFloor = !input.skipCompression && compressed.wasCompressed ? 25 : 0;
        const resolvedDuration =
          input.durationText?.trim() ||
          compressed.durationText ||
          detectedDuration;
        const resolvedSavedBytes =
          input.compressionSavedBytes ??
          Math.max(0, compressed.originalBytes - videoFile.size);
        const resolvedSavedPercent =
          input.compressionPercent ?? compressed.savedPercent;

        const prepCur = get().jobs.find((j) => j.id === prepId);
        if (prepCur) {
          const nextPct = Math.max(prepCur.progress, progressFloor);
          upsertJobState(set, {
            ...prepCur,
            fileName: videoFile.name,
            totalBytes: videoFile.size,
            originalBytes: compressed.originalBytes,
            savedPercent: resolvedSavedPercent,
            status: 'uploading',
            progress: nextPct,
            statusText: `Uploading video (${nextPct}%)...`,
          });
        }

        let thumbnailKey = input.thumbnailKey ?? '';
        let thumbnailUrl = input.thumbnailUrl ?? '';
        if (input.thumbnailFile) {
          const upThumb = await uploadMediaFile(
            input.thumbnailFile,
            'thumbnails',
            undefined,
            undefined,
            prepController.signal,
          );
          thumbnailKey = upThumb.fileKey;
          thumbnailUrl = upThumb.publicUrl;
        }

        const pdfResources = [...(input.existingPdfs ?? [])].map((pdf) => ({
          ...pdf,
          fileUrl: pdf.fileUrl?.trim() || pdf.fileKey,
        }));
        if (input.pdfFiles?.length) {
          for (const pdf of input.pdfFiles) {
            const upPdf = await uploadMediaFile(
              pdf,
              'pdfs',
              undefined,
              undefined,
              prepController.signal,
            );
            pdfResources.push({
              title: pdf.name,
              fileKey: upPdf.fileKey,
              fileUrl: upPdf.publicUrl || upPdf.fileKey,
              sizeBytes: upPdf.sizeBytes,
            });
          }
        }

        if (prepController.signal.aborted) return;

        const initClientUploadKey = input.skipCompression
          ? clientUploadKey
          : buildClientUploadKey({
              courseId: input.courseId,
              title: input.title,
              fileName: videoFile.name,
              totalBytes: videoFile.size,
              lastModified: rawVideoFile.lastModified,
              editingLessonId: input.editingLessonId,
            });

        let initRes;
        try {
          initRes = await adminApi.post(
            '/admin/uploads/init',
            {
              clientUploadKey: initClientUploadKey,
              courseId: input.courseId,
              sectionId: input.sectionId,
              chapterId: input.chapterId,
              editingLessonId: input.editingLessonId,
              lessonOrder: input.order,
              title: input.title.trim(),
              description: input.description.trim(),
              teacherName: input.teacherName.trim() || 'Pranavone Faculty',
              durationText: resolvedDuration,
              isPublished: input.isPublished ?? true,
              thumbnailKey: thumbnailKey || undefined,
              thumbnailUrl: thumbnailUrl || undefined,
              pdfResources,
              fileName: videoFile.name,
              mimeType: videoFile.type || 'video/mp4',
              totalBytes: videoFile.size,
              originalFileSizeBytes: compressed.originalBytes,
              compressionSavedBytes: resolvedSavedBytes,
              compressionPercent: resolvedSavedPercent,
              videoWidth: input.videoWidth ?? compressed.width,
              videoHeight: input.videoHeight ?? compressed.height,
              videoBitrateKbps: input.videoBitrateKbps ?? compressed.bitrateKbps,
              videoCodec: input.videoCodec ?? compressed.codec,
              videoFormat: input.videoFormat ?? compressed.format,
              chunkSize: DEFAULT_CHUNK_SIZE,
            },
            { signal: prepController.signal },
          );
        } catch (initErr: unknown) {
          if (prepController.signal.aborted) return;
          const status = axios.isAxiosError(initErr)
            ? initErr.response?.status
            : undefined;
          if (status !== 404) {
            throw initErr;
          }

          // Fallback when connected to an older backend server that does not have /admin/uploads/init deployed yet
          const fallbackId = prepId;
          const startedAt = performance.now();
          const uploadedVideo = await uploadMediaFile(
            videoFile,
            'videos',
            (pct) => {
              const cur = get().jobs.find((j) => j.id === fallbackId);
              if (!cur) return;
              const displayPct = Math.min(
                99,
                Math.round(progressFloor + (pct / 100) * (99 - progressFloor)),
              );
              const uploadedBytes = Math.round((pct / 100) * videoFile.size);
              const elapsed = Math.max(0.2, (performance.now() - startedAt) / 1000);
              const speed = uploadedBytes / elapsed;
              const eta =
                speed > 0 ? (videoFile.size - uploadedBytes) / speed : null;
              upsertJobState(set, {
                ...cur,
                status: 'uploading',
                progress: Math.max(cur.progress, displayPct),
                uploadedBytes,
                speedBytesPerSec: speed,
                etaSeconds: eta,
                statusText: `Uploading video (${Math.max(cur.progress, displayPct)}%)...`,
              });
            },
            undefined,
            prepController.signal,
            true,
          );

          let sectionId = input.sectionId;
          let chapterId = input.chapterId;
          let lessonOrder = input.order;
          if (!sectionId || !chapterId || lessonOrder === undefined) {
            const detailRes = await adminApi.get(`/admin/courses/${input.courseId}`);
            const detail = detailRes.data.data as {
              sections?: Array<{
                id: string;
                chapters?: Array<{ id: string; lessons?: Array<{ id: string }> }>;
              }>;
            };
            if (!sectionId) sectionId = detail.sections?.[0]?.id;
            const matchedSection = detail.sections?.find((s) => s.id === sectionId);
            if (!chapterId) chapterId = matchedSection?.chapters?.[0]?.id;
            const matchedChapter = matchedSection?.chapters?.find(
              (c) => c.id === chapterId,
            );
            if (lessonOrder === undefined) {
              lessonOrder = matchedChapter?.lessons?.length ?? 0;
            }
            if (!sectionId) {
              const secRes = await adminApi.post(
                `/admin/courses/${input.courseId}/sections`,
                { title: 'Section 1: Video Lectures', order: 0 },
              );
              sectionId = (secRes.data.data as { id: string }).id;
              chapterId = undefined;
              lessonOrder = 0;
            }
            if (!chapterId) {
              const chRes = await adminApi.post(
                `/admin/sections/${sectionId}/chapters`,
                {
                  courseId: input.courseId,
                  title: 'Chapter 1: All Lessons',
                  order: 0,
                },
              );
              chapterId = (chRes.data.data as { id: string }).id;
              lessonOrder = 0;
            }
          }

          const lessonPayload = {
            courseId: input.courseId,
            subjectId: sectionId,
            title: input.title.trim(),
            description: input.description.trim(),
            teacherName: input.teacherName.trim() || 'Pranavone Faculty',
            durationText: resolvedDuration,
            fileSizeBytes: videoFile.size,
            originalFileSizeBytes: compressed.originalBytes,
            compressionSavedBytes: resolvedSavedBytes,
            compressionPercent: resolvedSavedPercent,
            videoWidth: input.videoWidth ?? compressed.width,
            videoHeight: input.videoHeight ?? compressed.height,
            videoBitrateKbps: input.videoBitrateKbps ?? compressed.bitrateKbps,
            videoCodec: input.videoCodec ?? compressed.codec,
            videoFormat: input.videoFormat ?? compressed.format,
            videoKey: uploadedVideo.fileKey,
            videoUrl: uploadedVideo.publicUrl,
            thumbnailKey: thumbnailKey || undefined,
            thumbnailUrl: thumbnailUrl || undefined,
            pdfResources,
            order: lessonOrder,
            isPublished: input.isPublished ?? true,
          };

          if (input.editingLessonId) {
            await adminApi.patch(
              `/admin/lessons/${input.editingLessonId}`,
              lessonPayload,
            );
          } else {
            await adminApi.post(
              `/admin/chapters/${chapterId}/lessons`,
              lessonPayload,
            );
          }

          const doneCur = get().jobs.find((j) => j.id === fallbackId);
          if (doneCur) {
            upsertJobState(set, {
              ...doneCur,
              status: 'completed',
              progress: 100,
              uploadedBytes: videoFile.size,
              speedBytesPerSec: 0,
              etaSeconds: 0,
              statusText: 'Completed & published',
            });
          }
          input.onComplete?.();
          return;
        }

        const initData = initRes.data.data as {
          job: ServerUploadJobDto;
          uploadToken: string;
        };
        const jobDto = initData.job;
        const uploadToken = initData.uploadToken || jobDto.uploadToken || '';

        if (input.onComplete) {
          completionCallbacks.set(jobDto.id, input.onComplete);
        }

        await savePersistedUpload({
          jobId: jobDto.id,
          uploadToken,
          ownerId: jobDto.ownerId,
          clientUploadKey: initClientUploadKey,
          courseId: jobDto.courseId,
          courseTitle: jobDto.courseTitle,
          title: jobDto.title,
          fileName: jobDto.fileName,
          mimeType: jobDto.mimeType,
          totalBytes: jobDto.totalBytes,
          chunkSize: jobDto.chunkSize,
          totalChunks: jobDto.totalChunks,
          thumbnailUrl: jobDto.thumbnailUrl,
          localPaused: false,
          file: videoFile,
          updatedAt: Date.now(),
        });

        jobProgressFloors.set(jobDto.id, progressFloor);
        const mapped = mapServerDtoToJob({ ...jobDto, uploadToken }, undefined, true);
        const uploadJob: UploadJob = {
          ...mapped,
          progress: Math.max(progressFloor, mapped.progress),
          originalBytes: compressed.originalBytes,
          savedPercent: compressed.savedPercent,
        };

        set((s) => ({
          jobs: [
            uploadJob,
            ...s.jobs.filter((j) => j.id !== prepId && j.id !== uploadJob.id),
          ],
        }));

        if (uploadJob.status === 'processing') {
          void pollServerProcessing(uploadJob.id, uploadToken, get, set);
        } else if (uploadJob.status !== 'completed') {
          void runChunkTransferLoop(uploadJob.id, get, set);
        }
      } catch (err: unknown) {
        if (prepController.signal.aborted) return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ??
          (err instanceof Error ? err.message : 'Upload preparation failed');
        const cur = get().jobs.find((j) => j.id === prepId);
        if (cur && cur.status !== 'cancelled') {
          upsertJobState(set, {
            ...cur,
            status: 'failed',
            speedBytesPerSec: 0,
            etaSeconds: null,
            statusText: 'Failed',
            error: msg,
          });
        }
      } finally {
        activeRunners.delete(prepId);
      }
    })();

    return prepId;
  },
}));
