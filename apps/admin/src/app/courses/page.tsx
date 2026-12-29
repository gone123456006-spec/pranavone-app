'use client';

import {
  BookOpen,
  ChevronDown,
  Eye,
  EyeOff,
  FolderTree,
  ImagePlus,
  ListVideo,
  Pencil,
  Plus,
  Radio,
  Search,
  Square,
  Trash,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import {
  ConfirmDialog,
  MetaInfoBanner,
  MetaWelcomeCard,
  SkeletonGrid,
  StudentAppCourseCard,
} from '@/components/ui';
import { adminApi, uploadMediaFile } from '@/lib/api';
import { formatFileSize } from '@/lib/media-compress';
import { useAdminStore } from '@/store/admin.store';

interface AdminCourse {
  id: string;
  title: string;
  targetClass: string;
  category: string;
  description: string;
  courseType: 'Recorded' | 'Ongoing';
  startDate?: string;
  endDate?: string;
  startedOnText?: string;
  price: number;
  isFree: boolean;
  language: string;
  instructorName: string;
  durationText: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  bannerBg?: string;
  bannerAccent?: string;
  status: 'draft' | 'published' | 'unpublished';
  lessonsCount: number;
  pdfsCount: number;
  liveSession?: {
    isLive: boolean;
    title: string;
    chapter: string;
    instructor: string;
    videoUrl?: string;
  };
}

const DEFAULT_FORM = {
  title: '',
  targetClass: 'Class 11',
  category: 'Physics',
  description: '',
  courseType: 'Recorded' as 'Recorded' | 'Ongoing',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  price: 3499,
  isFree: false,
  language: 'Hinglish',
  instructorName: 'Pranav Sir',
  durationText: '15h',
  thumbnailKey: '',
  thumbnailUrl: '',
  bannerBg: '#FFF4E6',
  bannerAccent: '#C2410C',
  status: 'published' as 'draft' | 'published' | 'unpublished',
};

export default function CoursesManagementPage() {
  const router = useRouter();
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminCourse | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [liveModalCourse, setLiveModalCourse] = useState<AdminCourse | null>(null);
  const [liveTitle, setLiveTitle] = useState('');
  const [liveChapter, setLiveChapter] = useState('');
  const [liveVideoUrl, setLiveVideoUrl] = useState('');

  // Quick Upload Video to Course modal
  const [videoModalCourse, setVideoModalCourse] = useState<AdminCourse | null>(null);
  const [videoForm, setVideoForm] = useState({
    title: '',
    description: '',
    teacherName: '',
    durationText: '15:00',
    videoKey: '',
    videoUrl: '',
    thumbnailKey: '',
    thumbnailUrl: '',
    pdfResources: [] as Array<{
      title: string;
      fileKey: string;
      fileUrl: string;
      sizeBytes?: number;
    }>,
    isPublished: true,
  });
  const [videoUploadPct, setVideoUploadPct] = useState<number | null>(null);
  const [videoUploadStatus, setVideoUploadStatus] = useState<string>('');
  const [videoThumbUploading, setVideoThumbUploading] = useState(false);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [savingVideo, setSavingVideo] = useState(false);

  const fetchCourses = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/courses');
      setCourses(res.data.data as AdminCourse[]);
    } catch {
      // Handled by 401 interceptor
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void fetchCourses();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, fetchCourses]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      ...DEFAULT_FORM,
      instructorName: admin?.name || 'Instructor',
    });
    setModalOpen(true);
  };

  const openEditModal = (course: AdminCourse) => {
    setEditingId(course.id);
    setForm({
      title: course.title,
      targetClass: course.targetClass,
      category: course.category || 'Physics',
      description: course.description || '',
      courseType: course.courseType,
      startDate: course.startDate ? course.startDate.slice(0, 10) : '',
      endDate: course.endDate ? course.endDate.slice(0, 10) : '',
      price: course.price,
      isFree: course.isFree,
      language: course.language,
      instructorName: course.instructorName || 'Pranavone Faculty',
      durationText: course.durationText || '12h',
      thumbnailKey: course.thumbnailKey ?? '',
      thumbnailUrl: course.thumbnailUrl ?? '',
      bannerBg: course.bannerBg ?? '#FFF4E6',
      bannerAccent: course.bannerAccent ?? '#C2410C',
      status: course.status,
    });
    setModalOpen(true);
  };

  const handleThumbUpload = async (file: File) => {
    setUploadingThumb(true);
    try {
      const uploaded = await uploadMediaFile(file, 'thumbnails');
      setForm((prev) => ({
        ...prev,
        thumbnailKey: uploaded.fileKey,
        thumbnailUrl: uploaded.publicUrl,
      }));
      pushToast({
        title: 'Thumbnail uploaded',
        description:
          uploaded.savedPercent > 0
            ? `${formatFileSize(uploaded.originalSizeBytes)} → ${formatFileSize(uploaded.sizeBytes)} (${uploaded.savedPercent}% smaller)`
            : `${file.name} (${formatFileSize(uploaded.sizeBytes)})`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Please try again.');
      pushToast({
        title: 'Thumbnail upload failed',
        description: msg,
        variant: 'error',
      });
    } finally {
      setUploadingThumb(false);
    }
  };

  const openVideoUploadModal = (course: AdminCourse) => {
    setVideoModalCourse(course);
    setVideoForm({
      title: '',
      description: '',
      teacherName: course.instructorName || admin?.name || 'Faculty',
      durationText: '15:00',
      videoKey: '',
      videoUrl: '',
      thumbnailKey: '',
      thumbnailUrl: '',
      pdfResources: [],
      isPublished: true,
    });
    setVideoUploadPct(null);
  };

  const handleQuickVideoFile = async (file: File) => {
    setVideoUploadPct(0);
    setVideoUploadStatus('Uploading video...');
    try {
      const uploaded = await uploadMediaFile(
        file,
        'videos',
        (pct) => {
          setVideoUploadPct(pct);
          setVideoUploadStatus(`Uploading video (${pct}%)...`);
        },
        (status) => setVideoUploadStatus(status),
      );
      setVideoForm((prev) => ({
        ...prev,
        videoKey: uploaded.fileKey,
        videoUrl: uploaded.publicUrl,
        title: prev.title || file.name.replace(/\.[^.]+$/, ''),
      }));
      pushToast({
        title: 'Video uploaded',
        description: `${file.name} (${formatFileSize(uploaded.sizeBytes)})`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Please try again.');
      pushToast({
        title: 'Video upload failed',
        description: msg,
        variant: 'error',
      });
    } finally {
      setVideoUploadPct(null);
      setVideoUploadStatus('');
    }
  };

  const handleQuickVideoThumb = async (file: File) => {
    setVideoThumbUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, 'thumbnails');
      setVideoForm((prev) => ({
        ...prev,
        thumbnailKey: uploaded.fileKey,
        thumbnailUrl: uploaded.publicUrl,
      }));
      pushToast({
        title: 'Video thumbnail uploaded',
        description:
          uploaded.savedPercent > 0
            ? `${formatFileSize(uploaded.originalSizeBytes)} → ${formatFileSize(uploaded.sizeBytes)} (${uploaded.savedPercent}% smaller)`
            : `${file.name} (${formatFileSize(uploaded.sizeBytes)})`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Please try again.');
      pushToast({ title: 'Thumbnail upload failed', description: msg, variant: 'error' });
    } finally {
      setVideoThumbUploading(false);
    }
  };

  const handleQuickPdfFile = async (files: FileList) => {
    setPdfUploading(true);
    try {
      const added: Array<{
        title: string;
        fileKey: string;
        fileUrl: string;
        sizeBytes?: number;
      }> = [];
      for (const f of Array.from(files)) {
        const uploaded = await uploadMediaFile(f, 'pdfs');
        added.push({
          title: f.name,
          fileKey: uploaded.fileKey,
          fileUrl: uploaded.publicUrl || uploaded.fileKey,
          sizeBytes: uploaded.sizeBytes,
        });
      }
      setVideoForm((prev) => ({
        ...prev,
        pdfResources: [...prev.pdfResources, ...added],
      }));
      pushToast({ title: `${added.length} PDF(s) attached` });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Please try again.');
      pushToast({ title: 'PDF upload failed', description: msg, variant: 'error' });
    } finally {
      setPdfUploading(false);
    }
  };

  const handleSaveQuickVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoModalCourse || !videoForm.title.trim()) return;
    if (!videoForm.videoKey && !videoForm.videoUrl.trim()) {
      pushToast({
        title: 'Please upload a video file or paste a video URL',
        variant: 'error',
      });
      return;
    }
    setSavingVideo(true);
    try {
      const detailRes = await adminApi.get(`/admin/courses/${videoModalCourse.id}`);
      const detail = detailRes.data.data as {
        sections?: Array<{
          id: string;
          chapters?: Array<{ id: string; lessons?: Array<{ id: string }> }>;
        }>;
      };
      let sectionId = detail.sections?.[0]?.id;
      let chapterId = detail.sections?.[0]?.chapters?.[0]?.id;
      let lessonOrder = detail.sections?.[0]?.chapters?.[0]?.lessons?.length ?? 0;

      if (!sectionId) {
        const secRes = await adminApi.post(
          `/admin/courses/${videoModalCourse.id}/sections`,
          { title: 'Section 1: Video Lectures', order: 0 },
        );
        sectionId = (secRes.data.data as { id: string }).id;
        chapterId = undefined;
        lessonOrder = 0;
      }
      if (!chapterId) {
        const chRes = await adminApi.post(`/admin/sections/${sectionId}/chapters`, {
          courseId: videoModalCourse.id,
          title: 'Chapter 1: All Lessons',
          order: 0,
        });
        chapterId = (chRes.data.data as { id: string }).id;
        lessonOrder = 0;
      }

      await adminApi.post(`/admin/chapters/${chapterId}/lessons`, {
        courseId: videoModalCourse.id,
        subjectId: sectionId,
        title: videoForm.title.trim(),
        description: videoForm.description.trim(),
        teacherName: videoForm.teacherName.trim() || 'Faculty',
        durationText: videoForm.durationText.trim() || '15:00',
        videoKey: videoForm.videoKey || undefined,
        videoUrl: videoForm.videoUrl.trim() || undefined,
        thumbnailKey: videoForm.thumbnailKey || undefined,
        thumbnailUrl: videoForm.thumbnailUrl || undefined,
        pdfResources: videoForm.pdfResources,
        order: lessonOrder,
        isPublished: videoForm.isPublished,
      });

      pushToast({
        title: 'Video added to course',
        description: `"${videoForm.title.trim()}" is synced to the student app.`,
      });
      setVideoModalCourse(null);
      void fetchCourses();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Could not save video lesson.');
      pushToast({
        title: 'Could not save video',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSavingVideo(false);
    }
  };

  const handleSaveCourse = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price) || 0,
      };
      if (editingId) {
        await adminApi.patch(`/admin/courses/${editingId}`, payload);
        pushToast({
          title: 'Course updated',
          description: 'Changes synced with student mobile app.',
        });
      } else {
        const res = await adminApi.post('/admin/courses', payload);
        const created = res.data.data as { id: string; title: string };
        pushToast({
          title: 'Course created',
          description: `"${created.title}" is ready. Add sections and lessons next.`,
        });
      }
      setModalOpen(false);
      void fetchCourses();
    } catch {
      pushToast({
        title: 'Could not save course',
        description: 'Please verify all fields.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusToggle = async (course: AdminCourse) => {
    const nextStatus = course.status === 'published' ? 'unpublished' : 'published';
    await adminApi.patch(`/admin/courses/${course.id}`, { status: nextStatus });
    pushToast({
      title: nextStatus === 'published' ? 'Course published' : 'Course unpublished',
      description:
        nextStatus === 'published'
          ? 'Now visible in the student mobile app.'
          : 'Hidden from student catalog.',
    });
    void fetchCourses();
  };

  const handleDeleteCourse = async () => {
    if (!deleteTarget) return;
    await adminApi.delete(`/admin/courses/${deleteTarget.id}`);
    pushToast({
      title: 'Course deleted',
      description: `${deleteTarget.title} and its lessons were removed.`,
    });
    setDeleteTarget(null);
    void fetchCourses();
  };

  const handleStartLive = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveModalCourse) return;
    await adminApi.post(`/admin/courses/${liveModalCourse.id}/live`, {
      action: 'start',
      title: liveTitle || `Live Class: ${liveModalCourse.title}`,
      chapter: liveChapter || 'Live Doubt & Concept Session',
      instructor: liveModalCourse.instructorName,
      videoUrl: liveVideoUrl.trim(),
    });
    pushToast({
      title: 'Live class started!',
      description: 'Students now see the red LIVE badge and can join with Live Chat.',
    });
    setLiveModalCourse(null);
    void fetchCourses();
  };

  const handleEndLiveAndSave = async (course: AdminCourse) => {
    await adminApi.post(`/admin/courses/${course.id}/live`, {
      action: 'end',
      saveRecording: true,
    });
    pushToast({
      title: 'Live class ended & saved as Recorded',
      description: `Recording added to ${course.title} lecture list.`,
    });
    void fetchCourses();
  };

  const filtered = courses.filter((c) => {
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.targetClass.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q);
    return matchStatus && matchQ;
  });

  return (
    <AdminShell
      title="Courses"
      actions={
        <button
          type="button"
          onClick={openCreateModal}
          title="Create Course"
          aria-label="Create Course"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0866FF] px-3 text-xs font-bold text-white transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Create</span>
        </button>
      }
    >
      {/* Compact Meta Ads Search + Status Tabs */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDDFE2] bg-white p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-[#272727] dark:bg-[#181818]">
        <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-md border border-[#CCD0D5] bg-white px-2.5 py-1.5 dark:border-[#2F2F2F] dark:bg-[#242526]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[#65676B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses..."
            className="w-full min-w-0 bg-transparent text-xs outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'published', 'draft', 'unpublished'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                statusFilter === st
                  ? 'border-[#0866FF] bg-[#E7F3FF] text-[#0866FF] dark:border-[#60A5FA] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                  : 'border-[#DDDFE2] bg-white text-[#65676B] hover:bg-[#F5F6F7] dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#AAAAAA]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <MetaInfoBanner
        title={admin?.adminRole === 'teacher' ? 'Welcome to Teacher Studio' : 'Course Management Hub'}
        description="Create courses, attach PDF notes, host live classes, and upload videos that compress automatically in the background."
        actionLabel="Open Uploads Queue"
        onAction={() => router.push('/uploads')}
      />

      {loading ? (
        <SkeletonGrid count={3} />
      ) : filtered.length === 0 ? (
        <MetaWelcomeCard
          variant="welcome"
          title="Welcome to Pranavone Courses"
          subtitle="Bring your teaching ideas to life and publish courses directly to the student mobile app."
          bullets={[
            {
              icon: <BookOpen className="h-4 w-4" />,
              text: 'Create courses with a live preview of the exact student app card.',
            },
            {
              icon: <Video className="h-4 w-4" />,
              text: 'Upload recorded videos in the background with automatic compression & duration.',
            },
            {
              icon: <FolderTree className="h-4 w-4" />,
              text: 'Organize lessons cleanly into sections, chapters, and PDF notes.',
            },
            {
              icon: <Radio className="h-4 w-4" />,
              text: 'Start live classes anytime and auto-save recordings when finished.',
            },
          ]}
          primaryAction={
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-lg bg-[#0866FF] px-4 py-2 text-xs font-bold text-white hover:opacity-95"
            >
              + Create Course
            </button>
          }
          secondaryAction={
            <button
              type="button"
              onClick={() => router.push('/uploads')}
              className="rounded-lg border border-[#CCD0D5] bg-white px-4 py-2 text-xs font-semibold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1]"
            >
              Uploads Manager
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((course) => (
            <div key={course.id} className="flex flex-col gap-2.5">
              {/* Exact Student App Course Card */}
              <StudentAppCourseCard
                title={course.title}
                targetClass={course.targetClass}
                category={course.category}
                language={course.language}
                courseType={course.courseType}
                startedOnText={course.startedOnText ?? "Dec'26"}
                price={course.price}
                isFree={course.isFree}
                instructorName={course.instructorName}
                durationText={course.durationText}
                lessonsCount={course.lessonsCount}
                thumbnailUrl={course.thumbnailUrl}
                bannerBg={course.bannerBg}
                bannerAccent={course.bannerAccent}
                isLive={Boolean(course.liveSession?.isLive)}
                actionLabel="Watch Videos"
                onAction={() =>
                  router.push(`/course-content?courseId=${course.id}`)
                }
              />

              {/* Compact Meta-style Icon Action Bar under each card */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DDDFE2] bg-white px-3 py-2 text-xs dark:border-[#272727] dark:bg-[#181818]">
                <span
                  className={`truncate rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase ${
                    course.status === 'published'
                      ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]'
                      : course.status === 'draft'
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#F0F2F5] text-[#65676B] dark:bg-[#272727]'
                  }`}
                >
                  {course.status} · {course.lessonsCount}V · {course.pdfsCount}P
                </span>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/course-content?courseId=${course.id}`)
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F0F2F5] text-[#1C1E21] transition-colors hover:bg-[#E4E6EB] dark:bg-[#272727] dark:text-[#F1F1F1]"
                    title="Manage Videos & Lessons"
                    aria-label="Course Content"
                  >
                    <ListVideo className="h-4 w-4" />
                  </button>

                  {course.liveSession?.isLive ? (
                    <button
                      type="button"
                      onClick={() => void handleEndLiveAndSave(course)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626] transition-colors hover:bg-[#FECACA]"
                      title="End Live & Save Recording"
                      aria-label="End Live"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setLiveModalCourse(course);
                        setLiveTitle(`Live Class: ${course.title}`);
                        setLiveChapter('Live Interactive Classroom');
                        setLiveVideoUrl('');
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FEE2E2]/70 text-[#DC2626] transition-colors hover:bg-[#FEE2E2]"
                      title="Go Live"
                      aria-label="Go Live"
                    >
                      <Radio className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleQuickStatusToggle(course)}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                      course.status === 'published'
                        ? 'bg-[#E7F3FF] text-[#0866FF] hover:bg-[#DBEAFE] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                        : 'bg-[#F0F2F5] text-[#65676B] hover:bg-[#E4E6EB] dark:bg-[#272727] dark:text-[#AAAAAA]'
                    }`}
                    title={
                      course.status === 'published'
                        ? 'Published (click to hide)'
                        : 'Hidden (click to publish)'
                    }
                    aria-label={
                      course.status === 'published' ? 'Unpublish' : 'Publish'
                    }
                  >
                    {course.status === 'published' ? (
                      <Eye className="h-4 w-4" />
                    ) : (
                      <EyeOff className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(course)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F0F2F5] text-[#4B4F56] transition-colors hover:bg-[#E4E6EB] dark:bg-[#272727] dark:text-[#CCCCCC]"
                    title="Edit Course"
                    aria-label="Edit Course"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteStep(1);
                      setDeleteTarget(course);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FEE2E2]/60 text-[#DC2626] transition-colors hover:bg-[#FEE2E2]"
                    title="Delete Course"
                    aria-label="Delete Course"
                  >
                    <Trash className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Structured Meta-Style Create / Edit Course Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5">
          <form
            onSubmit={(e) => void handleSaveCourse(e)}
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DDDFE2] bg-white shadow-2xl dark:border-[#272727] dark:bg-[#181818]"
          >
            {/* Full-Width Modal Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-[#EBEDF0] px-5 py-3.5 dark:border-[#272727]">
              <h2 className="text-base font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
                {editingId ? 'Edit Course' : 'Create Course'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#65676B] transition-colors hover:bg-[#F0F2F5] dark:text-[#AAAAAA] dark:hover:bg-[#272727]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body: Grouped Form Left + Sticky Preview Right */}
            <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-12">
              <div className="space-y-4 p-5 lg:col-span-7">
                {/* Group 1: Basic Details */}
                <div className="space-y-3 rounded-xl border border-[#EBEDF0] bg-[#FAFBFD] p-4 dark:border-[#272727] dark:bg-[#202124]">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#AAAAAA]">
                    Basic Details
                  </p>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                      Course Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="e.g. Fighter NEET 2027 Complete Batch"
                      className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Class *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.targetClass}
                        onChange={(e) =>
                          setForm({ ...form, targetClass: e.target.value })
                        }
                        placeholder="Class 11 / Class 12 / Dropper"
                        className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Subject
                      </label>
                      <div className="relative">
                        <select
                          value={form.category}
                          onChange={(e) =>
                            setForm({ ...form, category: e.target.value })
                          }
                          className="w-full appearance-none rounded-lg border border-[#D1D5DB] bg-white py-2 pl-3 pr-8 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                        >
                          <option value="Physics">Physics</option>
                          <option value="Mathematics">Mathematics</option>
                          <option value="Chemistry">Chemistry</option>
                          <option value="Biology">Biology</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65676B]" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                      placeholder="Syllabus, live classes, notes..."
                      className="w-full resize-none rounded-lg border border-[#D1D5DB] bg-white p-2.5 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                    />
                  </div>
                </div>

                {/* Group 2: Format & Schedule */}
                <div className="space-y-3 rounded-xl border border-[#EBEDF0] bg-[#FAFBFD] p-4 dark:border-[#272727] dark:bg-[#202124]">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#AAAAAA]">
                    Format &amp; Schedule
                  </p>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Type
                      </label>
                      <div className="grid grid-cols-2 rounded-lg border border-[#D1D5DB] bg-white p-0.5 dark:border-[#3A3B3C] dark:bg-[#181818]">
                        {(['Recorded', 'Ongoing'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setForm({ ...form, courseType: t })}
                            className={`rounded-md py-1.5 text-[11px] font-bold transition-colors ${
                              form.courseType === t
                                ? 'bg-[#0866FF] text-white'
                                : 'text-[#65676B] hover:text-[#1C1E21] dark:text-[#AAAAAA]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Language
                      </label>
                      <div className="relative">
                        <select
                          value={form.language}
                          onChange={(e) =>
                            setForm({ ...form, language: e.target.value })
                          }
                          className="w-full appearance-none rounded-lg border border-[#D1D5DB] bg-white py-2 pl-3 pr-8 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                        >
                          <option value="Hinglish">Hinglish</option>
                          <option value="English">English</option>
                          <option value="Hindi">Hindi</option>
                          <option value="Marathi">Marathi</option>
                          <option value="Tamil">Tamil</option>
                          <option value="Telugu">Telugu</option>
                          <option value="Bengali">Bengali</option>
                          <option value="Gujarati">Gujarati</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65676B]" />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Status
                      </label>
                      <div className="relative">
                        <select
                          value={form.status}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              status: e.target.value as
                                | 'draft'
                                | 'published'
                                | 'unpublished',
                            })
                          }
                          className="w-full appearance-none rounded-lg border border-[#D1D5DB] bg-white py-2 pl-3 pr-8 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                        >
                          <option value="published">Published</option>
                          <option value="draft">Draft</option>
                          <option value="unpublished">Unpublished</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65676B]" />
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm({ ...form, startDate: e.target.value })
                        }
                        className="min-w-0 w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        End Date
                      </label>
                      <input
                        type="date"
                        value={form.endDate}
                        onChange={(e) =>
                          setForm({ ...form, endDate: e.target.value })
                        }
                        className="min-w-0 w-full rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Duration
                      </label>
                      <input
                        type="text"
                        value={form.durationText}
                        onChange={(e) =>
                          setForm({ ...form, durationText: e.target.value })
                        }
                        placeholder="15h"
                        className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>
                  </div>
                </div>

                {/* Group 3: Pricing, Teacher & Thumbnail */}
                <div className="space-y-3 rounded-xl border border-[#EBEDF0] bg-[#FAFBFD] p-4 dark:border-[#272727] dark:bg-[#202124]">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#AAAAAA]">
                      Pricing &amp; Media
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                      <span>Free Course</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={form.isFree}
                        onClick={() =>
                          setForm({ ...form, isFree: !form.isFree })
                        }
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          form.isFree ? 'bg-[#057642]' : 'bg-[#D1D5DB] dark:bg-[#3A3B3C]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            form.isFree ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={form.price}
                        onChange={(e) =>
                          setForm({ ...form, price: Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        Teacher
                      </label>
                      <input
                        type="text"
                        value={form.instructorName}
                        onChange={(e) =>
                          setForm({ ...form, instructorName: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none focus:border-[#0866FF] dark:border-[#3A3B3C] dark:bg-[#181818]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                      Thumbnail (16:9)
                    </label>
                    {form.thumbnailUrl ? (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-[#D1D5DB] bg-white p-2 dark:border-[#3A3B3C] dark:bg-[#181818]">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={form.thumbnailUrl}
                            alt="Thumbnail"
                            className="h-11 w-20 shrink-0 rounded-md object-cover"
                          />
                          <span className="truncate text-xs font-semibold text-[#057642]">
                            Uploaded
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <label className="cursor-pointer rounded-md bg-[#F0F2F5] px-2.5 py-1.5 text-[11px] font-bold hover:bg-[#E4E6EB] dark:bg-[#272727]">
                            Replace
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleThumbUpload(f);
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                thumbnailUrl: '',
                                thumbnailKey: '',
                              })
                            }
                            title="Remove"
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#FEE2E2] text-[#DC2626]"
                          >
                            <Trash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D1D5DB] bg-white py-3.5 text-xs font-bold text-[#0866FF] transition-colors hover:bg-[#E7F3FF]/40 dark:border-[#3A3B3C] dark:bg-[#181818] dark:text-[#60A5FA]">
                        <ImagePlus className="h-4 w-4" />
                        <span>
                          {uploadingThumb ? 'Uploading...' : 'Upload Thumbnail'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleThumbUpload(f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Live Card Preview */}
              <div className="flex flex-col items-center justify-center border-t border-[#EBEDF0] bg-[#F0F2F5] p-5 lg:col-span-5 lg:border-l lg:border-t-0 dark:border-[#272727] dark:bg-[#121212]">
                <div className="w-full max-w-sm">
                  <p className="mb-3 text-center text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#AAAAAA]">
                    App Card Preview
                  </p>
                  <StudentAppCourseCard
                    title={form.title || 'Course Title'}
                    targetClass={form.targetClass}
                    category={form.category}
                    language={form.language}
                    courseType={form.courseType}
                    startedOnText={
                      form.startDate
                        ? new Date(form.startDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: '2-digit',
                          })
                        : "Dec'26"
                    }
                    price={Number(form.price) || 0}
                    isFree={form.isFree}
                    instructorName={form.instructorName}
                    durationText={form.durationText}
                    thumbnailUrl={form.thumbnailUrl}
                    bannerBg={form.bannerBg}
                    bannerAccent={form.bannerAccent}
                  />
                </div>
              </div>
            </div>

            {/* Full-Width Sticky Modal Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[#EBEDF0] bg-white px-5 py-3.5 dark:border-[#272727] dark:bg-[#181818]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[#DDDFE2] px-4 py-2 text-xs font-bold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:text-[#F1F1F1] dark:hover:bg-[#272727]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploadingThumb}
                className="rounded-lg bg-[#0866FF] px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Create Course'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Start Live Class Modal */}
      {liveModalCourse ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={(e) => void handleStartLive(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]"
          >
            <h3 className="text-base font-extrabold">
              Start Live Class · {liveModalCourse.title}
            </h3>
            <div>
              <label className="mb-1 block text-xs font-bold">Live Session Title</label>
              <input
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Chapter / Topic</label>
              <input
                type="text"
                required
                value={liveChapter}
                onChange={(e) => setLiveChapter(e.target.value)}
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                HLS / Stream Video URL (optional)
              </label>
              <input
                type="url"
                value={liveVideoUrl}
                onChange={(e) => setLiveVideoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLiveModalCourse(null)}
                className="rounded-full border border-[#E5E7EB] px-4 py-2 text-xs font-bold dark:border-[#272727]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#DC2626] px-5 py-2 text-xs font-bold text-white"
              >
                Go Live Now
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Quick Upload Video to Course Modal */}
      {videoModalCourse ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={(e) => void handleSaveQuickVideo(e)}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-[#DDDFE2] bg-white p-5 shadow-2xl dark:border-[#272727] dark:bg-[#181818]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                  Upload Video to Course
                </h3>
                <p className="truncate text-xs text-[#65676B] dark:text-[#AAAAAA]">
                  {videoModalCourse.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVideoModalCourse(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-[#F0F2F5] dark:hover:bg-[#272727]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">Video Title*</label>
              <input
                type="text"
                required
                value={videoForm.title}
                onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })}
                placeholder="e.g. Lecture 1: Introduction & Basics"
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs outline-none focus:border-black dark:border-[#272727] dark:focus:border-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Teacher Name</label>
                <input
                  type="text"
                  value={videoForm.teacherName}
                  onChange={(e) =>
                    setVideoForm({ ...videoForm, teacherName: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs outline-none dark:border-[#272727]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Duration</label>
                <input
                  type="text"
                  value={videoForm.durationText}
                  onChange={(e) =>
                    setVideoForm({ ...videoForm, durationText: e.target.value })
                  }
                  placeholder="24:15"
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs outline-none dark:border-[#272727]"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 dark:border-[#272727] dark:bg-[#212121]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold">Video File (Firebase Storage)</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white dark:bg-white dark:text-black">
                  <Upload className="h-3.5 w-3.5" />
                  {videoUploadPct !== null ? videoUploadStatus || `Uploading ${videoUploadPct}%` : 'Choose Video'}
                  <input
                    type="file"
                    accept="video/*"
                    disabled={videoUploadPct !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleQuickVideoFile(f);
                    }}
                  />
                </label>
              </div>
              {videoForm.videoKey ? (
                <p className="text-[11px] font-semibold text-[#057642]">
                  Video file uploaded and ready to save.
                </p>
              ) : null}
              <input
                type="text"
                value={videoForm.videoUrl}
                onChange={(e) => setVideoForm({ ...videoForm, videoUrl: e.target.value })}
                placeholder="Or paste direct video URL..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-xs outline-none dark:border-[#272727] dark:bg-[#181818]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">Description (optional)</label>
              <textarea
                rows={2}
                value={videoForm.description}
                onChange={(e) =>
                  setVideoForm({ ...videoForm, description: e.target.value })
                }
                placeholder="Topics covered in this video..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent p-2.5 text-xs outline-none dark:border-[#272727]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E5E7EB] px-3 py-1.5 text-[11px] font-bold hover:bg-[#F3F4F6] dark:border-[#272727] dark:hover:bg-[#272727]">
                <ImagePlus className="h-3.5 w-3.5" />
                {videoThumbUploading ? 'Uploading...' : 'Video Thumbnail (optional)'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={videoThumbUploading}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleQuickVideoThumb(f);
                  }}
                />
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#0A66C2] px-3 py-1.5 text-[11px] font-bold text-[#0A66C2] dark:border-[#3EA6FF] dark:text-[#3EA6FF]">
                <Upload className="h-3 w-3" />
                {pdfUploading ? 'Uploading PDF...' : 'Attach PDF Notes'}
                <input
                  type="file"
                  accept="application/pdf"
                  multiple
                  disabled={pdfUploading}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void handleQuickPdfFile(e.target.files);
                  }}
                />
              </label>
            </div>
            {(videoForm.thumbnailUrl || videoForm.pdfResources.length > 0) ? (
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#057642]">
                {videoForm.thumbnailUrl ? <span>Video thumbnail attached</span> : null}
                {videoForm.pdfResources.length > 0 ? (
                  <span>{videoForm.pdfResources.length} PDF(s) attached</span>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVideoModalCourse(null)}
                className="rounded-full border border-[#E5E7EB] px-4 py-2 text-xs font-bold dark:border-[#272727]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVideo || videoUploadPct !== null || pdfUploading}
                className="rounded-full bg-black px-5 py-2 text-xs font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {savingVideo ? 'Saving...' : 'Save Video'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteStep === 1
            ? `Delete "${deleteTarget?.title}"?`
            : `Final confirmation: Delete "${deleteTarget?.title}"?`
        }
        description={
          deleteStep === 1
            ? 'Step 1 of 2: Are you sure you want to delete this course? All sections, chapters, videos, thumbnails, and PDFs will be removed.'
            : 'Step 2 of 2: This action cannot be undone. All course records and uploaded files will be permanently deleted from MongoDB and Firebase Storage to free up space.'
        }
        confirmLabel={deleteStep === 1 ? 'Yes, Continue' : 'Permanently Delete'}
        destructive
        onConfirm={() => {
          if (deleteStep === 1) {
            setDeleteStep(2);
          } else {
            void handleDeleteCourse().finally(() => setDeleteStep(1));
          }
        }}
        onCancel={() => {
          setDeleteStep(1);
          setDeleteTarget(null);
        }}
      />
    </AdminShell>
  );
}
