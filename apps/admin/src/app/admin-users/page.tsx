'use client';

import {
  History,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { ConfirmDialog, EmptyState, SkeletonGrid } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { type AdminRole, useAdminStore } from '@/store/admin.store';

interface AdminAccountItem {
  id: string;
  name: string;
  email: string;
  adminRole: AdminRole;
  accountStatus: 'active' | 'suspended';
  lastLoginAt?: string | null;
  createdAt?: string;
}

interface AuditLogEntry {
  _id: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  actorName?: string;
  actorId?:
    | string
    | {
        _id: string;
        name?: string;
        email?: string;
        adminRole?: string;
      };
  ipAddress?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

const ROLE_OPTIONS: Array<{ value: AdminRole; label: string; summary: string }> = [
  {
    value: 'super_admin',
    label: 'Super Admin',
    summary: 'Full access to all modules, settings, roles & activity logs',
  },
  {
    value: 'course_manager',
    label: 'Course Manager',
    summary: 'Courses, live classes, sections, chapters, videos & PDFs',
  },
  {
    value: 'student_manager',
    label: 'Student Manager',
    summary: 'Student directory, profiles, status controls & CSV export',
  },
  {
    value: 'notification_manager',
    label: 'Notification Manager',
    summary: 'FCM push notification campaigns, scheduling & analytics',
  },
];

export default function AdminUsersPage() {
  const currentAdmin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [admins, setAdmins] = useState<AdminAccountItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminRole, setAdminRole] = useState<AdminRole>('course_manager');

  const [deleteTarget, setDeleteTarget] = useState<AdminAccountItem | null>(null);

  const loadData = useCallback(async () => {
    await Promise.resolve();
    try {
      const [usersRes, logsRes] = await Promise.all([
        adminApi.get('/admin/users'),
        adminApi.get('/admin/audit-logs'),
      ]);
      setAdmins((usersRes.data.data ?? []) as AdminAccountItem[]);
      setAuditLogs((logsRes.data.data ?? []) as AuditLogEntry[]);
    } catch {
      pushToast({
        title: 'Access denied or failed to load',
        description: 'Super Admin permissions are required to manage administrators.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!currentAdmin) return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentAdmin, loadData]);

  const handleCreateAdmin = async () => {
    if (name.trim().length < 2 || !email.includes('@') || password.length < 8) {
      pushToast({
        title: 'Invalid administrator details',
        description: 'Provide a full name, valid email, and password (8+ chars).',
        variant: 'error',
      });
      return;
    }

    setCreating(true);
    try {
      await adminApi.post('/admin/users', {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        adminRole,
      });
      pushToast({
        title: 'Administrator created',
        description: `${name.trim()} now has ${adminRole.replace('_', ' ')} access.`,
      });
      setName('');
      setEmail('');
      setPassword('');
      await loadData();
    } catch {
      pushToast({
        title: 'Could not create administrator',
        description: 'Email may already exist or inputs failed validation.',
        variant: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateRole = async (id: string, nextRole: AdminRole) => {
    try {
      await adminApi.patch(`/admin/users/${id}`, { adminRole: nextRole });
      pushToast({
        title: 'Role updated',
        description: 'Permissions updated.',
      });
      await loadData();
    } catch {
      pushToast({
        title: 'Role update failed',
        variant: 'error',
      });
    }
  };

  const handleToggleStatus = async (item: AdminAccountItem) => {
    const nextStatus = item.accountStatus === 'active' ? 'suspended' : 'active';
    try {
      await adminApi.patch(`/admin/users/${item.id}`, {
        accountStatus: nextStatus,
      });
      pushToast({
        title: `Administrator ${nextStatus}`,
        description: `${item.email} is now ${nextStatus}.`,
      });
      await loadData();
    } catch {
      pushToast({
        title: 'Cannot change status',
        description: 'You cannot suspend your own signed-in Super Admin account.',
        variant: 'error',
      });
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await adminApi.delete(`/admin/users/${target.id}`);
      pushToast({
        title: 'Administrator removed',
        description: `${target.email} was deleted.`,
      });
      await loadData();
    } catch {
      pushToast({
        title: 'Delete failed',
        description: 'You cannot delete your own active account.',
        variant: 'error',
      });
    }
  };

  return (
    <AdminShell
      title="Admin Users & Permissions"
      subtitle="Manage administrator roles, permissions, and activity logs"
    >
      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_OPTIONS.map((r) => {
            const count = admins.filter((a) => a.adminRole === r.value).length;
            return (
              <div
                key={r.value}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0A66C2] dark:text-[#3EA6FF]">
                    {r.label}
                  </span>
                  <ShieldCheck className="h-4 w-4 text-[#111827] dark:text-[#F1F1F1]" />
                </div>
                <p className="mt-2.5 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                  {count}
                </p>
                <p className="mt-1 text-[11px] leading-snug text-[#6B7280] dark:text-[#AAAAAA]">
                  {r.summary}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Admin + Current Administrators */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-4 dark:border-[#272727] dark:bg-[#181818]">
          <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Add Administrator
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
            Passwords are hashed with bcrypt and never exposed via APIs
          </p>

          <div className="mt-5 space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Full Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ananya Sharma"
                className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Official Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="manager@pranavone.in"
                className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Initial Password (min 8 characters) *
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Assigned Role
              </label>
              <select
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value as AdminRole)}
                className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateAdmin()}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-black px-5 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{creating ? 'Creating...' : 'Create Admin Account'}</span>
            </button>
          </div>
        </div>

        {/* Administrators Table */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-8 dark:border-[#272727] dark:bg-[#181818]">
          <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Authorized Administrators ({admins.length})
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
            Every API request is verified against active server-side role permissions
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-[11px] font-bold uppercase text-[#6B7280] dark:border-[#272727]">
                  <th className="pb-3 pr-4">Administrator</th>
                  <th className="pb-3 pr-4">Role</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Last Login</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                {admins.map((item) => {
                  const isSelf = item.id === currentAdmin?.id;
                  return (
                    <tr key={item.id}>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F1FA] text-xs font-bold text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]">
                            {item.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-[#111827] dark:text-[#F1F1F1]">
                              {item.name}{' '}
                              {isSelf ? (
                                <span className="text-[10px] font-semibold text-[#0A66C2]">
                                  (You)
                                </span>
                              ) : null}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">{item.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 pr-4">
                        <select
                          value={item.adminRole}
                          disabled={isSelf}
                          onChange={(e) =>
                            void handleUpdateRole(
                              item.id,
                              e.target.value as AdminRole,
                            )
                          }
                          className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-semibold disabled:opacity-60 dark:border-[#272727] dark:bg-[#212121]"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 pr-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            item.accountStatus === 'active'
                              ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#0F2E1D] dark:text-[#22C55E]'
                              : 'bg-[#FEE2E2] text-[#DC2626] dark:bg-[#3B1212]'
                          }`}
                        >
                          {item.accountStatus.toUpperCase()}
                        </span>
                      </td>

                      <td className="py-3.5 pr-4 text-[#6B7280]">
                        {item.lastLoginAt
                          ? new Date(item.lastLoginAt).toLocaleString()
                          : 'Never'}
                      </td>

                      <td className="py-3.5 text-right">
                        {!isSelf ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(item)}
                              className="rounded-full border border-[#E5E7EB] p-1.5 text-[#374151] hover:bg-[#F3F4F6] dark:border-[#272727] dark:text-[#D1D5DB] dark:hover:bg-[#272727]"
                              title={
                                item.accountStatus === 'active'
                                  ? 'Suspend account'
                                  : 'Reactivate account'
                              }
                            >
                              {item.accountStatus === 'active' ? (
                                <UserX className="h-3.5 w-3.5 text-[#DC2626]" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-[#057642]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="rounded-full border border-[#E5E7EB] p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/50 dark:border-[#272727]"
                              title="Delete administrator"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#9CA3AF]">Protected</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Audit Log Viewer */}
      <div className="mt-6 rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#0A66C2]" />
          <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Administrator Audit Log
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
          Every admin mutation (logins, course edits, status updates, CSV exports, notifications) is recorded
        </p>

        <div className="mt-4">
          {auditLogs.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title="No audit events yet"
              subtitle="Administrative actions will appear here chronologically."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[11px] font-bold uppercase text-[#6B7280] dark:border-[#272727]">
                    <th className="pb-3 pr-4">Timestamp</th>
                    <th className="pb-3 pr-4">Actor</th>
                    <th className="pb-3 pr-4">Action</th>
                    <th className="pb-3 pr-4">Resource</th>
                    <th className="pb-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                  {auditLogs.map((log) => {
                    const actorLabel =
                      typeof log.actorId === 'object' && log.actorId !== null
                        ? log.actorId.name || log.actorId.email || 'Admin'
                        : log.actorName ||
                          (log.metadata?.actorEmail as string | undefined) ||
                          'Administrator';
                    return (
                      <tr key={log._id}>
                        <td className="py-3 pr-4 whitespace-nowrap text-[#6B7280]">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 pr-4 font-bold text-[#111827] dark:text-[#F1F1F1]">
                          {actorLabel}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 font-mono text-[11px] font-bold text-[#111827] dark:bg-[#272727] dark:text-[#F1F1F1]">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-[#4B5563] dark:text-[#AAAAAA]">
                          {log.resourceType}
                          {log.resourceId ? ` · ${String(log.resourceId).slice(-8)}` : ''}
                        </td>
                        <td className="py-3 font-mono text-[11px] text-[#6B7280]">
                          {log.metadata
                            ? JSON.stringify(log.metadata).slice(0, 90)
                            : '—'}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Administrator Account?"
        description={`Are you sure you want to permanently revoke dashboard access for ${deleteTarget?.email ?? ''}?`}
        confirmLabel="Delete Admin"
        destructive
        onConfirm={() => void handleDeleteConfirmed()}
        onCancel={() => setDeleteTarget(null)}
      />
    </AdminShell>
  );
}
