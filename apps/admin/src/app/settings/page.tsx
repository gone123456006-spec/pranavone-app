'use client';

import {
  CheckCircle2,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import { canAccessModule, useAdminStore } from '@/store/admin.store';

const MODULES = [
  { key: 'dashboard', label: 'Account Overview' },
  { key: 'teachers', label: 'All Teachers' },
  { key: 'students', label: 'Students' },
  { key: 'courses', label: 'Courses & Batches' },
  { key: 'course-content', label: 'Course Content' },
  { key: 'live-studio', label: 'Live Studio' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'app-management', label: 'App Management' },
  { key: 'analytics', label: 'Analytics' },
  { key: 'admin-users', label: 'Admin Users' },
] as const;

const ROLE_TITLES: Record<string, string> = {
  super_admin: 'Super Admin',
  teacher: 'Teacher',
  course_manager: 'Course Manager',
  student_manager: 'Student Manager',
  notification_manager: 'Notification Manager',
};

export default function SettingsPage() {
  const admin = useAdminStore((s) => s.admin);
  const isDark = useAdminStore((s) => s.isDark);
  const toggleDarkMode = useAdminStore((s) => s.toggleDarkMode);

  return (
    <AdminShell title="Settings" subtitle="Account preferences and appearance">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-2xl border border-[#DDDFE2] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center gap-4">
              {admin?.avatarUrl ?? admin?.teacherProfile?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={admin?.avatarUrl ?? admin?.teacherProfile?.avatarUrl}
                  alt={admin?.name ?? 'User'}
                  className="h-14 w-14 rounded-full border border-[#DDDFE2] object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E7F3FF] text-xl font-extrabold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                  {(admin?.name ?? 'A').charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="text-base font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                  {admin?.name ?? 'Account'}
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#AAAAAA]">
                  {admin?.email}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#E7F3FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                  <ShieldCheck className="h-3 w-3" />
                  {ROLE_TITLES[admin?.adminRole ?? ''] ?? admin?.adminRole}
                </span>
              </div>
            </div>

            <div className="mt-5 border-t border-[#EBEDF0] pt-4 dark:border-[#272727]">
              <p className="text-xs font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                Workspace Access
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {MODULES.filter((m) => canAccessModule(admin?.adminRole, m.key)).map(
                  (m) => (
                    <div
                      key={m.key}
                      className="flex items-center gap-2 rounded-xl border border-[#EBEDF0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#1C1E21] dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#057642]" />
                      <span className="truncate font-medium">{m.label}</span>
                    </div>
                  ),
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-[#DDDFE2] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F0F2F5] dark:bg-[#272727]">
                  {isDark ? (
                    <Moon className="h-5 w-5 text-[#F1F1F1]" />
                  ) : (
                    <Sun className="h-5 w-5 text-[#1C1E21]" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                    Dark Mode
                  </h3>
                  <p className="text-xs text-[#65676B] dark:text-[#AAAAAA]">
                    Switch between light and dark appearance
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isDark}
                onClick={toggleDarkMode}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  isDark ? 'bg-white' : 'bg-black'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    isDark
                      ? 'translate-x-6 bg-[#0F0F0F]'
                      : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
