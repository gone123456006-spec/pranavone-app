'use client';

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { ConfirmDialog } from '@/components/ui';
import { formatFileSize } from '@/lib/media-compress';
import {
  formatEta,
  formatSpeed,
  type UploadJob,
  useUploadStore,
} from '@/store/upload.store';

function statusBadgeLabel(job: UploadJob): string {
  switch (job.status) {
    case 'pending':
      return 'Pending';
    case 'uploading':
      return `${job.progress}%`;
    case 'paused':
      return 'Paused';
    case 'retrying':
      return 'Retrying';
    case 'processing':
      return 'Processing';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function UploadTray() {
  const jobs = useUploadStore((s) => s.jobs).filter(
    (j) => j.status !== 'cancelled',
  );
  const minimized = useUploadStore((s) => s.minimized);
  const cancelConfirmJobId = useUploadStore((s) => s.cancelConfirmJobId);
  const toggleMinimized = useUploadStore((s) => s.toggleMinimized);
  const pauseUpload = useUploadStore((s) => s.pauseUpload);
  const resumeUpload = useUploadStore((s) => s.resumeUpload);
  const retryUpload = useUploadStore((s) => s.retryUpload);
  const requestCancelConfirm = useUploadStore((s) => s.requestCancelConfirm);
  const confirmCancelUpload = useUploadStore((s) => s.confirmCancelUpload);
  const dismissFinishedJob = useUploadStore((s) => s.dismissFinishedJob);

  const cancelTarget = jobs.find((j) => j.id === cancelConfirmJobId) ?? null;

  if (jobs.length === 0) return null;

  const activeJobs = jobs.filter((j) =>
    ['pending', 'uploading', 'paused', 'retrying', 'processing'].includes(
      j.status,
    ),
  );
  const activeCount = activeJobs.length;
  const headerLabel =
    activeCount > 0
      ? `${activeCount} background upload${activeCount > 1 ? 's' : ''}`
      : `${jobs.length} upload${jobs.length > 1 ? 's' : ''} finished`;

  const leadPct = activeJobs[0]?.progress ?? 100;

  return (
    <>
      <div className="fixed bottom-4 right-4 z-40 w-[356px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#DDDFE2] bg-white shadow-2xl dark:border-[#2F2F2F] dark:bg-[#1C1E21]">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 bg-[#1C1E21] px-3.5 py-2.5 text-white dark:bg-[#272727]">
          <button
            type="button"
            onClick={toggleMinimized}
            className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold"
          >
            {activeCount > 0 ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#60A5FA]" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
            )}
            <span className="truncate">{headerLabel}</span>
            {minimized && activeCount > 0 ? (
              <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px]">
                {leadPct}%
              </span>
            ) : null}
          </button>

          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/uploads"
              title="Open Uploads Manager"
              className="flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={toggleMinimized}
              title={minimized ? 'Expand' : 'Minimize'}
              className="flex h-7 w-7 items-center justify-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
            >
              {minimized ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Expandable Persistent Queue */}
        {!minimized ? (
          <div className="max-h-72 divide-y divide-[#EBEDF0] overflow-y-auto dark:divide-[#2F2F2F]">
            {jobs.slice(0, 5).map((job) => {
              const isFinished = job.status === 'completed';
              const canResume =
                (job.status === 'paused' || job.status === 'failed') &&
                job.hasLocalFile;
              return (
                <div key={job.id} className="space-y-1.5 px-3.5 py-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-[#18181B] text-white">
                      {job.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={job.thumbnailUrl}
                          alt={job.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Video className="h-4 w-4 text-white/80" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#1C1E21] dark:text-[#F1F1F1]">
                        {job.title}
                      </p>
                      <p className="truncate text-[10.5px] text-[#65676B] dark:text-[#AAAAAA]">
                        {job.courseTitle} · {job.fileName}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#E7F3FF] px-2 py-0.5 text-[10px] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                      {statusBadgeLabel(job)}
                    </span>
                  </div>

                  {!isFinished ? (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4E6EB] dark:bg-[#2F2F2F]">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          job.status === 'failed'
                            ? 'bg-[#DC2626]'
                            : job.status === 'paused'
                              ? 'bg-[#D97706]'
                              : 'bg-[#0866FF]'
                        }`}
                        style={{ width: `${Math.max(4, job.progress)}%` }}
                      />
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span
                      className={`truncate ${
                        job.status === 'failed'
                          ? 'text-[#DC2626]'
                          : job.status === 'completed'
                            ? 'text-[#057642]'
                            : 'text-[#65676B] dark:text-[#AAAAAA]'
                      }`}
                    >
                      {job.status === 'uploading' && job.speedBytesPerSec > 0
                        ? `${formatFileSize(job.uploadedBytes)} / ${formatFileSize(job.totalBytes)} · ${formatSpeed(job.speedBytesPerSec)} · ${formatEta(job.etaSeconds)}`
                        : job.error || job.statusText}
                    </span>

                    <div className="flex shrink-0 items-center gap-1">
                      {job.status === 'uploading' ? (
                        <button
                          type="button"
                          onClick={() => void pauseUpload(job.id)}
                          title="Pause Upload"
                          className="rounded p-1 text-[#4B4F56] hover:bg-[#F0F2F5] dark:text-[#CCCCCC] dark:hover:bg-[#272727]"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {canResume ? (
                        <button
                          type="button"
                          onClick={() => void resumeUpload(job.id)}
                          title="Resume Upload"
                          className="rounded p-1 text-[#0866FF] hover:bg-[#E7F3FF] dark:hover:bg-[#1D2D44]"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {job.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => void retryUpload(job.id)}
                          title="Retry Upload"
                          className="rounded p-1 text-[#0866FF] hover:bg-[#E7F3FF] dark:hover:bg-[#1D2D44]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {isFinished ? (
                        <button
                          type="button"
                          onClick={() => dismissFinishedJob(job.id)}
                          title="Hide from tray"
                          className="rounded p-1 text-[#8A8D91] hover:bg-[#F0F2F5] dark:hover:bg-[#272727]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => requestCancelConfirm(job.id)}
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#DC2626] hover:bg-[#FEE2E2]/70"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Explicit Cancel Confirmation Dialog (Never auto-cancels) */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel upload "${cancelTarget?.title}"?`}
        description="Are you sure you want to cancel this video upload? Your already-uploaded chunks will be removed and the upload will stop. Click Keep Uploading to continue safely."
        confirmLabel="Yes, Cancel Upload"
        destructive
        onConfirm={() => {
          if (cancelTarget) {
            void confirmCancelUpload(cancelTarget.id);
          }
        }}
        onCancel={() => requestCancelConfirm(null)}
      />
    </>
  );
}
