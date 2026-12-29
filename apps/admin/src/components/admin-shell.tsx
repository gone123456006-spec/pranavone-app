'use client';

import {
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderTree,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ui';
import { adminApi, refreshAdminAccessToken } from '@/lib/api';
import {
  type AdminProfile,
  type TeacherAccountSummary,
  canAccessModule,
  hasStoredAdminSession,
  useAdminStore,
} from '@/store/admin.store';

const MAIN_ADMIN_NAV_ITEMS = [
  { key: 'dashboard', label: 'Overview', href: '/', icon: LayoutDashboard },
  { key: 'teachers', label: 'Teachers', href: '/teachers', icon: GraduationCap },
  { key: 'courses', label: 'Courses', href: '/courses', icon: BookOpen },
  {
    key: 'course-content',
    label: 'Course Content',
    href: '/course-content',
    icon: FolderTree,
  },
  {
    key: 'uploads',
    label: 'Uploads',
    href: '/uploads',
    icon: Upload,
  },
  {
    key: 'live-studio',
    label: 'Live Studio',
    href: '/live-studio',
    icon: Radio,
  },
  { key: 'students', label: 'Students', href: '/students', icon: Users },
  {
    key: 'notifications',
    label: 'Notifications',
    href: '/notifications',
    icon: Bell,
  },
  { key: 'analytics', label: 'Analytics', href: '/analytics', icon: BarChart3 },
  {
    key: 'app-management',
    label: 'App Management',
    href: '/app-management',
    icon: Smartphone,
  },
  {
    key: 'admin-users',
    label: 'Admin Users',
    href: '/admin-users',
    icon: ShieldCheck,
  },
  { key: 'settings', label: 'Settings', href: '/settings', icon: Settings },
] as const;

const TEACHER_STUDIO_NAV_ITEMS = [
  { key: 'courses', label: 'Courses', href: '/courses', icon: BookOpen },
  { key: 'course-content', label: 'Content', href: '/course-content', icon: FolderTree },
  { key: 'uploads', label: 'Uploads', href: '/uploads', icon: Upload },
  { key: 'live-studio', label: 'Live Classes', href: '/live-studio', icon: Radio },
  { key: 'profile', label: 'Profile', href: '/profile', icon: UserCircle2 },
] as const;

const TEACHER_ALLOWED_PATHS = ['/courses', '/course-content', '/uploads', '/live-studio', '/profile'];

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Main Admin',
  teacher: 'Teacher',
  course_manager: 'Course Manager',
  student_manager: 'Student Manager',
  notification_manager: 'Notification Manager',
};

function AccountAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs';
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        className={`${dim} shrink-0 rounded-full border border-[#E5E7EB] object-cover dark:border-[#2F2F2F]`}
      />
    );
  }
  return (
    <div
      className={`${dim} flex shrink-0 items-center justify-center rounded-full bg-[#E7F3FF] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]`}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const admin = useAdminStore((s) => s.admin);
  const checkedAuth = useAdminStore((s) => s.checkedAuth);
  const setAdmin = useAdminStore((s) => s.setAdmin);
  const hydrateAuth = useAdminStore((s) => s.hydrateAuth);
  const clearAdminAuth = useAdminStore((s) => s.clearAdminAuth);
  const isDark = useAdminStore((s) => s.isDark);
  const toggleDarkMode = useAdminStore((s) => s.toggleDarkMode);
  const hydrateTheme = useAdminStore((s) => s.hydrateTheme);
  const sidebarCollapsed = useAdminStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useAdminStore((s) => s.toggleSidebarCollapsed);
  const selectedTeacherId = useAdminStore((s) => s.selectedTeacherId);
  const setSelectedTeacherId = useAdminStore((s) => s.setSelectedTeacherId);
  const teachersList = useAdminStore((s) => s.teachersList);
  const setTeachersList = useAdminStore((s) => s.setTeachersList);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    hydrateTheme();
  }, [hydrateTheme]);

  const refreshMe = useCallback(async () => {
    const res = await adminApi.get('/admin/auth/me');
    const profile = res.data.data as AdminProfile;
    setAdmin(profile);
    return profile;
  }, [setAdmin]);

  useEffect(() => {
    let cancelled = false;

    // 1. Only redirect to /login if there is NO stored session at all
    //    (user has never logged in or explicitly clicked Logout).
    if (!hasStoredAdminSession()) {
      router.replace('/login');
      return;
    }

    // 2. Restore persisted session synchronously so refresh/offline never logs out.
    hydrateAuth();

    refreshMe()
      .then((profile) => {
        if (cancelled) return;
        setReconnecting(false);
        if (profile.adminRole === 'teacher') {
          if (profile.profileCompleted === false && pathname !== '/profile') {
            router.replace('/profile');
            return;
          }
          const onAllowedPath = TEACHER_ALLOWED_PATHS.some(
            (p) => pathname === p || pathname.startsWith(`${p}/`),
          );
          if (!onAllowedPath) {
            router.replace(
              profile.teacherVerificationStatus === 'approved'
                ? '/courses'
                : '/profile',
            );
            return;
          }
        }
        if (profile.adminRole === 'super_admin') {
          adminApi
            .get('/admin/teachers')
            .then((tRes) => {
              if (!cancelled) {
                setTeachersList((tRes.data.data as TeacherAccountSummary[]) ?? []);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (cancelled) return;
        // STRICT RULE: Never clear auth or redirect to /login on any error
        // (401, 403, 5xx, offline, or server restart).
        setReconnecting(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateAuth, pathname, refreshMe, router, setTeachersList]);

  // Silent background token renewal on reconnect, tab focus, and every 30 min
  useEffect(() => {
    const renewSilently = () => {
      if (!hasStoredAdminSession()) return;
      void refreshAdminAccessToken()
        .then(() => refreshMe())
        .then(() => setReconnecting(false))
        .catch(() => {});
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        renewSilently();
      }
    };

    window.addEventListener('online', renewSilently);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(renewSilently, 30 * 60 * 1000);

    return () => {
      window.removeEventListener('online', renewSilently);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [refreshMe]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };
    if (switcherOpen) {
      document.addEventListener('mousedown', onDocClick);
    }
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [switcherOpen]);

  const handleLogout = async () => {
    setLogoutOpen(false);
    try {
      await adminApi.post('/admin/auth/logout');
    } catch {
      // Ignore network errors during explicit logout
    }
    clearAdminAuth();
    pushToast({ title: 'Logged out' });
    router.replace('/login');
  };

  const handleCheckVerification = async () => {
    setCheckingVerify(true);
    try {
      const updated = await refreshMe();
      if (updated.teacherVerificationStatus === 'approved') {
        pushToast({
          title: 'Verified!',
          description: 'You can now create courses and host live classes.',
        });
        router.replace('/courses');
      } else {
        pushToast({
          title:
            updated.teacherVerificationStatus === 'rejected'
              ? 'Profile needs changes'
              : 'Still awaiting verification',
        });
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleSelectTeacherScope = (teacherId: string, label: string) => {
    setSelectedTeacherId(teacherId);
    setSwitcherOpen(false);
    pushToast({
      title: 'Workspace switched',
      description: label,
    });
    window.location.reload();
  };

  if (!checkedAuth || !admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F0F2F5] px-4 dark:bg-[#0F0F0F]">
        <div className="flex flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Pranavone" className="h-12 w-12 object-contain" />
          {reconnecting ? (
            <>
              <p className="text-sm font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                Reconnecting to Pranavone...
              </p>
              <p className="max-w-xs text-xs text-[#65676B] dark:text-[#AAAAAA]">
                You are still signed in. Check your connection and retry.
              </p>
              <button
                type="button"
                onClick={() => {
                  setReconnecting(false);
                  void refreshAdminAccessToken()
                    .then(() => refreshMe())
                    .catch(() => setReconnecting(true));
                }}
                className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-black px-4 py-2 text-xs font-bold text-white hover:opacity-90 dark:bg-white dark:text-black"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </>
          ) : null}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1. DEDICATED TEACHER STUDIO PANEL (Meta Ads Manager Left Sidebar Layout)
  // =========================================================================
  if (admin.adminRole === 'teacher') {
    const isVerified = admin.teacherVerificationStatus === 'approved';
    const isRejected = admin.teacherVerificationStatus === 'rejected';
    const showVerificationGate = !isVerified && pathname !== '/profile';
    const teacherAvatar = admin.avatarUrl ?? admin.teacherProfile?.avatarUrl;

    const renderTeacherSidebar = (collapsed: boolean) => (
      <div className="flex h-full flex-col justify-between bg-white px-2.5 py-3.5 dark:bg-[#181818]">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Brand Header */}
          <div
            className={`mb-3 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-1.5'
            }`}
          >
            <Link
              href={isVerified ? '/courses' : '/profile'}
              className="flex items-center gap-2.5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Pranavone"
                className="h-8 w-8 shrink-0 rounded-lg object-contain"
              />
              {!collapsed ? (
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
                    Pranavone
                  </p>
                  <p className="truncate text-[10.5px] font-semibold text-[#0866FF] dark:text-[#60A5FA]">
                    Teacher Studio
                  </p>
                </div>
              ) : null}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-1.5 text-[#65676B] lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Teacher Account Card */}
          {!collapsed ? (
            <Link
              href="/profile"
              onClick={() => setMobileOpen(false)}
              className="mb-3 flex items-center gap-2.5 rounded-xl border border-[#DDDFE2] bg-[#F5F6F7] px-2.5 py-2 transition-colors hover:bg-[#EBEDF0] dark:border-[#2F2F2F] dark:bg-[#242526] dark:hover:bg-[#303234]"
            >
              <AccountAvatar name={admin.name} avatarUrl={teacherAvatar} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                  {admin.name}
                </p>
                <p
                  className={`truncate text-[10px] font-bold ${
                    isVerified
                      ? 'text-[#057642] dark:text-[#4ADE80]'
                      : isRejected
                        ? 'text-[#DC2626]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                  }`}
                >
                  {isVerified
                    ? 'Verified Teacher'
                    : isRejected
                      ? 'Update Needed'
                      : 'Pending Verification'}
                </p>
              </div>
            </Link>
          ) : (
            <div className="mb-3 flex justify-center">
              <Link href="/profile" title={admin.name}>
                <AccountAvatar name={admin.name} avatarUrl={teacherAvatar} />
              </Link>
            </div>
          )}

          {/* Teacher Navigation Rail (Courses, Content, Live Classes, Profile ONLY) */}
          <nav className="space-y-0.5">
            {TEACHER_STUDIO_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const locked = !isVerified && item.key !== 'profile';
              return (
                <Link
                  key={item.key}
                  href={locked ? '/profile' : item.href}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center ${
                    collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                  } rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                      : locked
                        ? 'cursor-not-allowed text-[#9CA3AF] opacity-60'
                        : 'text-[#1C1E21] hover:bg-[#F2F3F5] dark:text-[#B0B3B8] dark:hover:bg-[#272727]'
                  }`}
                >
                  <Icon
                    className="h-4 w-4 shrink-0"
                    strokeWidth={active ? 2.4 : 2}
                  />
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Controls: Collapse + Logout */}
        <div className="border-t border-[#EBEDF0] pt-2.5 dark:border-[#272727]">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            className={`mb-1 hidden w-full items-center ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } rounded-xl py-2 text-xs font-semibold text-[#65676B] transition-colors hover:bg-[#F2F3F5] lg:flex dark:text-[#AAAAAA] dark:hover:bg-[#272727]`}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            title={collapsed ? 'Logout' : undefined}
            className={`flex w-full items-center ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } rounded-xl py-2.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/60 dark:hover:bg-[#3B1212]`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Logout</span> : null}
          </button>
        </div>
      </div>
    );

    return (
      <div className="min-h-screen overflow-x-hidden bg-[#F0F2F5] text-[#1C1E21] dark:bg-[#0F0F0F] dark:text-[#F1F1F1]">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-30 hidden border-r border-[#DDDFE2] transition-[width] duration-200 lg:block dark:border-[#272727] ${
            sidebarCollapsed ? 'w-[68px]' : 'w-64'
          }`}
        >
          {renderTeacherSidebar(sidebarCollapsed)}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 w-64 max-w-[82vw] border-r border-[#DDDFE2] dark:border-[#272727]">
              {renderTeacherSidebar(false)}
            </aside>
          </div>
        ) : null}

        {/* Main Content Area */}
        <div
          className={`min-w-0 transition-[padding] duration-200 ${
            sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-64'
          }`}
        >
          <header className="sticky top-0 z-20 border-b border-[#DDDFE2] bg-white/95 backdrop-blur-xs dark:border-[#272727] dark:bg-[#181818]/95">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="rounded-lg bg-[#F0F2F5] p-2 text-[#1C1E21] lg:hidden dark:bg-[#272727] dark:text-[#F1F1F1]"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-[#1C1E21] sm:text-xl dark:text-[#F1F1F1]">
                      {title}
                    </h1>
                    {isVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#057642] dark:bg-[#123524] dark:text-[#4ADE80]">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isRejected
                            ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-[#3B1212]'
                            : 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3B2608] dark:text-[#FBBF24]'
                        }`}
                      >
                        {isRejected ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {isRejected ? 'Update Needed' : 'Pending'}
                      </span>
                    )}
                  </div>
                  {subtitle ? (
                    <p className="truncate text-xs text-[#65676B] dark:text-[#AAAAAA]">
                      {subtitle}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {!showVerificationGate ? actions : null}
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F0F2F5] text-[#1C1E21] transition-colors hover:bg-[#E4E6EB] dark:bg-[#272727] dark:text-[#F1F1F1]"
                  aria-label="Toggle dark mode"
                  title={isDark ? 'Light mode' : 'Dark mode'}
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-7xl min-w-0 px-4 py-5 sm:px-6">
            {showVerificationGate ? (
              <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#DDDFE2] bg-white p-8 text-center shadow-xs dark:border-[#272727] dark:bg-[#181818]">
                <div
                  className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${
                    isRejected
                      ? 'bg-[#FEE2E2] text-[#DC2626]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  {isRejected ? (
                    <AlertCircle className="h-7 w-7" />
                  ) : (
                    <Clock className="h-7 w-7" />
                  )}
                </div>
                <h2 className="text-lg font-extrabold">
                  {isRejected
                    ? 'Profile Needs Update'
                    : 'Waiting for Admin Verification'}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#65676B] dark:text-[#AAAAAA]">
                  {isRejected
                    ? 'Please update your profile details and save to resubmit for verification.'
                    : 'Once your teacher account is verified, you can create courses and start live classes.'}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    href="/profile"
                    className="rounded-lg bg-[#0866FF] px-5 py-2.5 text-xs font-bold text-white hover:opacity-90"
                  >
                    Edit Profile
                  </Link>
                  <button
                    type="button"
                    disabled={checkingVerify}
                    onClick={() => void handleCheckVerification()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDDFE2] px-4 py-2.5 text-xs font-bold hover:bg-[#F5F6F7] dark:border-[#2F2F2F] dark:hover:bg-[#272727]"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${checkingVerify ? 'animate-spin' : ''}`}
                    />
                    <span>Check Status</span>
                  </button>
                </div>
              </div>
            ) : (
              children
            )}
          </main>
        </div>

        <ConfirmDialog
          open={logoutOpen}
          title="Log out?"
          description="Your session will be closed on this browser. Active video uploads will keep running safely in the background."
          confirmLabel="Log out"
          destructive
          onConfirm={() => void handleLogout()}
          onCancel={() => setLogoutOpen(false)}
        />
      </div>
    );
  }

  // =========================================================================
  // 2. MAIN ADMIN PANEL (Meta Ads Manager Style — Visible ONLY to Admins)
  // =========================================================================
  const isSuperAdmin = admin.adminRole === 'super_admin';
  const pendingTeachersCount = teachersList.filter(
    (t) => (t.teacherVerificationStatus ?? 'pending') === 'pending',
  ).length;
  const activeTeacherObj =
    isSuperAdmin && selectedTeacherId !== 'all'
      ? teachersList.find((t) => t.id === selectedTeacherId)
      : undefined;

  const activeWorkspaceName = activeTeacherObj
    ? activeTeacherObj.name
    : isSuperAdmin
      ? 'All Accounts'
      : admin.name;
  const activeWorkspaceAvatar = activeTeacherObj
    ? activeTeacherObj.avatarUrl
    : admin.avatarUrl ?? admin.teacherProfile?.avatarUrl;
  const activeWorkspaceId = activeTeacherObj
    ? activeTeacherObj.id.slice(-8).toUpperCase()
    : admin.id.slice(-8).toUpperCase();

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white px-2.5 py-3.5 dark:bg-[#181818]">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={`mb-3 flex items-center ${
            collapsed ? 'justify-center' : 'justify-between px-1.5'
          }`}
        >
          <Link href="/" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Pranavone"
              className="h-8 w-8 shrink-0 rounded-lg object-contain"
            />
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
                  Pranavone
                </p>
                <p className="truncate text-[10.5px] font-semibold text-[#0866FF] dark:text-[#60A5FA]">
                  Main Admin
                </p>
              </div>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[#65676B] lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Meta Ads Manager Account Switcher */}
        {!collapsed && isSuperAdmin ? (
          <div className="relative mb-3" ref={switcherRef}>
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-[#DDDFE2] bg-[#F5F6F7] px-2.5 py-2 text-left transition-colors hover:bg-[#EBEDF0] dark:border-[#2F2F2F] dark:bg-[#242526] dark:hover:bg-[#303234]"
            >
              {!activeTeacherObj ? (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0866FF] text-white">
                  <Building2 className="h-4 w-4" />
                </div>
              ) : (
                <AccountAvatar
                  name={activeWorkspaceName}
                  avatarUrl={activeWorkspaceAvatar}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[#1C1E21] dark:text-[#F1F1F1]">
                  {activeWorkspaceName}
                </p>
                <p className="truncate text-[10px] font-medium text-[#65676B] dark:text-[#AAAAAA]">
                  ID: {activeWorkspaceId} ·{' '}
                  {activeTeacherObj
                    ? 'Teacher'
                    : ROLE_LABELS[admin.adminRole] ?? admin.adminRole}
                </p>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#65676B] transition-transform ${
                  switcherOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {switcherOpen ? (
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-2xl border border-[#DDDFE2] bg-white shadow-xl dark:border-[#2F2F2F] dark:bg-[#242526]">
                <div className="border-b border-[#EBEDF0] px-3 py-2 dark:border-[#3A3B3C]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#B0B3B8]">
                    Filter by Teacher
                  </p>
                </div>

                <div className="max-h-64 overflow-y-auto p-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectTeacherScope('all', 'All Accounts')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                      selectedTeacherId === 'all'
                        ? 'bg-[#E7F3FF] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                        : 'text-[#1C1E21] hover:bg-[#F2F3F5] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]'
                    }`}
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0866FF] text-white">
                      <Building2 className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate">All Accounts</p>
                      <p className="truncate text-[10px] opacity-75">
                        {teachersList.length} teachers
                      </p>
                    </div>
                    {selectedTeacherId === 'all' ? (
                      <Check className="h-4 w-4 shrink-0" />
                    ) : null}
                  </button>

                  {teachersList.map((t) => {
                    const selected = selectedTeacherId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectTeacherScope(t.id, t.name)}
                        className={`mt-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-[#E7F3FF] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                            : 'text-[#1C1E21] hover:bg-[#F2F3F5] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]'
                        }`}
                      >
                        <AccountAvatar
                          name={t.name}
                          avatarUrl={t.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{t.name}</p>
                          <p className="truncate text-[10px] opacity-75">
                            {t.courseCount} courses ·{' '}
                            {t.teacherVerificationStatus ?? 'pending'}
                          </p>
                        </div>
                        {selected ? <Check className="h-4 w-4 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Main Admin Navigation Rail */}
        <nav className="space-y-0.5">
          {MAIN_ADMIN_NAV_ITEMS.map((item) => {
            const allowed = canAccessModule(admin.adminRole, item.key);
            if (!allowed) return null;
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const showPendingBadge =
              item.key === 'teachers' && pendingTeachersCount > 0;

            return (
              <Link
                key={item.key}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center ${
                  collapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3'
                } rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#E7F3FF] text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]'
                    : 'text-[#1C1E21] hover:bg-[#F2F3F5] dark:text-[#B0B3B8] dark:hover:bg-[#272727]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon
                    className="h-4 w-4 shrink-0"
                    strokeWidth={active ? 2.4 : 2}
                  />
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </div>
                {showPendingBadge && !collapsed ? (
                  <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {pendingTeachersCount}
                  </span>
                ) : showPendingBadge && collapsed ? (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#DC2626]" />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls */}
      <div className="border-t border-[#EBEDF0] pt-2.5 dark:border-[#272727]">
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          className={`mb-1 hidden w-full items-center ${
            collapsed ? 'justify-center px-2' : 'gap-3 px-3'
          } rounded-xl py-2 text-xs font-semibold text-[#65676B] transition-colors hover:bg-[#F2F3F5] lg:flex dark:text-[#AAAAAA] dark:hover:bg-[#272727]`}
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span>Collapse</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setLogoutOpen(true)}
          title={collapsed ? 'Logout' : undefined}
          className={`flex w-full items-center ${
            collapsed ? 'justify-center px-2' : 'gap-3 px-3'
          } rounded-xl py-2.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/60 dark:hover:bg-[#3B1212]`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Logout</span> : null}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F0F2F5] text-[#1C1E21] dark:bg-[#0F0F0F] dark:text-[#F1F1F1]">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden border-r border-[#DDDFE2] transition-[width] duration-200 lg:block dark:border-[#272727] ${
          sidebarCollapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] border-r border-[#DDDFE2] dark:border-[#272727]">
            {renderSidebarContent(false)}
          </aside>
        </div>
      ) : null}

      <div
        className={`min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-64'
        }`}
      >
        <header className="sticky top-0 z-20 border-b border-[#DDDFE2] bg-white/95 backdrop-blur-xs dark:border-[#272727] dark:bg-[#181818]/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg bg-[#F0F2F5] p-2 text-[#1C1E21] lg:hidden dark:bg-[#272727] dark:text-[#F1F1F1]"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-lg font-extrabold tracking-tight text-[#1C1E21] sm:text-xl dark:text-[#F1F1F1]">
                    {title}
                  </h1>
                  {activeTeacherObj ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F3FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                      <span>{activeTeacherObj.name}</span>
                      <button
                        type="button"
                        onClick={() => handleSelectTeacherScope('all', 'All Accounts')}
                        className="ml-0.5 rounded-full p-0.5 hover:bg-[#0866FF]/15"
                        title="Reset"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ) : null}
                </div>
                {subtitle ? (
                  <p className="truncate text-xs text-[#65676B] dark:text-[#AAAAAA]">
                    {subtitle}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {actions}
              <button
                type="button"
                onClick={toggleDarkMode}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F0F2F5] text-[#1C1E21] transition-colors hover:bg-[#E4E6EB] dark:bg-[#272727] dark:text-[#F1F1F1]"
                aria-label="Toggle dark mode"
                title={isDark ? 'Light mode' : 'Dark mode'}
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl min-w-0 px-4 py-5 sm:px-6">{children}</main>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        title="Log out?"
        description="Your current session will be closed on this browser. Any active video uploads will keep running safely."
        confirmLabel="Log out"
        destructive
        onConfirm={() => void handleLogout()}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
