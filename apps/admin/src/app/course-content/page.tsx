'use client';

import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Play,
  Plus,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import {
  ConfirmDialog,
  EmptyState,
  MetaInfoBanner,
  SkeletonGrid,
} from '@/components/ui';
import { adminApi, getAdminSignedMediaUrl, uploadMediaFile } from '@/lib/api';
import { formatFileSize, prewarmVideoCompressor } from '@/lib/media-compress';
import { useAdminStore } from '@/store/admin.store';
import { useUploadStore } from '@/store/upload.store';

interface PdfResource {
  title: string;
  fileKey: string;
  fileUrl: string;
  sizeBytes?: number;
}

interface LessonItem {
  id: string;
  title: string;
  description?: string;
  teacherName?: string;
  durationText?: string;
  fileSizeBytes?: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  videoKey?: string;
  videoUrl?: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: PdfResource[];
  order: number;
  isPublished: boolean;
}

interface ChapterItem {
  id: string;
  title: string;
  order: number;
  lessons: LessonItem[];
}

interface SectionItem {
  id: string;
  title: string;
  description?: string;
  order: number;
  chapters: ChapterItem[];
}

interface CourseOption {
  id: string;
  title: string;
  targetClass: string;
  courseType: string;
  instructorName: string;
}

function CourseContentInner() {
  const searchParams = useSearchParams();
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);
  const startCourseVideoUpload = useUploadStore((s) => s.startCourseVideoUpload);

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Section & Chapter Quick Inputs
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [chapterDrafts, setChapterDrafts] = useState<Record<string, string>>({});

  // Lesson Modal
  const [lessonModal, setLessonModal] = useState<{
    open: boolean;
    sectionId: string;
    chapterId: string;
    editingLesson?: LessonItem;
  } | null>(null);

  const [lessonForm, setLessonForm] = useState({
    title: '',
    description: '',
    teacherName: 'Pranav Sir',
    durationText: '18:00',
    videoKey: '',
    videoUrl: '',
    thumbnailKey: '',
    thumbnailUrl: '',
    pdfResources: [] as PdfResource[],
    order: 0,
    isPublished: true,
  });

  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [previewVideo, setPreviewVideo] = useState<LessonItem | null>(null);
  const [previewSigned, setPreviewSigned] = useState<{
    id: string;
    url: string;
  } | null>(null);
  const previewSignedUrl =
    previewVideo && previewSigned?.id === previewVideo.id
      ? previewSigned.url
      : '';
  const [deleteLessonTarget, setDeleteLessonTarget] = useState<LessonItem | null>(
    null,
  );
  const [deleteLessonStep, setDeleteLessonStep] = useState<1 | 2>(1);

  useEffect(() => {
    let cancelled = false;
    if (!previewVideo) {
      return;
    }
    if (previewVideo.videoUrl && !previewVideo.videoKey) {
      return;
    }
    if (previewVideo.videoKey) {
      const targetId = previewVideo.id;
      void getAdminSignedMediaUrl(previewVideo.videoKey)
        .then((url) => {
          if (!cancelled) setPreviewSigned({ id: targetId, url });
        })
        .catch(() => {
          if (!cancelled) {
            setPreviewSigned({ id: targetId, url: previewVideo.videoUrl ?? '' });
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [previewVideo]);

  useEffect(() => {
    if (!admin) return;
    adminApi
      .get('/admin/courses')
      .then((res) => {
        const list = res.data.data as CourseOption[];
        setCourses(list);
        const qId = searchParams.get('courseId');
        if (qId && list.some((c) => c.id === qId)) {
          setSelectedCourseId(qId);
        } else if (list[0]) {
          setSelectedCourseId(list[0].id);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setLoading(false);
      });
  }, [admin, searchParams]);

  const fetchHierarchy = useCallback(async (cid: string) => {
    if (!cid) return;
    try {
      const res = await adminApi.get(`/admin/courses/${cid}`);
      const payload = res.data.data as { sections: SectionItem[] };
      setSections(payload.sections);
    } catch {
      // Handled by 401 interceptor
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!admin || !selectedCourseId) return;
    const timer = window.setTimeout(() => {
      void fetchHierarchy(selectedCourseId);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, fetchHierarchy, selectedCourseId]);

  const handleAddSection = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !newSectionTitle.trim()) return;
    await adminApi.post(`/admin/courses/${selectedCourseId}/sections`, {
      title: newSectionTitle.trim(),
      order: sections.length,
    });
    setNewSectionTitle('');
    pushToast({ title: 'Section added' });
    void fetchHierarchy(selectedCourseId);
  };

  const handleDeleteSection = async (sectionId: string) => {
    await adminApi.delete(`/admin/sections/${sectionId}`);
    pushToast({ title: 'Section removed' });
    void fetchHierarchy(selectedCourseId);
  };

  const handleAddChapter = async (sectionId: string, count: number) => {
    const title = (chapterDrafts[sectionId] ?? '').trim();
    if (!title || !selectedCourseId) return;
    await adminApi.post(`/admin/sections/${sectionId}/chapters`, {
      courseId: selectedCourseId,
      title,
      order: count,
    });
    setChapterDrafts((prev) => ({ ...prev, [sectionId]: '' }));
    pushToast({ title: 'Chapter created' });
    void fetchHierarchy(selectedCourseId);
  };

  const handleDeleteChapter = async (chapterId: string) => {
    await adminApi.delete(`/admin/chapters/${chapterId}`);
    pushToast({ title: 'Chapter removed' });
    void fetchHierarchy(selectedCourseId);
  };

  const openLessonCreator = (
    sectionId: string,
    chapterId: string,
    order: number,
    lesson?: LessonItem,
  ) => {
    const activeCourse = courses.find((c) => c.id === selectedCourseId);
    if (lesson) {
      setLessonForm({
        title: lesson.title,
        description: lesson.description ?? '',
        teacherName: lesson.teacherName ?? activeCourse?.instructorName ?? 'Pranav Sir',
        durationText: lesson.durationText ?? '15:00',
        videoKey: lesson.videoKey ?? '',
        videoUrl: lesson.videoUrl ?? '',
        thumbnailKey: lesson.thumbnailKey ?? '',
        thumbnailUrl: lesson.thumbnailUrl ?? '',
        pdfResources: lesson.pdfResources ?? [],
        order: lesson.order,
        isPublished: lesson.isPublished,
      });
    } else {
      setLessonForm({
        title: '',
        description: '',
        teacherName: activeCourse?.instructorName ?? 'Pranav Sir',
        durationText: '18:00',
        videoKey: '',
        videoUrl: '',
        thumbnailKey: '',
        thumbnailUrl: '',
        pdfResources: [],
        order,
        isPublished: true,
      });
    }
    setLessonModal({ open: true, sectionId, chapterId, editingLesson: lesson });
    prewarmVideoCompressor();
  };

  const handleUploadVideoFile = (file: File) => {
    if (!lessonModal || !selectedCourseId) return;
    const activeCourse = courses.find((c) => c.id === selectedCourseId);
    const resolvedTitle =
      lessonForm.title.trim() || file.name.replace(/\.[^.]+$/, '');
    const targetCourseId = selectedCourseId;

    void startCourseVideoUpload({
      courseId: targetCourseId,
      courseTitle: activeCourse?.title || 'Course',
      sectionId: lessonModal.sectionId,
      chapterId: lessonModal.chapterId,
      order: lessonForm.order,
      editingLessonId: lessonModal.editingLesson?.id,
      title: resolvedTitle,
      teacherName:
        lessonForm.teacherName.trim() || activeCourse?.instructorName || 'Faculty',
      description: lessonForm.description.trim(),
      videoFile: file,
      thumbnailKey: lessonForm.thumbnailKey || undefined,
      thumbnailUrl: lessonForm.thumbnailUrl || undefined,
      existingPdfs: lessonForm.pdfResources,
      isPublished: lessonForm.isPublished,
      startMinimized: true,
      onComplete: () => {
        void fetchHierarchy(targetCourseId);
      },
    }).catch((err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Could not start upload.');
      pushToast({
        title: 'Could not start upload',
        description: msg,
        variant: 'error',
      });
    });

    setLessonModal(null);
    pushToast({
      title: 'Uploading video',
      description: 'Running in the background. You can continue working.',
    });
  };

  const handleUploadLessonThumb = async (file: File) => {
    setUploadProgress('Uploading thumbnail...');
    try {
      const uploaded = await uploadMediaFile(file, 'thumbnails');
      setLessonForm((prev) => ({
        ...prev,
        thumbnailKey: uploaded.fileKey,
        thumbnailUrl: uploaded.publicUrl,
      }));
      pushToast({
        title: 'Lesson thumbnail uploaded',
        description:
          uploaded.savedPercent > 0
            ? `${formatFileSize(uploaded.originalSizeBytes)} → ${formatFileSize(uploaded.sizeBytes)} (${uploaded.savedPercent}% smaller)`
            : `${file.name} (${formatFileSize(uploaded.sizeBytes)})`,
      });
    } finally {
      setUploadProgress('');
    }
  };

  const handleUploadPdfFiles = async (files: FileList) => {
    setUploadProgress('Uploading PDF resource(s)...');
    try {
      const added: PdfResource[] = [];
      for (const f of Array.from(files)) {
        const uploaded = await uploadMediaFile(f, 'pdfs');
        added.push({
          title: f.name,
          fileKey: uploaded.fileKey,
          fileUrl: uploaded.publicUrl || uploaded.fileKey,
          sizeBytes: uploaded.sizeBytes,
        });
      }
      setLessonForm((prev) => ({
        ...prev,
        pdfResources: [...prev.pdfResources, ...added],
      }));
      pushToast({
        title: `${added.length} PDF resource(s) attached`,
        description: 'Available for offline download in the student app.',
      });
    } catch {
      pushToast({ title: 'PDF upload failed', variant: 'error' });
    } finally {
      setUploadProgress('');
    }
  };

  const handleSaveLesson = async (e: FormEvent) => {
    e.preventDefault();
    if (!lessonModal || !selectedCourseId) return;
    const payload = {
      courseId: selectedCourseId,
      subjectId: lessonModal.sectionId,
      ...lessonForm,
      pdfResources: lessonForm.pdfResources.map((pdf) => ({
        ...pdf,
        fileUrl: pdf.fileUrl?.trim() || pdf.fileKey,
      })),
    };

    try {
      if (lessonModal.editingLesson) {
        await adminApi.patch(
          `/admin/lessons/${lessonModal.editingLesson.id}`,
          payload,
        );
        pushToast({ title: 'Video lesson updated' });
      } else {
        await adminApi.post(
          `/admin/chapters/${lessonModal.chapterId}/lessons`,
          payload,
        );
        pushToast({ title: 'Video lesson added to chapter' });
      }
      setLessonModal(null);
      void fetchHierarchy(selectedCourseId);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
        (err instanceof Error ? err.message : 'Could not save video lesson.');
      pushToast({
        title: 'Could not save lesson',
        description: msg,
        variant: 'error',
      });
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    await adminApi.delete(`/admin/lessons/${lessonId}`);
    pushToast({ title: 'Lesson deleted' });
    void fetchHierarchy(selectedCourseId);
  };

  const handleToggleLessonPublish = async (lesson: LessonItem) => {
    await adminApi.patch(`/admin/lessons/${lesson.id}`, {
      isPublished: !lesson.isPublished,
    });
    pushToast({
      title: !lesson.isPublished ? 'Lesson published' : 'Lesson unpublished',
    });
    void fetchHierarchy(selectedCourseId);
  };

  const handleReorderLesson = async (
    chapter: ChapterItem,
    index: number,
    direction: -1 | 1,
  ) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= chapter.lessons.length) return;
    const next = [...chapter.lessons];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(targetIdx, 0, moved);
    await adminApi.post(`/admin/chapters/${chapter.id}/lessons/reorder`, {
      lessonIds: next.map((l) => l.id),
    });
    void fetchHierarchy(selectedCourseId);
  };

  return (
    <AdminShell
      title="Course Content Builder"
      subtitle="Structured hierarchy: Course → Section → Chapter → Video Lesson → PDF Resources"
    >
      {/* Compact Meta Ads Course Picker + New Section Bar */}
      <div className="mb-3 grid gap-3 rounded-lg border border-[#DDDFE2] bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:grid-cols-2 dark:border-[#272727] dark:bg-[#181818]">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#65676B]">
            Course
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="w-full rounded-md border border-[#CCD0D5] bg-white px-3 py-1.5 text-xs font-semibold outline-none dark:border-[#2F2F2F] dark:bg-[#242526]"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.targetClass} · {c.courseType})
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={(e) => void handleAddSection(e)} className="flex items-end gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-[11px] font-semibold text-[#65676B]">
              New section
            </label>
            <input
              type="text"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="e.g. Section 2: Electrostatics"
              className="w-full rounded-md border border-[#CCD0D5] bg-transparent px-3 py-1.5 text-xs outline-none dark:border-[#2F2F2F]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-[32px] shrink-0 items-center gap-1.5 rounded-md bg-[#0A7B5C] px-3.5 text-xs font-semibold text-white hover:opacity-95"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Section
          </button>
        </form>
      </div>

      <MetaInfoBanner
        title="How Course Content Works"
        description="Add a Section → create a Chapter → click Add Video Lesson to upload videos and attach PDFs. Uploads continue in the background like YouTube."
      />

      {loading ? (
        <SkeletonGrid count={3} />
      ) : sections.length === 0 ? (
        <EmptyState
          variant="content"
          icon={<Video className="h-5 w-5" />}
          title="No sections created in this course yet"
          subtitle="Add a Section above, then create Chapters, upload Video Lectures, and attach DPP/Notes PDFs."
        />
      ) : (
        <div className="space-y-5">
          {sections.map((sec, sIdx) => (
            <div
              key={sec.id}
              className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white dark:border-[#272727] dark:bg-[#181818]"
            >
              {/* Section Header */}
              <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#272727] dark:bg-[#212121]">
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#0A66C2] dark:text-[#3EA6FF]">
                    Section {sIdx + 1}
                  </span>
                  <h3 className="text-sm font-extrabold">{sec.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSection(sec.id)}
                  className="rounded-full p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/60"
                  title="Delete Section"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Chapters inside Section */}
              <div className="space-y-4 p-5">
                {sec.chapters.map((ch, cIdx) => (
                  <div
                    key={ch.id}
                    className="overflow-hidden rounded-xl border border-[#DDDFE2] bg-white dark:border-[#272727] dark:bg-[#181818]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBEDF0] bg-[#FAFBFD] px-4 py-3 dark:border-[#272727] dark:bg-[#202124]">
                      <div>
                        <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#65676B] dark:text-[#9CA3AF]">
                          Chapter {cIdx + 1}
                        </span>
                        <h4 className="text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                          {ch.title}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openLessonCreator(sec.id, ch.id, ch.lessons.length)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 dark:bg-white dark:text-black"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Video Lesson
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteChapter(ch.id)}
                          className="rounded-lg p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/60"
                          title="Delete Chapter"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Well-Arranged Lessons Table */}
                    {ch.lessons.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-[#65676B] dark:text-[#AAAAAA]">
                        No video lessons in this chapter yet. Click &ldquo;Add Video Lesson&rdquo; to upload one.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#EBEDF0] bg-[#F5F6F7]/70 text-[11px] font-bold uppercase tracking-wide text-[#65676B] dark:border-[#272727] dark:bg-[#1E1F22] dark:text-[#9CA3AF]">
                              <th className="w-10 px-4 py-2.5 text-center">#</th>
                              <th className="px-3 py-2.5">Video Lesson</th>
                              <th className="w-24 px-3 py-2.5">Duration</th>
                              <th className="px-3 py-2.5">PDF / Notes</th>
                              <th className="w-28 px-3 py-2.5">Status</th>
                              <th className="w-36 px-4 py-2.5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBEDF0] dark:divide-[#272727]">
                            {ch.lessons.map((lesson, lIdx) => (
                              <tr
                                key={lesson.id}
                                className="transition-colors hover:bg-[#F7F9FC] dark:hover:bg-[#202124]"
                              >
                                <td className="px-4 py-3 text-center font-semibold text-[#65676B] dark:text-[#AAAAAA]">
                                  {lIdx + 1}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex min-w-0 items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => setPreviewVideo(lesson)}
                                      className="relative flex aspect-video w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#18181B] text-white"
                                      title="Preview Video"
                                    >
                                      {lesson.thumbnailUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={lesson.thumbnailUrl}
                                          alt={lesson.title}
                                          className="h-full w-full object-cover"
                                        />
                                      ) : (
                                        <Play className="h-4 w-4 fill-current" />
                                      )}
                                    </button>
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                                        {lesson.title}
                                      </p>
                                      <p className="truncate text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                                        {lesson.teacherName || 'Faculty'}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-3 py-3 font-medium text-[#4B4F56] tabular-nums dark:text-[#CBD5E1]">
                                  {lesson.durationText || '—'}
                                </td>
                                <td className="px-3 py-3">
                                  {lesson.pdfResources?.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {lesson.pdfResources.map((pdf, pIdx) => (
                                        <a
                                          key={pIdx}
                                          href={pdf.fileUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex max-w-[200px] items-center gap-1 rounded-md bg-[#E7F3FF] px-2 py-1 text-[10.5px] font-semibold text-[#0866FF] hover:underline dark:bg-[#1D2D44] dark:text-[#60A5FA]"
                                          title={pdf.title}
                                        >
                                          <FileText className="h-3 w-3 shrink-0" />
                                          <span className="truncate">{pdf.title}</span>
                                        </a>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-[#8A8D91]">
                                      None
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleToggleLessonPublish(lesson)
                                    }
                                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold transition-opacity hover:opacity-85 ${
                                      lesson.isPublished
                                        ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]'
                                        : 'bg-[#F0F2F5] text-[#65676B] dark:bg-[#272727] dark:text-[#AAAAAA]'
                                    }`}
                                  >
                                    {lesson.isPublished ? 'Published' : 'Draft'}
                                  </button>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      disabled={lIdx === 0}
                                      onClick={() =>
                                        void handleReorderLesson(ch, lIdx, -1)
                                      }
                                      className="rounded-md p-1.5 text-[#65676B] hover:bg-[#EBEDF0] disabled:opacity-30 dark:hover:bg-[#272727]"
                                      title="Move Up"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={lIdx === ch.lessons.length - 1}
                                      onClick={() =>
                                        void handleReorderLesson(ch, lIdx, 1)
                                      }
                                      className="rounded-md p-1.5 text-[#65676B] hover:bg-[#EBEDF0] disabled:opacity-30 dark:hover:bg-[#272727]"
                                      title="Move Down"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    {lesson.videoKey || lesson.videoUrl ? (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewVideo(lesson)}
                                        className="rounded-md p-1.5 text-[#0866FF] hover:bg-[#E7F3FF] dark:hover:bg-[#1D2D44]"
                                        title="Preview Video"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openLessonCreator(sec.id, ch.id, lIdx, lesson)
                                      }
                                      className="rounded-md p-1.5 text-[#4B4F56] hover:bg-[#EBEDF0] dark:text-[#AAAAAA] dark:hover:bg-[#272727]"
                                      title="Edit Lesson"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteLessonStep(1);
                                        setDeleteLessonTarget(lesson);
                                      }}
                                      className="rounded-md p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/60"
                                      title="Delete Lesson"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}

                {/* Add Chapter Inline Bar */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={chapterDrafts[sec.id] ?? ''}
                    onChange={(e) =>
                      setChapterDrafts((prev) => ({
                        ...prev,
                        [sec.id]: e.target.value,
                      }))
                    }
                    placeholder="New chapter title (e.g. Chapter 2 · Laws of Motion)..."
                    className="flex-1 rounded-md border border-[#CCD0D5] bg-transparent px-3 py-1.5 text-xs outline-none dark:border-[#2F2F2F]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleAddChapter(sec.id, sec.chapters.length)
                    }
                    className="rounded-md border border-[#CCD0D5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1]"
                  >
                    + Add Chapter
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Video Lesson Create / Edit Modal */}
      {lessonModal?.open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4">
          <form
            onSubmit={(e) => void handleSaveLesson(e)}
            className="my-8 w-full max-w-xl space-y-3.5 rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xl dark:border-[#272727] dark:bg-[#181818]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">
                {lessonModal.editingLesson
                  ? 'Edit Video Lesson & PDFs'
                  : 'Add Video Lesson & PDF Resources'}
              </h3>
              <button
                type="button"
                onClick={() => setLessonModal(null)}
                className="rounded-full p-1 text-[#6B7280]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">Video Title*</label>
              <input
                type="text"
                required
                value={lessonForm.title}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, title: e.target.value })
                }
                placeholder="Lecture 1: Vectors & Kinematics Numericals"
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3.5 py-2 text-xs dark:border-[#272727]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">Teacher Name*</label>
              <input
                type="text"
                required
                value={lessonForm.teacherName}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, teacherName: e.target.value })
                }
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3.5 py-2 text-xs dark:border-[#272727]"
              />
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Duration &amp; lesson order (#{lessonForm.order + 1}) are set automatically.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                Overview / Description
              </label>
              <textarea
                rows={2}
                value={lessonForm.description}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, description: e.target.value })
                }
                placeholder="Key concepts, formulas, and practice problems covered..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent p-3 text-xs dark:border-[#272727]"
              />
            </div>

            {/* Optional Lesson Thumbnail & Multiple PDFs */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#E5E7EB] p-3 dark:border-[#272727]">
                <p className="mb-1.5 text-xs font-bold">Lesson Thumbnail (optional)</p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E5E7EB] px-3 py-1.5 text-[11px] font-bold dark:border-[#272727]">
                  <Upload className="h-3 w-3" />
                  Choose Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadLessonThumb(f);
                    }}
                  />
                </label>
                {lessonForm.thumbnailUrl ? (
                  <p className="mt-1 truncate text-[10.5px] text-[#057642]">
                    Thumbnail attached
                  </p>
                ) : null}
              </div>

              <div className="rounded-2xl border border-[#E5E7EB] p-3 dark:border-[#272727]">
                <p className="mb-1.5 text-xs font-bold">
                  PDF Notes / DPP Upload (Multiple)
                </p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#0A66C2] px-3 py-1.5 text-[11px] font-bold text-[#0A66C2] dark:border-[#3EA6FF] dark:text-[#3EA6FF]">
                  <FileText className="h-3 w-3" />
                  Upload PDF(s)
                  <input
                    type="file"
                    accept="application/pdf"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void handleUploadPdfFiles(e.target.files);
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            {lessonForm.pdfResources.length > 0 ? (
              <div className="space-y-1.5">
                {lessonForm.pdfResources.map((pdf, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl bg-[#F3F4F6] px-3 py-1.5 text-xs dark:bg-[#272727]"
                  >
                    <a
                      href={pdf.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-semibold text-[#0A66C2] hover:underline dark:text-[#3EA6FF]"
                    >
                      {pdf.title}
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setLessonForm((prev) => ({
                          ...prev,
                          pdfResources: prev.pdfResources.filter((_, i) => i !== idx),
                        }))
                      }
                      className="ml-2 text-[#DC2626]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Recorded Video Upload (auto-starts in background & minimizes like YouTube) */}
            <div className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 dark:border-[#272727] dark:bg-[#212121]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-bold">Recorded Video Upload</span>
                  <span className="text-[11px] text-[#6B7280]">
                    Auto-minimizes &amp; publishes in the background once selected.
                  </span>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white dark:bg-white dark:text-black">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Video File
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadVideoFile(f);
                    }}
                  />
                </label>
              </div>
              <input
                type="text"
                value={lessonForm.videoUrl}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, videoUrl: e.target.value })
                }
                placeholder="Or paste Cloudflare Stream / R2 CDN video URL..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-xs dark:border-[#272727] dark:bg-[#181818]"
              />
            </div>

            {uploadProgress ? (
              <p className="text-xs font-bold text-[#0A66C2]">{uploadProgress}</p>
            ) : null}

            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={lessonForm.isPublished}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, isPublished: e.target.checked })
                }
              />
              Publish lesson immediately to enrolled students
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLessonModal(null)}
                className="rounded-full border border-[#E5E7EB] px-4 py-2 text-xs font-bold dark:border-[#272727]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(uploadProgress)}
                className="rounded-full bg-black px-6 py-2 text-xs font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black"
              >
                Save Lesson
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Inline Video Preview Modal */}
      {previewVideo ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-3xl bg-[#0F0F0F] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#272727] px-5 py-3.5">
              <div>
                <h4 className="text-sm font-bold">{previewVideo.title}</h4>
                <p className="text-[11px] text-[#AAAAAA]">
                  {previewVideo.teacherName} · {previewVideo.durationText}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewVideo(null);
                  setPreviewSigned(null);
                }}
                className="rounded-full p-1 hover:bg-[#272727]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              {previewSignedUrl || previewVideo.videoUrl ? (
                <video
                  src={previewSignedUrl || previewVideo.videoUrl}
                  controls
                  autoPlay
                  className="h-full w-full"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[#AAAAAA]">
                  No video file attached to this lesson yet.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(deleteLessonTarget)}
        title={
          deleteLessonStep === 1
            ? `Delete "${deleteLessonTarget?.title}"?`
            : `Final confirmation: Delete "${deleteLessonTarget?.title}"?`
        }
        description={
          deleteLessonStep === 1
            ? 'Step 1 of 2: Are you sure you want to delete this video lesson and its attached files?'
            : 'Step 2 of 2: This permanently deletes the video, thumbnail, and PDFs from MongoDB and Firebase Storage.'
        }
        confirmLabel={
          deleteLessonStep === 1 ? 'Yes, Continue' : 'Permanently Delete'
        }
        destructive
        onConfirm={() => {
          if (deleteLessonStep === 1) {
            setDeleteLessonStep(2);
          } else if (deleteLessonTarget) {
            const targetId = deleteLessonTarget.id;
            setDeleteLessonTarget(null);
            setDeleteLessonStep(1);
            void handleDeleteLesson(targetId);
          }
        }}
        onCancel={() => {
          setDeleteLessonStep(1);
          setDeleteLessonTarget(null);
        }}
      />
    </AdminShell>
  );
}

export default function CourseContentPage() {
  return (
    <Suspense fallback={<SkeletonGrid count={3} />}>
      <CourseContentInner />
    </Suspense>
  );
}
