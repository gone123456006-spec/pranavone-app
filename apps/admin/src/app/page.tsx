'use client';

import {
  Activity,
  Bell,
  BookOpen,
  Download,
  FileText,
  PlayCircle,
  Radio,
  RefreshCw,
  Smartphone,
  UserCheck,
  UserMinus,
  Users,
  Video,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminShell } from '@/components/admin-shell';
import { AdminIllustration } from '@/components/illustrations';
import { EmptyState, MetaInfoBanner, SkeletonGrid } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface DashboardPayload {
  cards: {
    totalRegisteredStudents: number;
    activeStudents: number;
    inactiveStudents: number;
    totalCourses: number;
    ongoingCourses: number;
    recordedCourses: number;
    totalVideos: number;
    totalPdfs: number;
    totalAppDownloads: number;
    currentAppVersion: string;
    studentsLoggedInToday: number;
  };
  analytics: {
    daily: Array<{ label: string; registrations: number; activeUsers: number }>;
    weekly: Array<{ label: string; registrations: number }>;
    monthly: Array<{ label: string; registrations: number }>;
    totalEnrollments: number;
    popularCourses: Array<{
      id: string;
      title: string;
      courseType: 'Recorded' | 'Ongoing';
      targetClass: string;
      price: number;
      enrollments: number;
      status: string;
    }>;
  };
  recentStudents: Array<{
    id: string;
    name: string;
    phone: string;
    email: string;
    profileCompleted: boolean;
    accountStatus: string;
    platform: string;
    appVersion: string;
    createdAt: string;
  }>;
  recentLogins: Array<{
    id: string;
    studentName: string;
    phone: string;
    deviceName: string;
    platform: string;
    lastUsedAt: string;
  }>;
  latestNotifications: Array<{
    id: string;
    title: string;
    type: string;
    targetAudience: string;
    status: string;
    stats: {
      totalRecipients: number;
      deliveredCount: number;
      clickCount: number;
    };
    createdAt: string;
  }>;
}

