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
import { EmptyState, SkeletonGrid } from '@/components/ui';
import { adminApi, getAdminSignedMediaUrl, uploadMediaFile } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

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
  const [previewSignedUrl, setPreviewSignedUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    if (!previewVideo) {
      return;
    }
    if (previewVideo.videoUrl && !previewVideo.videoKey) {
      return;
    }
    if (previewVideo.videoKey) {
      void getAdminSignedMediaUrl(previewVideo.videoKey)
        .then((url) => {
          if (!cancelled) setPreviewSignedUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPreviewSignedUrl(previewVideo.videoUrl ?? '');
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
  };

  const handleUploadVideoFile = async (file: File) => {
    setUploadProgress('Uploading video (0%)...');
    try {
      const uploaded = await uploadMediaFile(file, 'videos', (pct) =>
        setUploadProgress(`Uploading video (${pct}%)...`),
      );
      setLessonForm((prev) => ({
        ...prev,
        videoKey: uploaded.fileKey,
        videoUrl: uploaded.publicUrl,
      }));
      pushToast({
        title: 'Video uploaded to object storage',
        description: file.name,
      });
    } catch {
      pushToast({
        title: 'Video upload failed',
        variant: 'error',
      });
    } finally {
      setUploadProgress('');
    }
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
      pushToast({ title: 'Lesson thumbnail uploaded' });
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
          fileUrl: uploaded.publicUrl,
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
    };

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
      {/* Course Picker + New Section Form */}
      <div className="mb-6 grid gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 lg:grid-cols-2 dark:border-[#272727] dark:bg-[#181818]">
        <div>
          <label className="mb-1.5 block text-xs font-bold text-[#6B7280]">
            SELECT COURSE TO MANAGE
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="w-full rounded-full border border-[#E5E7EB] bg-[#F3F4F6] px-4 py-2.5 text-xs font-bold outline-none dark:border-[#272727] dark:bg-[#272727]"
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
            <label className="mb-1.5 block text-xs font-bold text-[#6B7280]">
              ADD NEW SECTION
            </label>
            <input
              type="text"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="e.g. Section 2: Electrostatics & Current Electricity"
              className="w-full rounded-full border border-[#E5E7EB] bg-transparent px-4 py-2.5 text-xs outline-none focus:border-black dark:border-[#272727]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-full bg-black px-4 py-2.5 text-xs font-bold text-white dark:bg-white dark:text-black"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Section
          </button>
        </form>
      </div>

      {loading ? (
        <SkeletonGrid count={3} />
      ) : sections.length === 0 ? (
        <EmptyState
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
                    className="rounded-2xl border border-[#E5E7EB] p-4 dark:border-[#272727]"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-[#6B7280]">
                          Chapter {cIdx + 1}
                        </span>
                        <h4 className="text-xs font-extrabold">{ch.title}</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openLessonCreator(sec.id, ch.id, ch.lessons.length)
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white dark:bg-white dark:text-black"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Video Lesson
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteChapter(ch.id)}
                          className="rounded-full p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/60"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Lessons Table */}
                    {ch.lessons.length === 0 ? (
                      <p className="py-3 text-xs text-[#6B7280]">
                        No video lessons in this chapter yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                        {ch.lessons.map((lesson, lIdx) => (
                          <div
                            key={lesson.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setPreviewVideo(lesson)}
                                className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#111827] text-white"
                                title="Preview Video"
                              >
                                <Play className="h-4 w-4 fill-current" />
                              </button>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">
                                  {lIdx + 1}. {lesson.title}
                                </p>
                                <p className="text-[11px] text-[#6B7280]">
                                  {lesson.teacherName || 'Faculty'} ·{' '}
                                  {lesson.durationText || '15:00'} ·{' '}
                                  {lesson.pdfResources?.length ?? 0} PDF(s)
                                </p>
                                {lesson.pdfResources?.length > 0 ? (
                                  <div className="mt-1 flex flex-wrap gap-1.5">
                                    {lesson.pdfResources.map((pdf, pIdx) => (
                                      <a
                                        key={pIdx}
                                        href={pdf.fileUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 rounded-full bg-[#E8F1FA] px-2.5 py-0.5 text-[10.5px] font-bold text-[#0A66C2] hover:underline dark:bg-[#1D2A38] dark:text-[#3EA6FF]"
                                      >
                                        <FileText className="h-3 w-3" />
                                        {pdf.title}
                                      </a>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleLessonPublish(lesson)
                                }
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                  lesson.isPublished
                                    ? 'bg-[#ECFDF5] text-[#057642]'
                                    : 'bg-[#F3F4F6] text-[#6B7280]'
                                }`}
                              >
                                {lesson.isPublished ? 'Published' : 'Unpublished'}
                              </button>

                              <button
                                type="button"
                                disabled={lIdx === 0}
                                onClick={() =>
                                  void handleReorderLesson(ch, lIdx, -1)
                                }
                                className="rounded-full p-1 text-[#6B7280] hover:bg-[#F3F4F6] disabled:opacity-30"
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
                                className="rounded-full p-1 text-[#6B7280] hover:bg-[#F3F4F6] disabled:opacity-30"
                                title="Move Down"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>

                              {lesson.videoUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewVideo(lesson)}
                                  className="rounded-full p-1.5 text-[#0A66C2] hover:bg-[#E8F1FA]"
                                  title="Preview Uploaded Video"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() =>
                                  openLessonCreator(sec.id, ch.id, lIdx, lesson)
                                }
                                className="rounded-full p-1.5 text-[#374151] hover:bg-[#F3F4F6] dark:text-[#AAAAAA]"
                                title="Edit Lesson"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteLesson(lesson.id)}
                                className="rounded-full p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/60"
                                title="Delete Lesson"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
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
                    className="flex-1 rounded-full border border-[#E5E7EB] bg-transparent px-4 py-2 text-xs outline-none dark:border-[#272727]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleAddChapter(sec.id, sec.chapters.length)
                    }
                    className="rounded-full border border-[#0A66C2] px-4 py-2 text-xs font-bold text-[#0A66C2] hover:bg-[#E8F1FA] dark:border-[#3EA6FF] dark:text-[#3EA6FF]"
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

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Teacher Name*</label>
                <input
                  type="text"
                  required
                  value={lessonForm.teacherName}
                  onChange={(e) =>
                    setLessonForm({ ...lessonForm, teacherName: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Video Duration*</label>
                <input
                  type="text"
                  required
                  value={lessonForm.durationText}
                  onChange={(e) =>
                    setLessonForm({ ...lessonForm, durationText: e.target.value })
                  }
                  placeholder="24:15"
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Lesson Order</label>
                <input
                  type="number"
                  min={0}
                  value={lessonForm.order}
                  onChange={(e) =>
                    setLessonForm({
                      ...lessonForm,
                      order: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2 text-xs dark:border-[#272727]"
                />
              </div>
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

            {/* Cloud Video Upload + CDN URL */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-2.5 dark:border-[#272727] dark:bg-[#212121]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold">Recorded Video Upload</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white dark:bg-white dark:text-black">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Video File
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadVideoFile(f);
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
                  setPreviewSignedUrl('');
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
