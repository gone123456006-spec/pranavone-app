'use client';

import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  FileText,
  ImagePlus,
  MousePointerClick,
  Send,
  Users,
} from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { EmptyState, SkeletonGrid } from '@/components/ui';
import { adminApi, uploadMediaFile } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

type NotificationType =
  | 'general'
  | 'new_course'
  | 'new_video'
  | 'new_pdf'
  | 'live_reminder'
  | 'exam'
  | 'important';

type TargetAudience =
  | 'all'
  | 'selected'
  | 'course'
  | 'app_version'
  | 'new_students'
  | 'active'
  | 'inactive';

interface CampaignItem {
  id: string;
  title: string;
  message: string;
  imageUrl?: string;
  type: NotificationType;
  targetAudience: TargetAudience;
  targetCourseId?: string;
  targetAppVersion?: string;
  status: 'draft' | 'scheduled' | 'sent';
  scheduledAt?: string;
  sentAt?: string;
  createdAt: string;
  stats: {
    totalRecipients: number;
    deliveredCount: number;
    failedCount: number;
    clickCount: number;
  };
}

interface CourseOption {
  id: string;
  title: string;
  targetClass: string;
}

interface StudentOption {
  id: string;
  studentId: string;
  name: string;
  phone: string;
  appVersion: string;
}

const NOTIFICATION_TYPES: Array<{ value: NotificationType; label: string }> = [
  { value: 'general', label: 'General Announcement' },
  { value: 'new_course', label: 'New Course Published' },
  { value: 'new_video', label: 'New Video Uploaded' },
  { value: 'new_pdf', label: 'New PDF Available' },
  { value: 'live_reminder', label: 'Live Class Reminder' },
  { value: 'exam', label: 'Exam Announcement' },
  { value: 'important', label: 'Important Update' },
];

const TARGET_AUDIENCES: Array<{ value: TargetAudience; label: string }> = [
  { value: 'all', label: 'All Students' },
  { value: 'active', label: 'Active Students' },
  { value: 'inactive', label: 'Inactive Students' },
  { value: 'new_students', label: 'Newly Registered Students (Last 7 Days)' },
  { value: 'course', label: 'Students Enrolled in a Particular Course' },
  { value: 'app_version', label: 'Students Using a Particular App Version' },
  { value: 'selected', label: 'Selected Students' },
];

