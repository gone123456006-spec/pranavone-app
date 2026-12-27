'use client';

import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminShell } from '@/components/admin-shell';
import { SkeletonGrid } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface AnalyticsResponse {
  cards: {
    totalRegisteredStudents: number;
    activeStudents: number;
    inactiveStudents: number;
    totalCourses: number;
    ongoingCourses: number;
    recordedCourses: number;
  };
  analytics: {
    daily: Array<{ label: string; registrations: number; activeUsers: number }>;
    weekly: Array<{ label: string; registrations: number }>;
    monthly: Array<{ label: string; registrations: number }>;
    popularCourses: Array<{
      id: string;
      title: string;
      enrollments: number;
      courseType: string;
    }>;
  };
}

const PIE_COLORS = ['#057642', '#DC2626', '#0A66C2'];

export default function AnalyticsPage() {
  const admin = useAdminStore((s) => s.admin);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!admin) return;
    adminApi
      .get('/admin/dashboard')
      .then((res) => setData(res.data.data as AnalyticsResponse))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [admin]);

  const statusData = data
    ? [
        { name: 'Active Students', value: Math.max(data.cards.activeStudents, 1) },
        { name: 'Inactive/Suspended', value: data.cards.inactiveStudents },
      ]
    : [];

  return (
    <AdminShell
      title="Platform Analytics"
      subtitle="Registration velocity, active user retention, and course enrollment metrics"
    >
      {loading || !data ? (
        <SkeletonGrid count={4} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="mb-1 text-sm font-bold">Daily Registrations vs Active Logins</h3>
            <p className="mb-4 text-xs text-[#6B7280]">7-day real-time student trend</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.analytics.daily}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="registrations"
                    stroke="#0A66C2"
                    fill="#E8F1FA"
                    strokeWidth={2.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="activeUsers"
                    stroke="#057642"
                    fill="#ECFDF5"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="mb-1 text-sm font-bold">Monthly Growth</h3>
            <p className="mb-4 text-xs text-[#6B7280]">6-month student acquisition</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.analytics.monthly}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="registrations" fill="#000000" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="mb-1 text-sm font-bold">Course Enrollment Distribution</h3>
            <p className="mb-4 text-xs text-[#6B7280]">Top batches by enrolled students</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.analytics.popularCourses} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="title"
                    width={150}
                    tick={{ fontSize: 10.5 }}
                  />
                  <Tooltip />
                  <Bar dataKey="enrollments" fill="#0A66C2" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="mb-1 text-sm font-bold">Active vs Inactive Student Ratio</h3>
            <p className="mb-4 text-xs text-[#6B7280]">Account health overview</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {statusData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
