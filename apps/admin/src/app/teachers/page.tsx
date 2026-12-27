'use client';

import axios from 'axios';
import {
  Award,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Mail,
  MapPin,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { adminApi } from '@/lib/api';
import {
  type TeacherAccountSummary,
  type TeacherVerificationStatus,
  useAdminStore,
} from '@/store/admin.store';

type FilterTab = 'all' | 'pending' | 'approved' | 'rejected' | 'suspended';

function formatDateTime(value?: string): string {
  if (!value) return 'Never';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MainAdminTeachersPage() {
  const router = useRouter();
  const admin = useAdminStore((s) => s.admin);
  const setSelectedTeacherId = useAdminStore((s) => s.setSelectedTeacherId);
  const setTeachersList = useAdminStore((s) => s.setTeachersList);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [teachers, setTeachers] = useState<TeacherAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [selectedTeacher, setSelectedTeacher] =
    useState<TeacherAccountSummary | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchTeachers = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/teachers');
      const list = (res.data.data as TeacherAccountSummary[]) ?? [];
      setTeachers(list);
      setTeachersList(list);
      setSelectedTeacher((prev) =>
        prev ? list.find((t) => t.id === prev.id) ?? null : null,
      );
    } catch {
      pushToast({
        title: 'Unable to load teachers',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast, setTeachersList]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchTeachers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchTeachers]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      const vStatus = t.teacherVerificationStatus ?? 'pending';
      if (filterTab === 'pending' && vStatus !== 'pending') return false;
      if (filterTab === 'approved' && vStatus !== 'approved') return false;
      if (filterTab === 'rejected' && vStatus !== 'rejected') return false;
      if (filterTab === 'suspended' && t.isActive) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.headline ?? '').toLowerCase().includes(q) ||
        (t.city ?? '').toLowerCase().includes(q) ||
        (t.subjects ?? []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [filterTab, search, teachers]);

  const handleVerifyTeacher = async (
    teacher: TeacherAccountSummary,
    verificationStatus: TeacherVerificationStatus,
  ) => {
    setUpdatingId(teacher.id);
    try {
      await adminApi.patch(`/admin/teachers/${teacher.id}/verify`, {
        verificationStatus,
      });
      pushToast({
        title:
          verificationStatus === 'approved'
            ? `${teacher.name} verified!`
            : verificationStatus === 'rejected'
              ? `${teacher.name} rejected`
              : `${teacher.name} set to pending`,
      });
      await fetchTeachers();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Verification update failed')
        : 'Verification update failed';
      pushToast({ title: 'Action failed', description: msg, variant: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleStatus = async (teacher: TeacherAccountSummary) => {
    const nextStatus = teacher.isActive ? 'suspended' : 'active';
    setUpdatingId(teacher.id);
    try {
      await adminApi.patch(`/admin/teachers/${teacher.id}/status`, {
        status: nextStatus,
      });
      pushToast({
        title:
          nextStatus === 'active'
            ? `${teacher.name} activated`
            : `${teacher.name} suspended`,
      });
      await fetchTeachers();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Failed to update status')
        : 'Failed to update status';
      pushToast({ title: 'Action failed', description: msg, variant: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleInspectWorkspace = (teacher: TeacherAccountSummary) => {
    setSelectedTeacherId(teacher.id);
    pushToast({
      title: `Viewing ${teacher.name}`,
    });
    router.push('/courses');
  };

  const pendingCount = teachers.filter(
    (t) => (t.teacherVerificationStatus ?? 'pending') === 'pending',
  ).length;
  const approvedCount = teachers.filter(
    (t) => t.teacherVerificationStatus === 'approved',
  ).length;
  const totalCourses = teachers.reduce((sum, t) => sum + (t.courseCount ?? 0), 0);

  return (
    <AdminShell title={`Teachers (${teachers.length})`}>
      {admin && admin.adminRole !== 'super_admin' ? (
        <div className="rounded-2xl border border-[#DDDFE2] bg-white p-8 text-center dark:border-[#272727] dark:bg-[#181818]">
          <p className="text-sm font-bold">Main Admin Access Only</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#DDDFE2] bg-white p-4 dark:border-[#272727] dark:bg-[#181818]">
              <p className="text-xs font-semibold text-[#65676B] dark:text-[#AAAAAA]">
                Total Teachers
              </p>
              <p className="mt-1 text-2xl font-extrabold">{teachers.length}</p>
            </div>
            <div className="rounded-xl border border-[#DDDFE2] bg-white p-4 dark:border-[#272727] dark:bg-[#181818]">
              <p className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                Pending Verification
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#B45309] dark:text-[#FBBF24]">
                {pendingCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#DDDFE2] bg-white p-4 dark:border-[#272727] dark:bg-[#181818]">
              <p className="text-xs font-semibold text-[#057642] dark:text-[#4ADE80]">
                Verified Teachers
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#057642] dark:text-[#4ADE80]">
                {approvedCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#DDDFE2] bg-white p-4 dark:border-[#272727] dark:bg-[#181818]">
              <p className="text-xs font-semibold text-[#65676B] dark:text-[#AAAAAA]">
                Courses
              </p>
              <p className="mt-1 text-2xl font-extrabold">{totalCourses}</p>
            </div>
          </div>

          {/* Search & Verification Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#DDDFE2] bg-white p-3 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-[#DDDFE2] bg-[#F5F6F7] px-3 py-2 dark:border-[#2F2F2F] dark:bg-[#242526]">
              <Search className="h-4 w-4 shrink-0 text-[#65676B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teachers..."
                className="w-full min-w-0 bg-transparent text-xs outline-none dark:text-[#F1F1F1]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: 'All' },
                  {
                    key: 'pending',
                    label:
                      pendingCount > 0 ? `Pending (${pendingCount})` : 'Pending',
                  },
                  { key: 'approved', label: 'Verified' },
                  { key: 'rejected', label: 'Rejected' },
                  { key: 'suspended', label: 'Suspended' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterTab(tab.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                    filterTab === tab.key
                      ? 'border-[#0866FF] bg-[#E7F3FF] text-[#0866FF] dark:border-[#60A5FA] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                      : 'border-[#DDDFE2] bg-white text-[#65676B] hover:bg-[#F5F6F7] dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#AAAAAA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Teachers Table */}
          <div className="overflow-hidden rounded-xl border border-[#DDDFE2] bg-white dark:border-[#272727] dark:bg-[#181818]">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#65676B]">
                Loading...
              </div>
            ) : filteredTeachers.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <GraduationCap className="mb-3 h-9 w-9 text-[#9CA3AF]" />
                <p className="text-sm font-bold">No teachers found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EBEDF0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:border-[#272727] dark:bg-[#212121] dark:text-[#AAAAAA]">
                    <tr>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3">Subjects</th>
                      <th className="px-4 py-3">Courses</th>
                      <th className="px-4 py-3">Last Login</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEDF0] dark:divide-[#272727]">
                    {filteredTeachers.map((t) => {
                      const vStatus = t.teacherVerificationStatus ?? 'pending';
                      return (
                        <tr
                          key={t.id}
                          onClick={() => setSelectedTeacher(t)}
                          className="cursor-pointer transition-colors hover:bg-[#F5F6F7] dark:hover:bg-[#242526]"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {t.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={t.avatarUrl}
                                  alt={t.name}
                                  className="h-9 w-9 shrink-0 rounded-full border border-[#DDDFE2] object-cover"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7F3FF] text-xs font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                                  {t.name.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate font-bold">{t.name}</p>
                                <p className="truncate text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                                  {t.email}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {vStatus === 'approved' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#057642] dark:bg-[#123524] dark:text-[#4ADE80]">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Verified
                                </span>
                              ) : vStatus === 'rejected' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626] dark:bg-[#3B1212]">
                                  <XCircle className="h-3 w-3" />
                                  Rejected
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309] dark:bg-[#3B2608] dark:text-[#FBBF24]">
                                  <Clock className="h-3 w-3" />
                                  Pending
                                </span>
                              )}

                              {!t.profileCompleted ? (
                                <span className="rounded-md bg-[#F0F2F5] px-2 py-0.5 text-[10px] font-semibold text-[#65676B] dark:bg-[#272727]">
                                  Incomplete Profile
                                </span>
                              ) : null}

                              {!t.isActive ? (
                                <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626] dark:bg-[#3B1212]">
                                  Suspended
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {(t.subjects ?? []).length > 0 ? (
                                t.subjects.slice(0, 3).map((sub) => (
                                  <span
                                    key={sub}
                                    className="rounded-md bg-[#F0F2F5] px-2 py-0.5 text-[10px] font-semibold dark:bg-[#272727]"
                                  >
                                    {sub}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-[#9CA3AF]">—</span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-[11px]">
                            <p className="font-bold">
                              {t.courseCount}C · {t.lessonsCount ?? 0}V
                            </p>
                            <p className="text-[#65676B] dark:text-[#AAAAAA]">
                              {t.enrolledStudentsCount ?? 0} students
                            </p>
                          </td>

                          <td className="px-4 py-3 text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                            {formatDateTime(t.lastLoginAt)}
                          </td>

                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {vStatus !== 'approved' ? (
                                <button
                                  type="button"
                                  disabled={updatingId === t.id}
                                  onClick={() => void handleVerifyTeacher(t, 'approved')}
                                  title="Verify & Approve Teacher"
                                  aria-label={`Verify ${t.name}`}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#057642] px-2.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Verify</span>
                                </button>
                              ) : null}

                              {vStatus === 'pending' ? (
                                <button
                                  type="button"
                                  disabled={updatingId === t.id}
                                  onClick={() => void handleVerifyTeacher(t, 'rejected')}
                                  title="Reject"
                                  aria-label={`Reject ${t.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA] disabled:opacity-50 dark:bg-[#3B1212]"
                                >
                                  <XCircle className="h-4 w-4" />
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => handleInspectWorkspace(t)}
                                title="View Courses"
                                aria-label={`View ${t.name} courses`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDDFE2] text-[#0866FF] hover:bg-[#E7F3FF] dark:border-[#2F2F2F] dark:text-[#60A5FA] dark:hover:bg-[#1D2D44]"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </button>

                              <button
                                type="button"
                                disabled={updatingId === t.id}
                                onClick={() => void handleToggleStatus(t)}
                                title={t.isActive ? 'Suspend' : 'Activate'}
                                aria-label={t.isActive ? 'Suspend' : 'Activate'}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-50 ${
                                  t.isActive
                                    ? 'bg-[#F0F2F5] text-[#DC2626] hover:bg-[#FEE2E2] dark:bg-[#272727]'
                                    : 'bg-[#DCFCE7] text-[#057642] hover:bg-[#BBF7D0] dark:bg-[#123524]'
                                }`}
                              >
                                {t.isActive ? (
                                  <ShieldAlert className="h-4 w-4" />
                                ) : (
                                  <ShieldCheck className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Teacher Detail & Verification Drawer */}
      {selectedTeacher ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white p-6 shadow-2xl dark:bg-[#181818]">
            <div className="flex items-start justify-between gap-3 border-b border-[#EBEDF0] pb-4 dark:border-[#272727]">
              <div className="flex items-center gap-3">
                {selectedTeacher.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedTeacher.avatarUrl}
                    alt={selectedTeacher.name}
                    className="h-14 w-14 rounded-full border-2 border-[#E7F3FF] object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E7F3FF] text-lg font-extrabold text-[#0866FF]">
                    {selectedTeacher.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-base font-extrabold">
                    {selectedTeacher.name}
                  </h2>
                  <p className="text-xs font-medium text-[#0866FF] dark:text-[#60A5FA]">
                    {selectedTeacher.headline || 'Teacher'}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                    <Mail className="h-3 w-3" />
                    <span>{selectedTeacher.email}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeacher(null)}
                className="rounded-full p-1.5 text-[#65676B] hover:bg-[#F0F2F5] dark:hover:bg-[#272727]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Verification Action Box inside Drawer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EBEDF0] bg-[#F8FAFC] p-3.5 text-xs dark:border-[#272727] dark:bg-[#242526]">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#65676B]">
                  Verification Status
                </p>
                <p className="mt-0.5 font-extrabold capitalize">
                  {selectedTeacher.teacherVerificationStatus ?? 'pending'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedTeacher.teacherVerificationStatus !== 'approved' ? (
                  <button
                    type="button"
                    disabled={updatingId === selectedTeacher.id}
                    onClick={() =>
                      void handleVerifyTeacher(selectedTeacher, 'approved')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#057642] px-3.5 py-1.5 font-bold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Verify Teacher</span>
                  </button>
                ) : null}
                {selectedTeacher.teacherVerificationStatus !== 'rejected' ? (
                  <button
                    type="button"
                    disabled={updatingId === selectedTeacher.id}
                    onClick={() =>
                      void handleVerifyTeacher(selectedTeacher, 'rejected')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#FEE2E2] px-3 py-1.5 font-bold text-[#DC2626] hover:bg-[#FECACA] disabled:opacity-50 dark:bg-[#3B1212]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                ) : null}
              </div>
            </div>

            {/* Quick Stats */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#F5F6F7] p-3 text-center dark:bg-[#242526]">
                <BookOpen className="mx-auto mb-1 h-4 w-4 text-[#0866FF]" />
                <p className="text-sm font-extrabold">{selectedTeacher.courseCount}</p>
                <p className="text-[10px] text-[#65676B]">Courses</p>
              </div>
              <div className="rounded-xl bg-[#F5F6F7] p-3 text-center dark:bg-[#242526]">
                <Video className="mx-auto mb-1 h-4 w-4 text-[#0866FF]" />
                <p className="text-sm font-extrabold">
                  {selectedTeacher.lessonsCount ?? 0}
                </p>
                <p className="text-[10px] text-[#65676B]">Videos</p>
              </div>
              <div className="rounded-xl bg-[#F5F6F7] p-3 text-center dark:bg-[#242526]">
                <Users className="mx-auto mb-1 h-4 w-4 text-[#0866FF]" />
                <p className="text-sm font-extrabold">
                  {selectedTeacher.enrolledStudentsCount ?? 0}
                </p>
                <p className="text-[10px] text-[#65676B]">Students</p>
              </div>
            </div>

            {/* Profile Details */}
            <div className="mt-4 space-y-2 rounded-xl border border-[#EBEDF0] p-4 text-xs dark:border-[#272727]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#65676B]">
                Profile &amp; Credentials
              </p>
              {(selectedTeacher.subjects ?? []).length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {selectedTeacher.subjects.map((sub) => (
                    <span
                      key={sub}
                      className="rounded-md bg-[#E7F3FF] px-2 py-0.5 text-[11px] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              ) : null}
              {selectedTeacher.qualification ? (
                <p className="flex items-center gap-2">
                  <Award className="h-3.5 w-3.5 text-[#0866FF]" />
                  <span>{selectedTeacher.qualification}</span>
                </p>
              ) : null}
              <p className="flex items-center gap-2">
                <Briefcase className="h-3.5 w-3.5 text-[#0866FF]" />
                <span>
                  {selectedTeacher.experienceYears ?? 0} yrs experience
                </span>
              </p>
              {selectedTeacher.city ? (
                <p className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-[#0866FF]" />
                  <span>{selectedTeacher.city}</span>
                </p>
              ) : null}
              {selectedTeacher.bio ? (
                <p className="mt-2 rounded-xl bg-[#F5F6F7] p-3 text-xs leading-relaxed dark:bg-[#242526]">
                  {selectedTeacher.bio}
                </p>
              ) : null}
            </div>

            {/* Courses */}
            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#65676B]">
                Courses ({selectedTeacher.courses?.length ?? 0})
              </p>
              {(selectedTeacher.courses ?? []).length === 0 ? (
                <p className="rounded-xl bg-[#F5F6F7] p-3 text-xs text-[#65676B] dark:bg-[#242526]">
                  No courses yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedTeacher.courses?.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-xl border border-[#EBEDF0] p-3 text-xs dark:border-[#272727]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold">{c.title}</p>
                        <p className="text-[11px] text-[#65676B]">
                          {c.targetClass} · {c.courseType} · ₹{c.price}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {c.isLive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                            <Radio className="h-3 w-3" />
                            LIVE
                          </span>
                        ) : null}
                        <span className="rounded-md bg-[#F0F2F5] px-2 py-0.5 text-[10px] font-bold capitalize dark:bg-[#272727]">
                          {c.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="mt-6 flex items-center gap-2.5 border-t border-[#EBEDF0] pt-4 dark:border-[#272727]">
              <button
                type="button"
                onClick={() => handleInspectWorkspace(selectedTeacher)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#0866FF] py-2.5 text-xs font-bold text-white hover:opacity-90"
              >
                <span>View Teacher Courses</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={updatingId === selectedTeacher.id}
                onClick={() => void handleToggleStatus(selectedTeacher)}
                className={`rounded-lg px-4 py-2.5 text-xs font-bold ${
                  selectedTeacher.isActive
                    ? 'bg-[#FEE2E2] text-[#DC2626]'
                    : 'bg-[#DCFCE7] text-[#057642]'
                }`}
              >
                {selectedTeacher.isActive ? 'Suspend' : 'Activate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
