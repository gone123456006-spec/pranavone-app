'use client';

import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  FileText,
  Film,
  Gauge,
  HardDrive,
  Loader2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { uploadMediaFile } from '@/lib/api';
import {
  analyzeVideoFile,
  type CompressionCodecChoice,
  type CompressionQualityMode,
  type CompressionResolutionMode,
  compressVideoWithSettings,
  type DetailedCompressedVideoResult,
  formatFileSize,
  type VideoAnalysisResult,
} from '@/lib/media-compress';
import { useAdminStore } from '@/store/admin.store';
import { formatEta, formatSpeed, useUploadStore } from '@/store/upload.store';

interface PdfResource {
  title: string;
  fileKey: string;
  fileUrl: string;
  sizeBytes?: number;
}

export interface StudioEditingLesson {
  id: string;
  title: string;
  description?: string;
  teacherName?: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: PdfResource[];
  order: number;
  isPublished: boolean;
}

interface VideoCompressionStudioProps {
  open: boolean;
  courseId: string;
  courseTitle: string;
  sectionId: string;
  chapterId: string;
  chapterTitle: string;
  defaultOrder: number;
  defaultTeacherName: string;
  editingLesson?: StudioEditingLesson;
  onClose: () => void;
  onUploaded: () => void;
}

type StudioStage = 'select' | 'compressing' | 'review' | 'uploading' | 'done';
type PreviewTab = 'split' | 'compressed' | 'original';

const QUALITY_OPTIONS: Array<{
  id: CompressionQualityMode;
  label: string;
  desc: string;
}> = [
  { id: 'high_quality', label: 'High Quality', desc: 'CRF 20 · AAC 160k' },
  { id: 'balanced', label: 'Balanced', desc: 'CRF 23 · AAC 128k' },
  { id: 'compact', label: 'Compact', desc: 'CRF 26 · AAC 96k' },
];

const RESOLUTION_OPTIONS: Array<{
  id: CompressionResolutionMode;
  label: string;
  desc: string;
}> = [
  { id: 'original', label: 'Original', desc: 'Preserve exact' },
  { id: '1080p', label: '1080p Max', desc: 'Full HD cap' },
  { id: '720p', label: '720p Max', desc: 'Fastest stream' },
];