export default function NotificationsPage() {
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);

  // Form state
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [type, setType] = useState<NotificationType>('general');
  const [targetAudience, setTargetAudience] = useState<TargetAudience>('all');
  const [targetCourseId, setTargetCourseId] = useState('');
  const [targetAppVersion, setTargetAppVersion] = useState('1.0.0');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [studentFilter, setStudentFilter] = useState('');

  const loadData = useCallback(async () => {
    await Promise.resolve();
    try {
      const [campRes, courseRes, studentRes] = await Promise.all([
        adminApi.get('/admin/notifications'),
        adminApi.get('/admin/courses').catch(() => ({ data: { data: [] } })),
        adminApi
          .get('/admin/students', { params: { page: 1, limit: 100 } })
          .catch(() => ({ data: { data: { items: [] } } })),
      ]);

      setCampaigns((campRes.data.data ?? []) as CampaignItem[]);
      setCourses((courseRes.data.data ?? []) as CourseOption[]);
      setStudents((studentRes.data.data?.items ?? []) as StudentOption[]);
    } catch {
      pushToast({
        title: 'Failed to load notifications',
        description: 'Could not retrieve notification history from server.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, loadData]);

  const totals = useMemo(() => {
    return campaigns.reduce(
      (acc, item) => {
        acc.recipients += item.stats?.totalRecipients ?? 0;
        acc.delivered += item.stats?.deliveredCount ?? 0;
        acc.failed += item.stats?.failedCount ?? 0;
        acc.clicks += item.stats?.clickCount ?? 0;
        return acc;
      },
      { recipients: 0, delivered: 0, failed: 0, clicks: 0 },
    );
  }, [campaigns]);

  const filteredStudents = useMemo(() => {
    const q = studentFilter.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q),
    );
  }, [students, studentFilter]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadMediaFile(file, 'notifications');
      setImageUrl(uploaded.publicUrl);
      pushToast({
        title: 'Image uploaded',
        description: 'Notification banner ready for FCM delivery.',
      });
    } catch {
      pushToast({
        title: 'Image upload failed',
        description: 'Please select a valid PNG/JPG image.',
        variant: 'error',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((uid) => uid !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (actionMode: 'send_now' | 'schedule' | 'draft') => {
    if (title.trim().length < 2 || message.trim().length < 2) {
      pushToast({
        title: 'Validation required',
        description: 'Enter both a notification title and message.',
        variant: 'error',
      });
      return;
    }
    if (targetAudience === 'course' && !targetCourseId) {
      pushToast({
        title: 'Course selection required',
        description: 'Select the course whose enrolled students should be notified.',
        variant: 'error',
      });
      return;
    }
    if (targetAudience === 'selected' && selectedUserIds.length === 0) {
      pushToast({
        title: 'Select at least one student',
        description: 'Pick one or more students from the list below.',
        variant: 'error',
      });
      return;
    }
    if (actionMode === 'schedule' && !scheduledAt) {
      pushToast({
        title: 'Schedule date required',
        description: 'Pick a schedule date and time before scheduling.',
        variant: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      await adminApi.post('/admin/notifications', {
        title: title.trim(),
        message: message.trim(),
        imageUrl: imageUrl.trim() || undefined,
        type,
        targetAudience,
        targetCourseId: targetCourseId || undefined,
        targetAppVersion:
          targetAudience === 'app_version' ? targetAppVersion.trim() : undefined,
        selectedUserIds: targetAudience === 'selected' ? selectedUserIds : [],
        actionMode,
        scheduledAt:
          actionMode === 'schedule' && scheduledAt
            ? new Date(scheduledAt).toISOString()
            : undefined,
      });

      pushToast({
        title:
          actionMode === 'send_now'
            ? 'Notification dispatched'
            : actionMode === 'schedule'
              ? 'Notification scheduled'
              : 'Draft saved',
        description:
          actionMode === 'send_now'
            ? 'Delivered to targeted students via FCM and isolated in-app inbox.'
            : 'Campaign stored successfully.',
      });

      setTitle('');
      setMessage('');
      setImageUrl('');
      setScheduledAt('');
      setSelectedUserIds([]);
      await loadData();
    } catch {
      pushToast({
        title: 'Could not save campaign',
        description: 'Check inputs and try again.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendExisting = async (id: string) => {
    setSendingId(id);
    try {
      await adminApi.post(`/admin/notifications/${id}/send`);
      pushToast({
        title: 'Campaign sent',
        description: 'Notification dispatched to targeted students.',
      });
      await loadData();
    } catch {
      pushToast({
        title: 'Dispatch failed',
        description: 'Unable to send campaign right now.',
        variant: 'error',
      });
    } finally {
      setSendingId(null);
    }
  };

  const selectedCourseTitle = courses.find((c) => c.id === targetCourseId)?.title;
  const typeLabel =
    NOTIFICATION_TYPES.find((t) => t.value === type)?.label ?? 'Announcement';

  return (
    <AdminShell
      title="Push Notifications"
      subtitle="Send targeted push and in-app notifications to students"
    >
      {/* Delivery Statistics Overview */}
      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Total Recipients</span>
              <Users className="h-4 w-4 text-[#111827] dark:text-[#F1F1F1]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              {totals.recipients.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Across {campaigns.length} campaigns
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Delivered Notifications</span>
              <CheckCircle2 className="h-4 w-4 text-[#057642]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#057642] dark:text-[#22C55E]">
              {totals.delivered.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              FCM + isolated student inbox
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Failed Notifications</span>
              <AlertCircle className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#DC2626]">
              {totals.failed.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Expired or unregistered FCM tokens
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Notification Clicks</span>
              <MousePointerClick className="h-4 w-4 text-[#0A66C2]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#0A66C2] dark:text-[#3EA6FF]">
              {totals.clicks.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              {totals.delivered > 0
                ? `${((totals.clicks / totals.delivered) * 100).toFixed(1)}% click-through rate`
                : 'Tracked in real time from mobile app'}
            </p>
          </div>
        </div>
      )}

      {/* Composer + Live Student App Preview */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Notification Form */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-7 dark:border-[#272727] dark:bg-[#181818]">
          <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Compose Push Notification
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
            Targeted messages are strictly isolated so only matching students receive them.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Notification Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Live Maths Doubt Session Starts in 15 Minutes"
                maxLength={160}
                className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Notification Message *
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a clear, helpful message for your students..."
                maxLength={1000}
                className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Notification Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as NotificationType)}
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                >
                  {NOTIFICATION_TYPES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Target Audience
                </label>
                <select
                  value={targetAudience}
                  onChange={(e) =>
                    setTargetAudience(e.target.value as TargetAudience)
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                >
                  {TARGET_AUDIENCES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional / Audience-Specific Controls */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Select Course {targetAudience === 'course' ? '*' : '(Optional)'}
                </label>
                <select
                  value={targetCourseId}
                  onChange={(e) => setTargetCourseId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                >
                  <option value="">None / General</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.targetClass})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Schedule Date & Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                />
              </div>
            </div>

            {targetAudience === 'app_version' ? (
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Target App Version *
                </label>
                <input
                  type="text"
                  value={targetAppVersion}
                  onChange={(e) => setTargetAppVersion(e.target.value)}
                  placeholder="e.g., 1.0.0"
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                />
              </div>
            ) : null}

            {targetAudience === 'selected' ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 dark:border-[#272727] dark:bg-[#212121]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                    Pick Specific Students ({selectedUserIds.length} selected)
                  </span>
                  <input
                    type="text"
                    value={studentFilter}
                    onChange={(e) => setStudentFilter(e.target.value)}
                    placeholder="Filter by name or phone..."
                    className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs outline-none dark:border-[#333] dark:bg-[#181818]"
                  />
                </div>
                <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {filteredStudents.length === 0 ? (
                    <p className="py-3 text-center text-xs text-[#6B7280]">
                      No registered students match your filter.
                    </p>
                  ) : (
                    filteredStudents.map((st) => (
                      <label
                        key={st.id}
                        className="flex cursor-pointer items-center justify-between rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#181818]"
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={selectedUserIds.includes(st.id)}
                            onChange={() => toggleStudentSelection(st.id)}
                            className="h-3.5 w-3.5 accent-black"
                          />
                          <span className="font-semibold text-[#111827] dark:text-[#F1F1F1]">
                            {st.name}
                          </span>
                          <span className="text-[#6B7280]">{st.studentId}</span>
                        </div>
                        <span className="text-[11px] text-[#6B7280]">
                          v{st.appVersion}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* Notification Image Upload */}
            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Notification Image (Optional)
              </label>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-xs font-bold text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]">
                  <ImagePlus className="h-4 w-4" />
                  <span>
                    {uploadingImage ? 'Uploading...' : 'Upload Banner Image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleImageUpload(e)}
                    className="hidden"
                    disabled={uploadingImage}
                  />
                </label>
                {imageUrl ? (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="text-xs font-semibold text-[#DC2626] hover:underline"
                  >
                    Remove image
                  </button>
                ) : null}
              </div>
            </div>

            {/* Action Buttons matching Student App Pure Black Pill Style */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E5E7EB] pt-4 dark:border-[#272727]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('send_now')}
                className="inline-flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Now</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('schedule')}
                className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#0A66C2] px-4 py-2.5 text-xs font-bold text-[#0A66C2] transition-colors hover:bg-[#E8F1FA] disabled:opacity-50 dark:border-[#3EA6FF] dark:text-[#3EA6FF] dark:hover:bg-[#1D2A38]"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span>Schedule Notification</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('draft')}
                className="inline-flex items-center gap-2 rounded-full border border-[#E5E7EB] px-4 py-2.5 text-xs font-bold text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-50 dark:border-[#272727] dark:text-[#D1D5DB] dark:hover:bg-[#272727]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Save as Draft</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Mobile Notification Preview */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-5 dark:border-[#272727] dark:bg-[#181818]">
          <h3 className="text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Student App Live Preview
          </h3>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
            Exact FCM Push & In-App Notification Bubble rendering
          </p>

          {/* Simulated Phone Frame */}
          <div className="mx-auto mt-5 max-w-xs rounded-[28px] border-2 border-[#E5E7EB] bg-[#F3F6F8] p-4 shadow-inner dark:border-[#272727] dark:bg-[#0F0F0F]">
            {/* FCM Lockscreen Banner */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs dark:border-[#272727] dark:bg-[#181818]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo.png"
                    alt="Pranavone"
                    className="h-5 w-5 rounded-md object-contain"
                  />
                  <span className="text-[11px] font-bold text-[#111827] dark:text-[#F1F1F1]">
                    PRANAVONE
                  </span>
                </div>
                <span className="text-[10px] text-[#6B7280]">now</span>
              </div>

              <p className="mt-2 text-xs font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                {title || 'Notification Title Preview'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#4B5563] dark:text-[#AAAAAA]">
                {message ||
                  'Your message will appear here on the student lock screen and inside the app inbox.'}
              </p>

              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="mt-2.5 aspect-video w-full rounded-xl object-cover"
                />
              ) : null}
            </div>

            {/* Student App iOS-Style In-App Bubble */}
            <div className="mt-4">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                In-App Notification Screen
              </p>
              <div className="rounded-2xl rounded-tl-sm bg-[#E9E9EB] p-3.5 dark:bg-[#272727]">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-[#0A66C2] dark:bg-[#181818] dark:text-[#3EA6FF]">
                    {typeLabel}
                  </span>
                  {type === 'live_reminder' ? (
                    <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[9px] font-bold text-white">
                      LIVE
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                  {title || 'Notification Title Preview'}
                </p>
                <p className="mt-0.5 text-xs text-[#374151] dark:text-[#D1D5DB]">
                  {message || 'Tap to view full update inside Pranavone.'}
                </p>
                {selectedCourseTitle ? (
                  <p className="mt-2 text-[10.5px] font-semibold text-[#057642] dark:text-[#22C55E]">
                    Course: {selectedCourseTitle}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Notification History & Delivery Table */}
      <div className="mt-6 rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
        <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
          Notification History & Delivery Analytics
        </h2>
        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
          Audit of all sent, scheduled, and draft push campaigns
        </p>

        <div className="mt-4">
          {campaigns.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="No notification campaigns yet"
              subtitle="Send or schedule your first push notification above."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[11px] font-bold uppercase text-[#6B7280] dark:border-[#272727] dark:text-[#AAAAAA]">
                    <th className="pb-3 pr-4">Campaign</th>
                    <th className="pb-3 pr-4">Type</th>
                    <th className="pb-3 pr-4">Audience</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Recipients</th>
                    <th className="pb-3 pr-4">Delivered / Failed</th>
                    <th className="pb-3 pr-4">Clicks</th>
                    <th className="pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                  {campaigns.map((camp) => (
                    <tr key={camp.id}>
                      <td className="py-3.5 pr-4">
                        <p className="font-bold text-[#111827] dark:text-[#F1F1F1]">
                          {camp.title}
                        </p>
                        <p className="mt-0.5 line-clamp-1 max-w-xs text-[#6B7280]">
                          {camp.message}
                        </p>
                      </td>
                      <td className="py-3.5 pr-4 font-semibold text-[#374151] dark:text-[#D1D5DB]">
                        {NOTIFICATION_TYPES.find((t) => t.value === camp.type)
                          ?.label ?? camp.type}
                      </td>
                      <td className="py-3.5 pr-4 text-[#4B5563] dark:text-[#AAAAAA]">
                        {TARGET_AUDIENCES.find(
                          (a) => a.value === camp.targetAudience,
                        )?.label ?? camp.targetAudience}
                      </td>
                      <td className="py-3.5 pr-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            camp.status === 'sent'
                              ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#0F2E1D] dark:text-[#22C55E]'
                              : camp.status === 'scheduled'
                                ? 'bg-[#E8F1FA] text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]'
                                : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#272727] dark:text-[#AAAAAA]'
                          }`}
                        >
                          {camp.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4 font-bold">
                        {camp.stats?.totalRecipients ?? 0}
                      </td>
                      <td className="py-3.5 pr-4">
                        <span className="font-bold text-[#057642] dark:text-[#22C55E]">
                          {camp.stats?.deliveredCount ?? 0}
                        </span>
                        {' / '}
                        <span className="font-bold text-[#DC2626]">
                          {camp.stats?.failedCount ?? 0}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4 font-bold text-[#0A66C2] dark:text-[#3EA6FF]">
                        {camp.stats?.clickCount ?? 0}
                      </td>
                      <td className="py-3.5 text-right">
                        {camp.status !== 'sent' ? (
                          <button
                            type="button"
                            disabled={sendingId === camp.id}
                            onClick={() => void handleSendExisting(camp.id)}
                            className="rounded-full bg-black px-3.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
                          >
                            {sendingId === camp.id ? 'Sending...' : 'Send Now'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6B7280]">
                            {new Date(
                              camp.sentAt ?? camp.createdAt,
                            ).toLocaleDateString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