export default function AdminDashboardPage() {
  const admin = useAdminStore((s) => s.admin);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/dashboard');
      setData(res.data.data as DashboardPayload);
    } catch {
      // 401 redirects to /login via interceptor; keep UI stable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void fetchDashboard();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, fetchDashboard]);

  const cards = data
    ? [
        {
          label: 'Students',
          value: data.cards.totalRegisteredStudents,
          icon: Users,
          accent: 'text-[#0866FF] bg-[#E7F3FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]',
        },
        {
          label: 'Active',
          value: data.cards.activeStudents,
          icon: UserCheck,
          accent: 'text-[#057642] bg-[#DCFCE7] dark:bg-[#132A1C] dark:text-[#22C55E]',
        },
        {
          label: 'Inactive',
          value: data.cards.inactiveStudents,
          icon: UserMinus,
          accent: 'text-[#DC2626] bg-[#FEE2E2] dark:bg-[#3B1212] dark:text-[#EF4444]',
        },
        {
          label: 'Today',
          value: data.cards.studentsLoggedInToday,
          icon: Activity,
          accent: 'text-[#1C1E21] bg-[#F0F2F5] dark:bg-[#272727] dark:text-[#F1F1F1]',
        },
        {
          label: 'Courses',
          value: data.cards.totalCourses,
          icon: BookOpen,
          accent: 'text-[#1C1E21] bg-[#F0F2F5] dark:bg-[#272727] dark:text-[#F1F1F1]',
        },
        {
          label: 'Live',
          value: data.cards.ongoingCourses,
          icon: Radio,
          accent: 'text-[#DC2626] bg-[#FEE2E2] dark:bg-[#3B1212] dark:text-[#EF4444]',
        },
        {
          label: 'Recorded',
          value: data.cards.recordedCourses,
          icon: PlayCircle,
          accent: 'text-[#0866FF] bg-[#E7F3FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]',
        },
        {
          label: 'Videos',
          value: data.cards.totalVideos,
          icon: Video,
          accent: 'text-[#1C1E21] bg-[#F0F2F5] dark:bg-[#272727] dark:text-[#F1F1F1]',
        },
        {
          label: 'PDFs',
          value: data.cards.totalPdfs,
          icon: FileText,
          accent: 'text-[#057642] bg-[#DCFCE7] dark:bg-[#132A1C] dark:text-[#22C55E]',
        },
        {
          label: 'Downloads',
          value: data.cards.totalAppDownloads.toLocaleString('en-IN'),
          icon: Download,
          accent: 'text-[#0866FF] bg-[#E7F3FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]',
        },
        {
          label: 'Version',
          value: `v${data.cards.currentAppVersion}`,
          icon: Smartphone,
          accent: 'text-[#1C1E21] bg-[#F0F2F5] dark:bg-[#272727] dark:text-[#F1F1F1]',
        },
      ]
    : [];

  const chartSeries =
    range === 'daily'
      ? data?.analytics.daily ?? []
      : range === 'weekly'
        ? data?.analytics.weekly ?? []
        : data?.analytics.monthly ?? [];

  return (
    <AdminShell
      title="Overview"
      actions={
        <button
          type="button"
          onClick={() => void fetchDashboard()}
          title="Refresh"
          aria-label="Refresh overview"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDDFE2] bg-white text-[#1C1E21] transition-colors hover:bg-[#F0F2F5] dark:border-[#2F2F2F] dark:bg-[#242526] dark:text-[#F1F1F1]"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      }
    >
      <MetaInfoBanner
        title="Pranavone Admin Overview"
        description="Track student registrations, active courses, live sessions, and video uploads in real time. Changes sync automatically with the student mobile app."
      />
      {loading && !data ? (
        <SkeletonGrid count={8} />
      ) : data ? (
        <div className="space-y-6">
          {/* Meta Ads-Style Performance Overview Card */}
          <section className="rounded-xl border border-[#DDDFE2] bg-white p-5 shadow-2xs dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
                  Performance overview
                </h2>
                <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#AAAAAA]">
                  Compared with live student and course activity
                </p>
              </div>
              <div className="inline-flex overflow-hidden rounded-lg border border-[#CCD0D5] bg-white dark:border-[#3A3B3C] dark:bg-[#242526]">
                {([
                  { key: 'daily', label: 'Daily' },
                  { key: 'weekly', label: 'Last 7 days' },
                  { key: 'monthly', label: 'Last 30 days' },
                ] as const).map((item, idx) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setRange(item.key)}
                    className={`px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      idx > 0 ? 'border-l border-[#CCD0D5] dark:border-[#3A3B3C]' : ''
                    } ${
                      range === item.key
                        ? 'bg-[#E4E6EB] text-[#1C1E21] dark:bg-[#3A3B3C] dark:text-white'
                        : 'text-[#4B4F56] hover:bg-[#F5F6F7] dark:text-[#AAAAAA] dark:hover:bg-[#2E2F31]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3">
              <span className="inline-flex items-center rounded-full bg-[#E7F3FF] px-3 py-1 text-xs font-semibold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                All courses &amp; students
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.label}
                    className="flex min-h-[104px] flex-col justify-between rounded-lg border border-[#DDDFE2] bg-white p-4 transition-colors hover:border-[#BCC0C4] dark:border-[#2F2F2F] dark:bg-[#1F2022]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium text-[#4B4F56] dark:text-[#CBD5E1]">
                        {card.label}
                      </p>
                      <Icon className="h-4 w-4 shrink-0 text-[#65676B] dark:text-[#9CA3AF]" />
                    </div>
                    <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
                      {card.value}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Meta Ads-Style Guidance Card (below Performance overview) */}
          <section className="flex flex-col justify-between gap-4 overflow-hidden rounded-xl border border-[#DDDFE2] bg-white p-5 sm:flex-row sm:items-center dark:border-[#272727] dark:bg-[#181818]">
            <div className="max-w-lg space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#E7F3FF] px-3 py-1 text-[11px] font-bold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                Quick Start Guide
              </div>
              <h2 className="text-base font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                Grow your learning platform faster
              </h2>
              <p className="text-xs leading-relaxed text-[#4B4F56] dark:text-[#AAAAAA]">
                Create courses, verify teacher accounts, and upload compressed HD videos that auto-publish in the background.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/courses"
                  className="rounded-lg bg-[#0866FF] px-4 py-2 text-xs font-bold text-white hover:opacity-95"
                >
                  Manage Courses
                </Link>
                <Link
                  href="/uploads"
                  className="rounded-lg border border-[#CCD0D5] px-4 py-2 text-xs font-semibold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#3A3B3C] dark:text-[#F1F1F1]"
                >
                  Open Uploads
                </Link>
              </div>
            </div>
            <AdminIllustration
              variant="overview"
              className="h-28 w-auto shrink-0 sm:h-32"
            />
          </section>

          {/* Registrations & Active Users Chart + Popular Courses Chart */}
          <section className="grid gap-5 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 lg:col-span-2 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
                    Student Registrations &amp; Active Logins
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#AAAAAA]">
                    Daily, weekly, and monthly student onboarding activity
                  </p>
                </div>
                <div className="inline-flex rounded-full bg-[#F3F4F6] p-1 dark:bg-[#272727]">
                  {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`rounded-full px-3 py-1 text-xs font-bold capitalize transition-colors ${
                        range === r
                          ? 'bg-black text-white dark:bg-white dark:text-black'
                          : 'text-[#6B7280] hover:text-[#111827] dark:text-[#AAAAAA]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" opacity={0.4} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="registrations"
                      name="Registrations"
                      stroke="#0A66C2"
                      fill="#E8F1FA"
                      strokeWidth={2.5}
                    />
                    {range === 'daily' ? (
                      <Area
                        type="monotone"
                        dataKey="activeUsers"
                        name="Active Logins"
                        stroke="#057642"
                        fill="#ECFDF5"
                        strokeWidth={2}
                      />
                    ) : null}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
                    Most Popular Courses
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#AAAAAA]">
                    Course enrollment statistics
                  </p>
                </div>
                <Link
                  href="/courses"
                  className="text-xs font-bold text-[#0A66C2] hover:underline dark:text-[#3EA6FF]"
                >
                  Manage
                </Link>
              </div>

              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.analytics.popularCourses}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      dataKey="targetClass"
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="enrollments"
                      name="Students Enrolled"
                      fill="#111827"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-3 space-y-2">
                {data.analytics.popularCourses.slice(0, 3).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="truncate pr-2 font-semibold text-[#111827] dark:text-[#F1F1F1]">
                      {c.title}
                    </span>
                    <span className="shrink-0 font-bold text-[#057642] dark:text-[#22C55E]">
                      {c.enrollments} students
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Bottom 3 Panels: Recent Registrations, Recent Logins, Latest Notifications */}
          <section className="grid gap-5 lg:grid-cols-3">
            {/* Recent Student Registrations */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-3.5 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
                  Recent Student Registrations
                </h2>
                <Link
                  href="/students"
                  className="text-xs font-bold text-[#0A66C2] hover:underline dark:text-[#3EA6FF]"
                >
                  View all
                </Link>
              </div>

              {data.recentStudents.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280]">
                  No student registrations yet. Sign in from the mobile app to see live records.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                  {data.recentStudents.map((st) => (
                    <Link
                      key={st.id}
                      href={`/students/${st.id}`}
                      className="flex items-center justify-between py-2.5 hover:opacity-80"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                          {st.name}
                        </p>
                        <p className="truncate text-[11px] text-[#6B7280]">
                          {st.phone || st.email} · v{st.appVersion}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          st.accountStatus === 'active'
                            ? 'bg-[#ECFDF5] text-[#057642] dark:bg-[#132A1C] dark:text-[#22C55E]'
                            : 'bg-[#FEE2E2] text-[#DC2626]'
                        }`}
                      >
                        {st.accountStatus}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Login Activity */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <h2 className="mb-3.5 text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
                Recent Login Activity
              </h2>
              {data.recentLogins.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280]">
                  No active device sessions recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                  {data.recentLogins.map((lg) => (
                    <div
                      key={lg.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                          {lg.studentName}
                        </p>
                        <p className="truncate text-[11px] text-[#6B7280]">
                          {lg.deviceName} ({lg.platform})
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#6B7280]">
                        {new Date(lg.lastUsedAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest Notifications Sent */}
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-3.5 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
                  Latest Notifications Sent
                </h2>
                <Link
                  href="/notifications"
                  className="text-xs font-bold text-[#0A66C2] hover:underline dark:text-[#3EA6FF]"
                >
                  Send new
                </Link>
              </div>

              {data.latestNotifications.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center">
                  <Bell className="mb-2 h-5 w-5 text-[#9CA3AF]" />
                  <p className="text-xs text-[#6B7280]">
                    No push campaigns dispatched yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                  {data.latestNotifications.map((n) => (
                    <div key={n.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                          {n.title}
                        </p>
                        <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-bold uppercase text-[#374151] dark:bg-[#272727] dark:text-[#AAAAAA]">
                          {n.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6B7280]">
                        Delivered: {n.stats.deliveredCount}/{n.stats.totalRecipients} · Clicks:{' '}
                        {n.stats.clickCount}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <EmptyState
          variant="error"
          icon={<Activity className="h-4 w-4" />}
          title="Could not load overview data"
          subtitle="Check your connection or backend status and try refreshing."
          action={
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="rounded-lg bg-[#0866FF] px-4 py-2 text-xs font-bold text-white hover:opacity-95"
            >
              Retry
            </button>
          }
        />
      )}
    </AdminShell>
  );
}
