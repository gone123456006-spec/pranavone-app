'use client';

import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Search,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { ConfirmDialog, EmptyState, SkeletonGrid } from '@/components/ui';
import { ADMIN_API_BASE, adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface StudentRow {
  id: string;
  studentId: string;
  name: string;
  phone: string;
  email: string;
  avatarUrl: string;
  registrationDate: string;
  profileCompleted: boolean;
  accountStatus: 'active' | 'suspended' | 'deleted';
  enrolledCoursesCount: number;
  subscriptionStatus: string;
  lastLoginAt: string | null;
  deviceName: string;
  platform: string;
  appVersion: string;
  loginCount: number;
}

export default function StudentsManagementPage() {
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [appVersion, setAppVersion] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [confirmTarget, setConfirmTarget] = useState<StudentRow | null>(null);

  const fetchStudents = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/students', {
        params: {
          page,
          limit: 15,
          search: search.trim() || undefined,
          status,
          appVersion,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        },
      });
      const payload = res.data.data as {
        items: StudentRow[];
        pagination: { total: number; totalPages: number };
      };
      setStudents(payload.items);
      setTotal(payload.pagination.total);
      setTotalPages(payload.pagination.totalPages);
    } catch {
      // Handled by 401 interceptor or kept empty
    } finally {
      setLoading(false);
    }
  }, [appVersion, dateFrom, dateTo, page, search, status]);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void fetchStudents();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, fetchStudents]);

  const handleToggleStatus = async () => {
    if (!confirmTarget) return;
    const nextStatus =
      confirmTarget.accountStatus === 'active' ? 'suspended' : 'active';
    try {
      await adminApi.patch(`/admin/students/${confirmTarget.id}/status`, {
        accountStatus: nextStatus,
      });
      pushToast({
        title:
          nextStatus === 'suspended'
            ? 'Student account suspended'
            : 'Student account reactivated',
        description: `${confirmTarget.name} (${confirmTarget.studentId}) is now ${nextStatus}.`,
      });
      setConfirmTarget(null);
      void fetchStudents();
    } catch {
      pushToast({
        title: 'Action failed',
        description: 'Could not update student status.',
        variant: 'error',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await adminApi.get('/admin/students/export.csv', {
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `pranavone-students-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(blobUrl);
      pushToast({ title: 'CSV exported', description: 'Student records downloaded.' });
    } catch {
      window.open(`${ADMIN_API_BASE}/admin/students/export.csv`, '_blank');
    }
  };

  return (
    <AdminShell
      title={`Students (${total})`}
      actions={
        <button
          type="button"
          onClick={() => void handleExportCsv()}
          title="Export CSV"
          aria-label="Export CSV"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0866FF] px-3 text-xs font-bold text-white transition-opacity hover:opacity-90"
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">Export</span>
        </button>
      }
    >
      {/* Responsive Meta Ads Manager Filter Bar (zero overflow at all widths) */}
      <div className="mb-4 rounded-xl border border-[#DDDFE2] bg-white p-3 dark:border-[#272727] dark:bg-[#181818]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-[#DDDFE2] bg-[#F5F6F7] px-3 py-2 dark:border-[#2F2F2F] dark:bg-[#242526]">
            <Search className="h-4 w-4 shrink-0 text-[#65676B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search name, phone, email, ID..."
              className="w-full min-w-0 bg-transparent text-xs text-[#1C1E21] outline-none dark:text-[#F1F1F1]"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            aria-label="Filter by status"
            className="w-full rounded-lg border border-[#DDDFE2] bg-white px-3 py-2 text-xs font-semibold text-[#1C1E21] outline-none sm:w-auto dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#F1F1F1]"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>

          <select
            value={appVersion}
            onChange={(e) => {
              setPage(1);
              setAppVersion(e.target.value);
            }}
            aria-label="Filter by app version"
            className="w-full rounded-lg border border-[#DDDFE2] bg-white px-3 py-2 text-xs font-semibold text-[#1C1E21] outline-none sm:w-auto dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#F1F1F1]"
          >
            <option value="all">All Versions</option>
            <option value="1.0.0">v1.0.0</option>
            <option value="0.9.0">v0.9.0</option>
          </select>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPage(1);
                setDateFrom(e.target.value);
              }}
              aria-label="Registered from"
              title="From date"
              className="min-w-0 w-full rounded-lg border border-[#DDDFE2] bg-white px-2.5 py-2 text-xs text-[#1C1E21] sm:w-[138px] dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#F1F1F1]"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPage(1);
                setDateTo(e.target.value);
              }}
              aria-label="Registered to"
              title="To date"
              className="min-w-0 w-full rounded-lg border border-[#DDDFE2] bg-white px-2.5 py-2 text-xs text-[#1C1E21] sm:w-[138px] dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#F1F1F1]"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonGrid count={4} />
      ) : students.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No students found"
          subtitle="Try adjusting your search or filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white dark:border-[#272727] dark:bg-[#181818]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-bold uppercase text-[#6B7280] dark:border-[#272727] dark:bg-[#212121] dark:text-[#AAAAAA]">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Phone &amp; Email</th>
                  <th className="px-4 py-3">Profile &amp; Status</th>
                  <th className="px-4 py-3">Courses / Plan</th>
                  <th className="px-4 py-3">Device &amp; App</th>
                  <th className="px-4 py-3">Registered / Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                {students.map((st) => (
                  <tr
                    key={st.id}
                    className="transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#212121]/60"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        {st.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={st.avatarUrl}
                            alt={st.name}
                            className="h-9 w-9 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F1FA] font-bold text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]">
                            {st.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-[#111827] dark:text-[#F1F1F1]">
                            {st.name}
                          </p>
                          <p className="text-[11px] font-medium text-[#6B7280]">
                            {st.studentId}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#111827] dark:text-[#F1F1F1]">
                        {st.phone || '—'}
                      </p>
                      <p className="text-[11px] text-[#6B7280]">{st.email || 'No email'}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                            st.accountStatus === 'active'
                              ? 'bg-[#ECFDF5] text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          {st.accountStatus}
                        </span>
                        <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10.5px] font-semibold text-[#4B5563] dark:bg-[#272727] dark:text-[#AAAAAA]">
                          {st.profileCompleted ? 'Profile Done' : 'Onboarding'}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-bold text-[#111827] dark:text-[#F1F1F1]">
                        {st.enrolledCoursesCount} Courses
                      </p>
                      <p className="text-[11px] capitalize text-[#6B7280]">
                        {st.subscriptionStatus} plan
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-semibold capitalize text-[#111827] dark:text-[#F1F1F1]">
                        {st.platform} · v{st.appVersion}
                      </p>
                      <p className="text-[11px] text-[#6B7280]">
                        {st.deviceName} ({st.loginCount} sessions)
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-[11px] text-[#6B7280]">
                      <p>
                        Reg:{' '}
                        {new Date(st.registrationDate).toLocaleDateString('en-IN')}
                      </p>
                      <p>
                        Last:{' '}
                        {st.lastLoginAt
                          ? new Date(st.lastLoginAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </p>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/students/${st.id}`}
                          title="View Profile"
                          aria-label={`View ${st.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDDFE2] text-[#0866FF] transition-colors hover:bg-[#E7F3FF] dark:border-[#2F2F2F] dark:text-[#60A5FA] dark:hover:bg-[#1D2D44]"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmTarget(st)}
                          title={st.accountStatus === 'active' ? 'Suspend' : 'Activate'}
                          aria-label={st.accountStatus === 'active' ? 'Suspend' : 'Activate'}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                            st.accountStatus === 'active'
                              ? 'bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA] dark:bg-[#3B1212]'
                              : 'bg-[#DCFCE7] text-[#057642] hover:bg-[#BBF7D0] dark:bg-[#123524]'
                          }`}
                        >
                          {st.accountStatus === 'active' ? (
                            <Ban className="h-4 w-4" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-[#E5E7EB] px-4 py-3 text-xs dark:border-[#272727]">
            <span className="text-[#6B7280]">
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] px-3 py-1 font-semibold disabled:opacity-40 dark:border-[#272727]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] px-3 py-1 font-semibold disabled:opacity-40 dark:border-[#272727]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.accountStatus === 'active'
            ? `Suspend ${confirmTarget.name}?`
            : `Reactivate ${confirmTarget?.name}?`
        }
        description={
          confirmTarget?.accountStatus === 'active'
            ? 'Suspending this student immediately revokes their active mobile login session and blocks access until reactivated.'
            : 'Reactivating this student allows them to sign in and resume learning.'
        }
        confirmLabel={
          confirmTarget?.accountStatus === 'active'
            ? 'Suspend Account'
            : 'Reactivate Account'
        }
        destructive={confirmTarget?.accountStatus === 'active'}
        onConfirm={() => void handleToggleStatus()}
        onCancel={() => setConfirmTarget(null)}
      />
    </AdminShell>
  );
}
