'use client';

import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FolderUp,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  Video,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { AdminIllustration } from '@/components/illustrations';
import { MetaInfoBanner } from '@/components/ui';
import { adminApi } from '@/lib/api';
import {
  formatFileSize,
  getVideoDurationText,
  prewarmVideoCompressor,
} from '@/lib/media-compress';
import { useAdminStore } from '@/store/admin.store';
import {
  formatEta,
  formatSpeed,
  type UploadJob,
  type UploadJobStatus,
  useUploadStore,
} from '@/store/upload.store';

interface CourseOption {
  id: string;
  title: string;
  targetClass: string;
  instructorName: string;
}

function renderStatusBadge(status: UploadJobStatus) {
  const styles: Record<UploadJobStatus, { cls: string; label: string }> = {
    pending: {
      cls: 'bg-[#F0F2F5] text-[#4B4F56] dark:bg-[#272727] dark:text-[#CBD5E1]',
      label: 'Pending',
    },
    uploading: {
      cls: 'bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]',
      label: 'Uploading',
    },
    paused: {
      cls: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3B2A12] dark:text-[#FBBF24]',
      label: 'Paused',
    },
    retrying: {
      cls: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3B2A12] dark:text-[#FBBF24]',
      label: 'Retrying',
    },
    processing: {
      cls: 'bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#2B1F4A] dark:text-[#C4B5FD]',
      label: 'Processing',
    },
    completed: {
      cls: 'bg-[#DCFCE7] text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]',
      label: 'Completed',
    },
    failed: {
      cls: 'bg-[#FEE2E2] text-[#DC2626] dark:bg-[#3B1212] dark:text-[#F87171]',
      label: 'Failed',
    },
    cancelled: {
      cls: 'bg-[#F0F2F5] text-[#65676B] dark:bg-[#272727] dark:text-[#AAAAAA]',
      label: 'Cancelled',
    },
  };
  const cfg = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cfg.cls}`}
    >
      {status === 'completed' ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : status === 'failed' ? (
        <AlertCircle className="h-3 w-3" />
      ) : status === 'paused' ? (
        <Pause className="h-3 w-3" />
      ) : status === 'cancelled' ? (
        <XCircle className="h-3 w-3" />
      ) : (
        <Loader2 className="h-3 w-3 animate-spin" />
      )}
      {cfg.label}
    </span>
  );
}

function UploadsPageInner() {
  const searchParams = useSearchParams();
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const jobs = useUploadStore((s) => s.jobs).filter(
    (j) => j.status !== 'cancelled',
  );
  const isOnline = useUploadStore((s) => s.isOnline);
  const startCourseVideoUpload = useUploadStore((s) => s.startCourseVideoUpload);
  const pauseUpload = useUploadStore((s) => s.pauseUpload);
  const resumeUpload = useUploadStore((s) => s.resumeUpload);
  const retryUpload = useUploadStore((s) => s.retryUpload);
  const attachFileAndResume = useUploadStore((s) => s.attachFileAndResume);
  const requestCancelConfirm = useUploadStore((s) => s.requestCancelConfirm);
  const hydrateAndRecoverUploads = useUploadStore(
    (s) => s.hydrateAndRecoverUploads,
  );

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [durationText, setDurationText] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    prewarmVideoCompressor();
  }, []);

  useEffect(() => {
    if (!admin) return;
    adminApi
      .get('/admin/courses')
      .then((res) => {
        const list = (res.data.data as CourseOption[]) ?? [];
        setCourses(list);
        const qId = searchParams.get('courseId');
        const initial =
          (qId && list.find((c) => c.id === qId)) || list[0] || null;
        if (initial) {
          setCourseId(initial.id);
          setTeacherName(initial.instructorName || admin.name || 'Faculty');
        }
      })
      .catch(() => {});
  }, [admin, searchParams]);

  const selectedCourse = courses.find((c) => c.id === courseId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!courseId || !selectedCourse) {
      pushToast({ title: 'Please select a course', variant: 'error' });
      return;
    }
    if (!title.trim()) {
      pushToast({ title: 'Please enter a video title', variant: 'error' });
      return;
    }
    if (!videoFile && !videoUrl.trim()) {
      pushToast({
        title: 'Choose a video file or paste a video URL',
        variant: 'error',
      });
      return;
    }

    setStarting(true);
    try {
      await startCourseVideoUpload({
        courseId,
        courseTitle: selectedCourse.title,
        title: title.trim(),
        teacherName:
          teacherName.trim() || selectedCourse.instructorName || 'Faculty',
        durationText: durationText.trim() || undefined,
        description: description.trim(),
        videoFile,
        videoUrl: videoUrl.trim(),
        thumbnailFile,
        pdfFiles,
        isPublished: true,
        startMinimized: true,
      });

      pushToast({
        title: 'Upload started',
        description:
          'Running in the background. Safe across logout, refresh, and network drops.',
      });

      setTitle('');
      setDescription('');
      setDurationText('');
      setVideoUrl('');
      setVideoFile(null);
      setThumbnailFile(null);
      setPdfFiles([]);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Could not start upload.');
      pushToast({
        title: 'Could not start upload',
        description: msg,
        variant: 'error',
      });
    } finally {
      setStarting(false);
    }
  };

  const renderJobActions = (job: UploadJob) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {job.status === 'uploading' ? (
        <button
          type="button"
          onClick={() => void pauseUpload(job.id)}
          className="inline-flex items-center gap-1 rounded-md border border-[#CCD0D5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1]"
        >
          <Pause className="h-3 w-3" />
          Pause
        </button>
      ) : null}

      {(job.status === 'paused' || job.status === 'failed') && job.hasLocalFile ? (
        <button
          type="button"
          onClick={() => void resumeUpload(job.id)}
          className="inline-flex items-center gap-1 rounded-md bg-[#0866FF] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95"
        >
          <Play className="h-3 w-3" />
          Resume
        </button>
      ) : null}

      {['pending', 'uploading', 'paused', 'retrying', 'failed'].includes(job.status) &&
      !job.hasLocalFile ? (
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#0866FF] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95">
          <FolderUp className="h-3 w-3" />
          Select File to Resume ({job.progress}%)
          <input
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void attachFileAndResume(job.id, f).then((ok) => {
                  if (!ok) {
                    pushToast({
                      title: 'File does not match',
                      description: `Please select "${job.fileName}" (${formatFileSize(job.totalBytes)}).`,
                      variant: 'error',
                    });
                  }
                });
              }
            }}
          />
        </label>
      ) : null}

      {job.status === 'failed' || job.status === 'retrying' ? (
        <button
          type="button"
          onClick={() => void retryUpload(job.id)}
          className="inline-flex items-center gap-1 rounded-md border border-[#0866FF] px-2.5 py-1 text-[11px] font-semibold text-[#0866FF] hover:bg-[#E7F3FF] dark:border-[#60A5FA] dark:text-[#60A5FA]"
        >
          <RotateCcw className="h-3 w-3" />
          Retry Upload
        </button>
      ) : null}

      {job.status !== 'completed' ? (
        <button
          type="button"
          onClick={() => requestCancelConfirm(job.id)}
          className="inline-flex items-center gap-1 rounded-md border border-[#FCA5A5] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/60"
        >
          Cancel Upload
        </button>
      ) : null}
    </div>
  );

  return (
    <AdminShell
      title="Persistent Uploads Manager"
      subtitle="Chunked resumable uploads — never lost on logout, refresh, or network drops"
      actions={
        <button
          type="button"
          onClick={() => void hydrateAndRecoverUploads(admin?.id)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CCD0D5] bg-white px-3 text-xs font-semibold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync Status
        </button>
      }
    >
      {!isOnline ? (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-semibold text-[#92400E]">
          <WifiOff className="h-4 w-4 shrink-0" />
          Internet disconnected. Completed chunks remain safely saved on the server and will auto-resume when back online.
        </div>
      ) : null}

      <MetaInfoBanner
        title="Backend-Managed Resumable Uploads"
        description="Videos split into 2 MB chunks stored safely in cloud storage and tracked in MongoDB. Logging out, refreshing the page, or losing internet never cancels or resets your upload — only clicking Cancel Upload with confirmation stops it."
      />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Meta-style Upload Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3.5 rounded-lg border border-[#DDDFE2] bg-white p-4 lg:col-span-5 dark:border-[#272727] dark:bg-[#181818]"
        >
          <div className="border-b border-[#EBEDF0] pb-2.5 dark:border-[#272727]">
            <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
              New Video Lesson Upload
            </h2>
            <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#AAAAAA]">
              Auto-detects video duration &amp; lesson order.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#1C1E21] dark:text-[#E5E7EB]">
              Select Course*
            </label>
            <select
              required
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                const c = courses.find((item) => item.id === e.target.value);
                if (c) setTeacherName(c.instructorName || 'Faculty');
              }}
              className="w-full rounded-md border border-[#CCD0D5] bg-white px-3 py-1.5 text-xs font-medium dark:border-[#2F2F2F] dark:bg-[#242526]"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.targetClass})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#1C1E21] dark:text-[#E5E7EB]">
              Video Title*
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lecture 1: Active Voice Basics"
              className="w-full rounded-md border border-[#CCD0D5] bg-transparent px-3 py-1.5 text-xs dark:border-[#2F2F2F]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#1C1E21] dark:text-[#E5E7EB]">
              Teacher Name
            </label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              className="w-full rounded-md border border-[#CCD0D5] bg-transparent px-3 py-1.5 text-xs dark:border-[#2F2F2F]"
            />
            {durationText ? (
              <p className="mt-1 text-[11px] font-semibold text-[#057642]">
                Auto-detected duration: {durationText}
              </p>
            ) : null}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#1C1E21] dark:text-[#E5E7EB]">
              Overview / Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Topics and key concepts covered..."
              className="w-full rounded-md border border-[#CCD0D5] bg-transparent px-3 py-1.5 text-xs dark:border-[#2F2F2F]"
            />
          </div>

          {/* Optional Video Thumbnail & PDF Notes */}
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#CCD0D5] px-3 py-1.5 text-[11px] font-semibold hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:hover:bg-[#242526]">
              <ImagePlus className="h-3.5 w-3.5 text-[#0866FF]" />
              {thumbnailFile ? thumbnailFile.name : 'Video Thumbnail (optional)'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setThumbnailFile(f);
                }}
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#CCD0D5] px-3 py-1.5 text-[11px] font-semibold hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:hover:bg-[#242526]">
              <FileText className="h-3.5 w-3.5 text-[#0866FF]" />
              {pdfFiles.length > 0 ? `${pdfFiles.length} PDF(s) selected` : 'Attach PDF(s)'}
              <input
                type="file"
                accept="application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) setPdfFiles(Array.from(e.target.files));
                }}
              />
            </label>
          </div>

          {/* Video File Picker */}
          <div className="space-y-2 rounded-md border border-dashed border-[#CCD0D5] bg-[#F5F6F7] p-3 dark:border-[#3A3B3C] dark:bg-[#242526]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Video className="h-4 w-4 text-[#0866FF]" />
                {videoFile ? videoFile.name : 'Choose Video File*'}
              </span>
              <label className="cursor-pointer rounded-md bg-[#0866FF] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90">
                Browse
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setVideoFile(f);
                      if (!title.trim()) {
                        setTitle(f.name.replace(/\.[^.]+$/, ''));
                      }
                      void getVideoDurationText(f).then((dur) => {
                        if (dur) setDurationText(dur);
                      });
                    }
                  }}
                />
              </label>
            </div>
            {videoFile ? (
              <p className="text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                File size: {formatFileSize(videoFile.size)} · Split into{' '}
                {Math.max(1, Math.ceil(videoFile.size / (2 * 1024 * 1024)))} resumable chunk(s)
              </p>
            ) : null}
            <input
              type="text"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="Or paste direct MP4 / HLS URL..."
              className="w-full rounded-md border border-[#CCD0D5] bg-white px-2.5 py-1.5 text-xs dark:border-[#3A3B3C] dark:bg-[#181818]"
            />
          </div>

          <button
            type="submit"
            disabled={starting}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0866FF] px-4 py-2 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {starting ? 'Initializing Resumable Upload...' : 'Start Persistent Upload'}
          </button>
        </form>

        {/* Right: Upload Progress Dashboard */}
        <div className="overflow-hidden rounded-lg border border-[#DDDFE2] bg-white lg:col-span-7 dark:border-[#272727] dark:bg-[#181818]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBEDF0] px-4 py-3 dark:border-[#272727]">
            <div>
              <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                Upload Progress Dashboard ({jobs.length})
              </h2>
              <p className="text-xs text-[#65676B] dark:text-[#AAAAAA]">
                Videos &amp; chunks are never auto-deleted on logout, refresh, or network failure.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[10.5px] font-bold text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Chunk Recovery Active
            </span>
          </div>

          {jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <AdminIllustration variant="uploads" className="mb-1 h-32 w-auto" />
              <p className="text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                No active or saved uploads
              </p>
              <p className="max-w-xs text-xs text-[#65676B] dark:text-[#AAAAAA]">
                Select a video on the left to start a resilient chunked upload that recovers automatically across sessions.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EBEDF0] dark:divide-[#272727]">
              {jobs.map((job) => (
                <div key={job.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {/* Thumbnail */}
                      <div className="flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#18181B] text-white">
                        {job.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={job.thumbnailUrl}
                            alt={job.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Video className="h-5 w-5 text-white/80" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                          {job.title}
                        </p>
                        <p className="truncate text-xs text-[#65676B] dark:text-[#AAAAAA]">
                          {job.fileName} · {job.courseTitle}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#4B4F56] tabular-nums dark:text-[#CBD5E1]">
                          <span>{job.progress}%</span>
                          <span>
                            {formatFileSize(job.uploadedBytes)} /{' '}
                            {formatFileSize(job.totalBytes)}
                          </span>
                          {job.savedPercent && job.savedPercent > 0 ? (
                            <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[10px] font-bold text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]">
                              -{job.savedPercent}% compressed
                            </span>
                          ) : null}
                          <span>
                            Chunks: {job.uploadedChunks.length}/{job.totalChunks}
                          </span>
                          {job.status === 'uploading' ? (
                            <>
                              <span>Speed: {formatSpeed(job.speedBytesPerSec)}</span>
                              <span>ETA: {formatEta(job.etaSeconds)}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">{renderStatusBadge(job.status)}</div>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#E4E6EB] dark:bg-[#2F2F2F]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        job.status === 'completed'
                          ? 'bg-[#057642]'
                          : job.status === 'failed'
                            ? 'bg-[#DC2626]'
                            : job.status === 'paused' || job.status === 'retrying'
                              ? 'bg-[#D97706]'
                              : 'bg-[#0866FF]'
                      }`}
                      style={{ width: `${Math.max(2, job.progress)}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-[11px] ${
                        job.status === 'failed'
                          ? 'font-semibold text-[#DC2626]'
                          : 'text-[#65676B] dark:text-[#AAAAAA]'
                      }`}
                    >
                      {job.error || job.statusText}
                    </span>

                    {renderJobActions(job)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}

export default function UploadsPage() {
  return (
    <Suspense>
      <UploadsPageInner />
    </Suspense>
  );
}