function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function VideoCompressionStudio({
  open,
  courseId,
  courseTitle,
  sectionId,
  chapterId,
  chapterTitle,
  defaultOrder,
  defaultTeacherName,
  editingLesson,
  onClose,
  onUploaded,
}: VideoCompressionStudioProps) {
  const pushToast = useAdminStore((s) => s.pushToast);
  const jobs = useUploadStore((s) => s.jobs);
  const startCourseVideoUpload = useUploadStore((s) => s.startCourseVideoUpload);
  const requestCancelConfirm = useUploadStore((s) => s.requestCancelConfirm);
  const retryUpload = useUploadStore((s) => s.retryUpload);
  const resumeUpload = useUploadStore((s) => s.resumeUpload);
  const setMinimized = useUploadStore((s) => s.setMinimized);

  // Lesson metadata
  const [title, setTitle] = useState('');
  const [teacherName, setTeacherName] = useState(defaultTeacherName || 'Faculty');
  const [description, setDescription] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [thumbnailKey, setThumbnailKey] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [pdfResources, setPdfResources] = useState<PdfResource[]>([]);
  const [auxUploadStatus, setAuxUploadStatus] = useState('');

  // Video & compression state
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<VideoAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [qualityMode, setQualityMode] = useState<CompressionQualityMode>('balanced');
  const [resolutionMode, setResolutionMode] =
    useState<CompressionResolutionMode>('original');
  const [codec, setCodec] = useState<CompressionCodecChoice>('auto');
  const [twoPass, setTwoPass] = useState(false);

  const [stage, setStage] = useState<StudioStage>('select');
  const [compressProgress, setCompressProgress] = useState(0);
  const [compressStatus, setCompressStatus] = useState('');
  const [compressError, setCompressError] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [compressed, setCompressed] =
    useState<DetailedCompressedVideoResult | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('split');

  // Upload tracking (matches across prepId -> server jobId transition via clientUploadKey)
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeClientKey, setActiveClientKey] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview object URLs with guaranteed revocation on change/unmount
  const originalPreviewUrl = useMemo(
    () => (originalFile ? URL.createObjectURL(originalFile) : ''),
    [originalFile],
  );
  const compressedPreviewUrl = useMemo(
    () => (compressed?.file ? URL.createObjectURL(compressed.file) : ''),
    [compressed],
  );

  useEffect(() => {
    if (!originalPreviewUrl) return;
    return () => URL.revokeObjectURL(originalPreviewUrl);
  }, [originalPreviewUrl]);

  useEffect(() => {
    if (!compressedPreviewUrl) return;
    return () => URL.revokeObjectURL(compressedPreviewUrl);
  }, [compressedPreviewUrl]);

  // Reset form when studio opens for a new lesson/chapter
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setTitle(editingLesson?.title ?? '');
      setTeacherName(editingLesson?.teacherName ?? defaultTeacherName ?? 'Faculty');
      setDescription(editingLesson?.description ?? '');
      setIsPublished(editingLesson?.isPublished ?? true);
      setThumbnailKey(editingLesson?.thumbnailKey ?? '');
      setThumbnailUrl(editingLesson?.thumbnailUrl ?? '');
      setPdfResources(editingLesson?.pdfResources ?? []);
      setAuxUploadStatus('');
      setOriginalFile(null);
      setAnalysis(null);
      setAnalyzing(false);
      setQualityMode('balanced');
      setResolutionMode('original');
      setCodec('auto');
      setTwoPass(false);
      setStage('select');
      setCompressProgress(0);
      setCompressStatus('');
      setCompressError('');
      setElapsedSec(0);
      setCompressed(null);
      setPreviewTab('split');
      setActiveJobId(null);
      setActiveClientKey(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [defaultTeacherName, editingLesson, open]);

  // Clean up any active compression if unmounted
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Elapsed compression timer
  useEffect(() => {
    if (stage !== 'compressing') return;
    const resetTimer = window.setTimeout(() => setElapsedSec(0), 0);
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearTimeout(resetTimer);
      window.clearInterval(timer);
    };
  }, [stage]);

  // Track the live upload job in upload.store
  const activeUploadJob = useMemo(() => {
    if (!activeJobId && !activeClientKey) return undefined;
    return jobs.find(
      (j) =>
        (activeClientKey && j.clientUploadKey === activeClientKey) ||
        (activeJobId && j.id === activeJobId),
    );
  }, [activeClientKey, activeJobId, jobs]);

  useEffect(() => {
    if (!activeUploadJob) return;
    if (activeUploadJob.status === 'completed' && stage === 'uploading') {
      const timer = window.setTimeout(() => {
        setStage('done');
        onUploaded();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [activeUploadJob, onUploaded, stage]);

  if (!open) return null;

  const handleSelectFile = async (file: File) => {
    if (!file.type.startsWith('video/')) {
      setCompressError('Please select a valid video file (MP4, MOV, MKV, WebM).');
      return;
    }
    abortRef.current?.abort();
    setOriginalFile(file);
    setCompressed(null);
    setCompressError('');
    setStage('select');
    setActiveJobId(null);
    setActiveClientKey(null);

    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }

    setAnalyzing(true);
    try {
      const result = await analyzeVideoFile(file);
      setAnalysis(result);
    } catch {
      setAnalysis(null);
      setCompressError('Could not read video metadata. You can still try compressing.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStartCompression = async () => {
    if (!originalFile) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStage('compressing');
    setCompressProgress(0);
    setCompressStatus('Initializing compression engine...');
    setCompressError('');
    setCompressed(null);

    try {
      const result = await compressVideoWithSettings(
        originalFile,
        {
          qualityMode,
          resolutionMode,
          codec,
          twoPass,
        },
        {
          onProgress: (pct) => setCompressProgress(pct),
          onStatus: (label) => setCompressStatus(label),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      setCompressed(result);
      setStage('review');
      if (result.usedFallbackCodec) {
        pushToast({
          title: 'Compressed with H.264 High@4.1',
          description: 'Browser engine fell back from H.265 for full compatibility.',
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setStage('select');
        setCompressStatus('Compression cancelled. Original video is preserved.');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Video compression failed.';
      setCompressError(msg);
      setStage('select');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleCancelCompression = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStage('select');
    setCompressProgress(0);
    setCompressStatus('');
    pushToast({
      title: 'Compression cancelled',
      description: 'Your original video was kept untouched.',
    });
  };

  const handleRecompress = () => {
    setStage('select');
    setCompressError('');
    setCompressProgress(0);
    setCompressStatus('');
  };

  const handleUploadThumb = async (file: File) => {
    setAuxUploadStatus('Compressing thumbnail...');
    try {
      const up = await uploadMediaFile(file, 'thumbnails');
      setThumbnailKey(up.fileKey);
      setThumbnailUrl(up.publicUrl);
      pushToast({ title: 'Lesson thumbnail attached' });
    } catch {
      pushToast({ title: 'Thumbnail upload failed', variant: 'error' });
    } finally {
      setAuxUploadStatus('');
    }
  };

  const handleUploadPdfs = async (files: FileList) => {
    setAuxUploadStatus('Uploading PDF resource(s)...');
    try {
      const added: PdfResource[] = [];
      for (const f of Array.from(files)) {
        const up = await uploadMediaFile(f, 'pdfs');
        added.push({
          title: f.name,
          fileKey: up.fileKey,
          fileUrl: up.publicUrl || up.fileKey,
          sizeBytes: up.sizeBytes,
        });
      }
      setPdfResources((prev) => [...prev, ...added]);
      pushToast({ title: `${added.length} PDF(s) attached` });
    } catch {
      pushToast({ title: 'PDF upload failed', variant: 'error' });
    } finally {
      setAuxUploadStatus('');
    }
  };

  const handleUploadCompressedToCourse = async () => {
    // STRICT RULE: Never upload originalFile — only ever upload compressed.file!
    if (!compressed?.file) return;
    const resolvedTitle =
      title.trim() ||
      compressed.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const expectedKey = [
      courseId,
      editingLesson?.id || 'new',
      compressed.file.name,
      compressed.file.size,
      compressed.file.lastModified,
      resolvedTitle.trim().slice(0, 40),
    ].join('::');

    setActiveClientKey(expectedKey);
    setStage('uploading');

    try {
      const prepId = await startCourseVideoUpload({
        courseId,
        courseTitle,
        sectionId,
        chapterId,
        order: editingLesson?.order ?? defaultOrder,
        editingLessonId: editingLesson?.id,
        title: resolvedTitle,
        teacherName: teacherName.trim() || defaultTeacherName || 'Faculty',
        durationText: compressed.durationText || analysis?.durationText || '0:00',
        description: description.trim(),
        videoFile: compressed.file,
        skipCompression: true,
        originalBytes: compressed.originalBytes,
        compressionSavedBytes: compressed.savedBytes,
        compressionPercent: compressed.savedPercent,
        videoWidth: compressed.width,
        videoHeight: compressed.height,
        videoBitrateKbps: compressed.compressedBitrateKbps,
        videoCodec: compressed.codecUsed,
        videoFormat: compressed.format,
        thumbnailKey: thumbnailKey || undefined,
        thumbnailUrl: thumbnailUrl || undefined,
        existingPdfs: pdfResources,
        isPublished,
        startMinimized: false,
        onComplete: () => {
          onUploaded();
        },
      });
      setActiveJobId(prepId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start upload.';
      setCompressError(msg);
      setStage('review');
    }
  };

  const activeStepNumber =
    stage === 'select'
      ? originalFile
        ? 2
        : 1
      : stage === 'compressing'
        ? 2
        : stage === 'review'
          ? 3
          : stage === 'uploading'
            ? 4
            : 5;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-5">
      <div className="my-4 flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#DDDFE2] bg-white shadow-2xl dark:border-[#272727] dark:bg-[#181818]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#EBEDF0] bg-[#FAFBFD] px-5 py-3.5 dark:border-[#272727] dark:bg-[#202124]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#0866FF] dark:text-[#3EA6FF]" />
              <h3 className="truncate text-sm font-extrabold text-[#1C1E21] sm:text-base dark:text-[#F1F1F1]">
                Video Compression &amp; Upload Studio
              </h3>
            </div>
            <p className="truncate text-[11px] text-[#65676B] dark:text-[#9CA3AF]">
              {courseTitle} · {chapterTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (stage === 'compressing') {
                handleCancelCompression();
              } else if (stage === 'uploading') {
                setMinimized(true);
              }
              onClose();
            }}
            className="rounded-full p-1.5 text-[#65676B] hover:bg-[#EBEDF0] dark:hover:bg-[#2F2F2F]"
            aria-label="Close studio"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Workflow Stepper */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#EBEDF0] bg-white px-5 py-2.5 text-[11px] dark:border-[#272727] dark:bg-[#181818]">
          {[
            '1. Select & Analyze',
            '2. Compress',
            '3. Compare & Preview',
            '4. Upload to Course',
            '5. Published',
          ].map((label, idx) => {
            const stepNum = idx + 1;
            const isActive = activeStepNumber === stepNum;
            const isDone = activeStepNumber > stepNum;
            return (
              <div key={label} className="flex shrink-0 items-center gap-1">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold ${
                    isDone
                      ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#132A1C] dark:text-[#4ADE80]'
                      : isActive
                        ? 'bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                        : 'text-[#8A8D91]'
                  }`}
                >
                  {isDone ? <CheckCircle2 className="h-3 w-3" /> : null}
                  {label}
                </span>
                {idx < 4 ? <span className="text-[#CCD0D5]">›</span> : null}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {compressError ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1215] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 font-semibold">{compressError}</div>
            </div>
          ) : null}

          {/* STAGE: SELECT, ANALYZE & CONFIGURE */}
          {stage === 'select' ? (
            <>
              {/* Dropzone */}
              {!originalFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleSelectFile(f);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    isDragging
                      ? 'border-[#0866FF] bg-[#E7F3FF]/50 dark:bg-[#1D2D44]/40'
                      : 'border-[#CCD0D5] bg-[#FAFBFD] hover:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#202124]'
                  }`}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                    <Film className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                    Select a Lecture Video to Analyze &amp; Compress
                  </p>
                  <p className="mt-1 text-xs text-[#65676B] dark:text-[#9CA3AF]">
                    Drag &amp; drop MP4, MOV, MKV, or WebM (up to 500 MB) · Original file is never deleted
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-black px-4 py-2 text-xs font-bold text-white dark:bg-white dark:text-black">
                    <Upload className="h-3.5 w-3.5" />
                    Choose Video File
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Source Analysis Card */}
                  <div className="rounded-2xl border border-[#DDDFE2] bg-[#FAFBFD] p-4 dark:border-[#2F2F2F] dark:bg-[#202124]">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                          <Film className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                            {originalFile.name}
                          </p>
                          <p className="text-[11px] text-[#65676B] dark:text-[#9CA3AF]">
                            {analyzing ? 'Analyzing video stream...' : 'Source video analyzed'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-full border border-[#CCD0D5] bg-white px-3 py-1.5 text-[11px] font-bold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1]"
                      >
                        Change Video
                      </button>
                    </div>

                    {analyzing ? (
                      <div className="flex items-center gap-2 py-2 text-xs text-[#65676B]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#0866FF]" />
                        Reading resolution, bitrate, duration, and streaming metadata...
                      </div>
                    ) : analysis ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                          <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                            <p className="text-[10px] font-bold uppercase text-[#65676B]">Size</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {formatFileSize(analysis.fileSizeBytes)}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                            <p className="text-[10px] font-bold uppercase text-[#65676B]">Resolution</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {analysis.width > 0 ? `${analysis.width}×${analysis.height}` : 'Auto'}
                            </p>
                            <p className="text-[10px] text-[#8A8D91]">{analysis.aspectRatio}</p>
                          </div>
                          <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                            <p className="text-[10px] font-bold uppercase text-[#65676B]">Bitrate</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {analysis.estimatedBitrateKbps > 0
                                ? `${analysis.estimatedBitrateKbps.toLocaleString()} kbps`
                                : '—'}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                            <p className="text-[10px] font-bold uppercase text-[#65676B]">Duration</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {analysis.durationText}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                            <p className="text-[10px] font-bold uppercase text-[#65676B]">Format</p>
                            <p className="mt-0.5 text-sm font-extrabold">{analysis.format}</p>
                            <p className="text-[10px] font-semibold text-[#057642] dark:text-[#4ADE80]">
                              {analysis.hasFastStart ? 'Faststart' : 'Will optimize'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 rounded-xl bg-[#E7F3FF]/70 px-3 py-2 text-[11px] font-semibold text-[#0A66C2] dark:bg-[#1D2D44]/60 dark:text-[#93C5FD]">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>{analysis.recommendationReason}</span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Quality-Preserving Compression Settings */}
                  <div className="grid gap-4 rounded-2xl border border-[#DDDFE2] bg-white p-4 sm:grid-cols-2 dark:border-[#2F2F2F] dark:bg-[#181818]">
                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold">
                        <Gauge className="h-3.5 w-3.5 text-[#0866FF]" />
                        Quality Profile (CRF)
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {QUALITY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setQualityMode(opt.id)}
                            className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                              qualityMode === opt.id
                                ? 'border-[#0866FF] bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                                : 'border-[#DDDFE2] hover:bg-[#F5F6F7] dark:border-[#2F2F2F]'
                            }`}
                          >
                            <p className="text-[11px] font-bold">{opt.label}</p>
                            <p className="text-[9.5px] opacity-80">{opt.desc}</p>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold">
                        <HardDrive className="h-3.5 w-3.5 text-[#0866FF]" />
                        Resolution &amp; Aspect Ratio
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {RESOLUTION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setResolutionMode(opt.id)}
                            className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                              resolutionMode === opt.id
                                ? 'border-[#0866FF] bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                                : 'border-[#DDDFE2] hover:bg-[#F5F6F7] dark:border-[#2F2F2F]'
                            }`}
                          >
                            <p className="text-[11px] font-bold">{opt.label}</p>
                            <p className="text-[9.5px] opacity-80">{opt.desc}</p>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-extrabold">
                        Video Codec
                      </label>
                      <select
                        value={codec}
                        onChange={(e) => setCodec(e.target.value as CompressionCodecChoice)}
                        className="w-full rounded-xl border border-[#CCD0D5] bg-transparent px-3 py-2 text-xs font-semibold outline-none dark:border-[#2F2F2F] dark:bg-[#202124]"
                      >
                        <option value="auto">
                          Auto — H.264 High@4.1 (Best Compatibility)
                        </option>
                        <option value="h264">H.264 (AVC) — Universal Playback</option>
                        <option value="h265">
                          H.265 (HEVC) — Smaller Size (Auto-fallback to H.264)
                        </option>
                      </select>
                    </div>

                    <div className="flex items-center">
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#EBEDF0] bg-[#FAFBFD] p-3 text-xs dark:border-[#2F2F2F] dark:bg-[#202124]">
                        <input
                          type="checkbox"
                          checked={twoPass}
                          onChange={(e) => setTwoPass(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-bold">Two-Pass Encoding</span>
                          <span className="text-[10.5px] text-[#65676B] dark:text-[#9CA3AF]">
                            Better bitrate efficiency on complex lectures (takes ~2× longer)
                          </span>
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleSelectFile(f);
                }}
              />

              {/* Compact Lesson Details */}
              <div className="space-y-3 rounded-2xl border border-[#EBEDF0] bg-[#FAFBFD] p-4 dark:border-[#2F2F2F] dark:bg-[#202124]">
                <p className="text-xs font-extrabold">Lesson Details</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Video Title*</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Lecture 1: Introduction & Concepts"
                      className="w-full rounded-xl border border-[#CCD0D5] bg-white px-3 py-2 text-xs outline-none dark:border-[#2F2F2F] dark:bg-[#181818]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Teacher Name*</label>
                    <input
                      type="text"
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      className="w-full rounded-xl border border-[#CCD0D5] bg-white px-3 py-2 text-xs outline-none dark:border-[#2F2F2F] dark:bg-[#181818]"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Overview / key concepts covered in this lecture..."
                  className="w-full rounded-xl border border-[#CCD0D5] bg-white p-2.5 text-xs outline-none dark:border-[#2F2F2F] dark:bg-[#181818]"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#CCD0D5] bg-white px-3 py-1.5 text-[11px] font-bold dark:border-[#2F2F2F] dark:bg-[#181818]">
                    <Upload className="h-3 w-3" />
                    {thumbnailUrl ? 'Thumbnail Attached' : 'Lesson Thumbnail (Optional)'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadThumb(f);
                      }}
                    />
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#0866FF] bg-white px-3 py-1.5 text-[11px] font-bold text-[#0866FF] dark:bg-[#181818] dark:text-[#60A5FA]">
                    <FileText className="h-3 w-3" />
                    Attach PDF Notes ({pdfResources.length})
                    <input
                      type="file"
                      accept="application/pdf"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          void handleUploadPdfs(e.target.files);
                        }
                      }}
                    />
                  </label>
                  <label className="ml-auto flex items-center gap-1.5 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      checked={isPublished}
                      onChange={(e) => setIsPublished(e.target.checked)}
                    />
                    Publish immediately
                  </label>
                </div>
                {auxUploadStatus ? (
                  <p className="text-[11px] font-bold text-[#0866FF]">{auxUploadStatus}</p>
                ) : null}
              </div>
            </>
          ) : null}

          {/* STAGE: COMPRESSING */}
          {stage === 'compressing' ? (
            <div className="space-y-4 rounded-2xl border border-[#DDDFE2] bg-[#FAFBFD] p-6 text-center dark:border-[#2F2F2F] dark:bg-[#202124]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                <Loader2 className="h-7 w-7 animate-spin" />
              </div>
              <div>
                <h4 className="text-base font-extrabold">
                  Compressing Video ({compressProgress}%)
                </h4>
                <p className="mt-1 text-xs text-[#65676B] dark:text-[#9CA3AF]">
                  {compressStatus || 'Preserving resolution, aspect ratio, and audio clarity...'}
                </p>
              </div>
              <div className="mx-auto max-w-md">
                <div className="h-3 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#2F2F2F]">
                  <div
                    className="h-full rounded-full bg-[#0866FF] transition-all duration-300"
                    style={{ width: `${Math.max(3, compressProgress)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-[#65676B] tabular-nums">
                  <span>Elapsed: {formatElapsed(elapsedSec)}</span>
                  <span>
                    Source: {originalFile ? formatFileSize(originalFile.size) : '—'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-[#65676B]">
                Your original video is kept safe and will never be deleted.
              </p>
              <button
                type="button"
                onClick={handleCancelCompression}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-xs font-bold text-[#DC2626] hover:bg-[#FEF2F2] dark:bg-[#181818]"
              >
                <X className="h-3.5 w-3.5" />
                Cancel Compression
              </button>
            </div>
          ) : null}

          {/* STAGE: COMPARE BEFORE & AFTER + PREVIEW */}
          {stage === 'review' && compressed ? (
            <div className="space-y-4">
              {/* 4-Card Before & After Comparison */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#DDDFE2] bg-[#FAFBFD] p-3.5 dark:border-[#2F2F2F] dark:bg-[#202124]">
                  <p className="text-[10.5px] font-bold uppercase text-[#65676B]">
                    Original Size
                  </p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums">
                    {formatFileSize(compressed.originalBytes)}
                  </p>
                  <p className="text-[10.5px] text-[#8A8D91] tabular-nums">
                    {compressed.originalBitrateKbps.toLocaleString()} kbps
                  </p>
                </div>
                <div className="rounded-2xl border border-[#93C5FD] bg-[#E7F3FF]/60 p-3.5 dark:border-[#1D4ED8] dark:bg-[#1D2D44]/60">
                  <p className="text-[10.5px] font-bold uppercase text-[#0866FF] dark:text-[#60A5FA]">
                    Compressed Size
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-[#0866FF] tabular-nums dark:text-[#60A5FA]">
                    {formatFileSize(compressed.compressedBytes)}
                  </p>
                  <p className="text-[10.5px] text-[#0A66C2] tabular-nums dark:text-[#93C5FD]">
                    {compressed.compressedBitrateKbps.toLocaleString()} kbps
                  </p>
                </div>
                <div className="rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7]/60 p-3.5 dark:border-[#166534] dark:bg-[#132A1C]">
                  <p className="text-[10.5px] font-bold uppercase text-[#057642] dark:text-[#4ADE80]">
                    Space Saved
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-[#057642] tabular-nums dark:text-[#4ADE80]">
                    {formatFileSize(compressed.savedBytes)}
                  </p>
                  <p className="text-[10.5px] text-[#15803D] dark:text-[#86EFAC]">
                    {compressed.savedBytes > 0 ? 'Smaller download' : 'Optimized faststart'}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#DDDFE2] bg-white p-3.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                  <p className="text-[10.5px] font-bold uppercase text-[#65676B]">
                    Compression
                  </p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums">
                    {compressed.savedPercent}%
                  </p>
                  <p className="text-[10.5px] text-[#8A8D91]">
                    {compressed.width}×{compressed.height} · {compressed.codecUsed}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#EBEDF0] bg-[#FAFBFD] px-3.5 py-2 text-[11px] font-semibold dark:border-[#2F2F2F] dark:bg-[#202124]">
                <CheckCircle2 className="h-4 w-4 text-[#057642]" />
                <span>
                  Verified playable MP4 ({compressed.durationText}) ·{' '}
                  {compressed.codecUsed} ·{' '}
                  {compressed.twoPassUsed ? 'Two-pass encoded · ' : ''}
                  Faststart streaming enabled
                </span>
                {compressed.usedFallbackCodec ? (
                  <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                    Fell back to H.264
                  </span>
                ) : null}
              </div>

              {/* Previews */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold">
                    <Play className="h-3.5 w-3.5 text-[#0866FF]" />
                    Preview Before Uploading
                  </p>
                  <div className="inline-flex rounded-full border border-[#DDDFE2] bg-[#F5F6F7] p-0.5 text-[11px] font-bold dark:border-[#2F2F2F] dark:bg-[#202124]">
                    {(
                      [
                        { id: 'split', label: 'Side-by-Side' },
                        { id: 'compressed', label: 'Compressed' },
                        { id: 'original', label: 'Original' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewTab(tab.id)}
                        className={`rounded-full px-3 py-1 transition-colors ${
                          previewTab === tab.id
                            ? 'bg-white text-[#1C1E21] shadow-xs dark:bg-[#3A3B3C] dark:text-white'
                            : 'text-[#65676B]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`grid gap-3 ${previewTab === 'split' ? 'sm:grid-cols-2' : 'grid-cols-1'}`}
                >
                  {previewTab === 'split' || previewTab === 'original' ? (
                    <div className="overflow-hidden rounded-2xl border border-[#DDDFE2] bg-black dark:border-[#2F2F2F]">
                      <div className="flex items-center justify-between bg-[#18181B] px-3 py-1.5 text-[10.5px] font-bold text-[#E5E7EB]">
                        <span>Original Video</span>
                        <span className="tabular-nums">
                          {formatFileSize(compressed.originalBytes)}
                        </span>
                      </div>
                      {originalPreviewUrl ? (
                        <video
                          src={originalPreviewUrl}
                          controls
                          className="aspect-video w-full bg-black"
                        />
                      ) : null}
                    </div>
                  ) : null}

                  {previewTab === 'split' || previewTab === 'compressed' ? (
                    <div className="overflow-hidden rounded-2xl border-2 border-[#0866FF] bg-black">
                      <div className="flex items-center justify-between bg-[#0866FF] px-3 py-1.5 text-[10.5px] font-bold text-white">
                        <span>Compressed Video (Will Upload)</span>
                        <span className="tabular-nums">
                          {formatFileSize(compressed.compressedBytes)}
                        </span>
                      </div>
                      {compressedPreviewUrl ? (
                        <video
                          src={compressedPreviewUrl}
                          controls
                          className="aspect-video w-full bg-black"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {/* STAGE: UPLOADING */}
          {stage === 'uploading' ? (
            <div className="space-y-4 rounded-2xl border border-[#DDDFE2] bg-[#FAFBFD] p-6 dark:border-[#2F2F2F] dark:bg-[#202124]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                    <CloudUpload className="h-5.5 w-5.5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold">
                      Uploading Compressed Video to {courseTitle}
                    </h4>
                    <p className="text-xs text-[#65676B] dark:text-[#9CA3AF]">
                      {activeUploadJob?.statusText || 'Starting resumable chunk upload...'}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#E7F3FF] px-3 py-1 text-xs font-extrabold text-[#0866FF] tabular-nums dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                  {activeUploadJob?.progress ?? 0}%
                </span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#2F2F2F]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    activeUploadJob?.status === 'failed'
                      ? 'bg-[#DC2626]'
                      : activeUploadJob?.status === 'paused'
                        ? 'bg-[#D97706]'
                        : 'bg-[#0866FF]'
                  }`}
                  style={{ width: `${Math.max(2, activeUploadJob?.progress ?? 0)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[11px] sm:grid-cols-4">
                <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                  <p className="font-semibold text-[#65676B]">Uploaded</p>
                  <p className="font-extrabold tabular-nums">
                    {formatFileSize(activeUploadJob?.uploadedBytes ?? 0)} /{' '}
                    {formatFileSize(
                      activeUploadJob?.totalBytes ?? compressed?.compressedBytes ?? 0,
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                  <p className="font-semibold text-[#65676B]">Speed</p>
                  <p className="font-extrabold tabular-nums">
                    {formatSpeed(activeUploadJob?.speedBytesPerSec ?? 0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                  <p className="font-semibold text-[#65676B]">ETA</p>
                  <p className="font-extrabold tabular-nums">
                    {formatEta(activeUploadJob?.etaSeconds ?? null)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EBEDF0] bg-white p-2.5 dark:border-[#2F2F2F] dark:bg-[#181818]">
                  <p className="font-semibold text-[#65676B]">Chunks</p>
                  <p className="font-extrabold tabular-nums">
                    {activeUploadJob?.uploadedChunks.length ?? 0} /{' '}
                    {activeUploadJob?.totalChunks ?? 1}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-[#65676B]">
                Resumable upload stays safe across refresh, logout, and temporary network drops.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {activeUploadJob?.status === 'failed' ? (
                  <button
                    type="button"
                    onClick={() => void retryUpload(activeUploadJob.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0866FF] px-4 py-2 text-xs font-bold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Upload
                  </button>
                ) : activeUploadJob?.status === 'paused' ? (
                  <button
                    type="button"
                    onClick={() => void resumeUpload(activeUploadJob.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0866FF] px-4 py-2 text-xs font-bold text-white"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume Upload
                  </button>
                ) : null}

                {activeUploadJob ? (
                  <button
                    type="button"
                    onClick={() => requestCancelConfirm(activeUploadJob.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-xs font-bold text-[#DC2626] dark:bg-[#181818]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel Upload
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setMinimized(true);
                    onClose();
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#CCD0D5] bg-white px-4 py-2 text-xs font-bold dark:border-[#3A3B3C] dark:bg-[#181818]"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  Minimize &amp; Keep Working
                </button>
              </div>
            </div>
          ) : null}

          {/* STAGE: DONE */}
          {stage === 'done' ? (
            <div className="space-y-3 rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7]/50 p-8 text-center dark:border-[#166534] dark:bg-[#132A1C]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#057642] text-white">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h4 className="text-lg font-extrabold text-[#057642] dark:text-[#4ADE80]">
                Upload Successful!
              </h4>
              <p className="mx-auto max-w-md text-xs text-[#166534] dark:text-[#BBF7D0]">
                &ldquo;{title || compressed?.file.name}&rdquo; has been saved to cloud storage,
                registered in {courseTitle} → {chapterTitle}, and is ready for students to stream smoothly.
              </p>
              {compressed ? (
                <p className="text-xs font-bold text-[#057642] tabular-nums dark:text-[#86EFAC]">
                  {formatFileSize(compressed.originalBytes)} →{' '}
                  {formatFileSize(compressed.compressedBytes)} ({compressed.savedPercent}% smaller ·{' '}
                  {compressed.codecUsed})
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#EBEDF0] bg-[#FAFBFD] px-5 py-3.5 dark:border-[#272727] dark:bg-[#202124]">
          {stage === 'select' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#CCD0D5] bg-white px-4 py-2 text-xs font-bold dark:border-[#3A3B3C] dark:bg-[#181818]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!originalFile || analyzing || Boolean(auxUploadStatus)}
                onClick={() => void handleStartCompression()}
                className="inline-flex items-center gap-1.5 rounded-full bg-black px-5 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40 dark:bg-white dark:text-black"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Start Compression
              </button>
            </>
          ) : stage === 'review' && compressed ? (
            <>
              <button
                type="button"
                onClick={handleRecompress}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#CCD0D5] bg-white px-4 py-2 text-xs font-bold dark:border-[#3A3B3C] dark:bg-[#181818]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Recompress
              </button>
              <button
                type="button"
                onClick={() => void handleUploadCompressedToCourse()}
                className="inline-flex items-center gap-2 rounded-full bg-[#0866FF] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95"
              >
                <CloudUpload className="h-4 w-4" />
                Upload to Course ({formatFileSize(compressed.compressedBytes)})
              </button>
            </>
          ) : stage === 'done' ? (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto rounded-full bg-black px-6 py-2 text-xs font-bold text-white dark:bg-white dark:text-black"
            >
              View in Course
            </button>
          ) : (
            <p className="text-[11px] font-medium text-[#65676B]">
              {stage === 'compressing'
                ? 'Original video stays safe on your device during compression.'
                : 'Resumable upload continues safely even if you minimize or refresh.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
