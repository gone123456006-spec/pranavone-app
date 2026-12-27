'use client';

import {
  ArrowLeft,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  CreditCard,
  Mail,
  MapPin,
  Phone,
  Shield,
  Smartphone,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { SkeletonGrid } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface StudentDetail {
  id: string;
  studentId: string;
  name: string;
  phone: string;
  email: string;
  accountStatus: 'active' | 'suspended' | 'deleted';
  profileCompleted: boolean;
  subscriptionStatus: string;
  createdAt: string;
  lastLoginAt: string | null;
  profile: {
    avatarUrl: string;
    bio: string;
    state: string;
    city: string;
    educationLevel: string;
    subjects: string[];
    language: string;
  };
  device: {
    deviceName: string;
    platform: string;
    appVersion: string;
  };
  enrollments: Array<{
    _id: string;
    courseTitle: string;
    enrolledAt: string;
    paymentStatus: string;
  }>;
  payments: Array<{
    id: string;
    courseTitle: string;
    amount: number;
    currency: string;
    status: string;
    transactionId: string;
    paidAt: string;
  }>;
  loginHistory: Array<{
    id: string;
    deviceName: string;
    platform: string;
    appVersion: string;
    ip: string;
    revoked: boolean;
    createdAt: string;
    lastUsedAt: string;
  }>;
}

export default function StudentProfileDetailPage() {
  const params = useParams<{ id: string }>();
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchDetail = useCallback(async () => {
    if (!params.id) return;
    try {
      const res = await adminApi.get(`/admin/students/${params.id}`);
      setStudent(res.data.data as StudentDetail);
    } catch {
      // Handled by 401 interceptor
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void fetchDetail();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, fetchDetail]);

  const toggleStatus = async () => {
    if (!student) return;
    const next = student.accountStatus === 'active' ? 'suspended' : 'active';
    await adminApi.patch(`/admin/students/${student.id}/status`, {
      accountStatus: next,
    });
    pushToast({
      title: `Account ${next}`,
      description: `${student.name} status updated.`,
    });
    void fetchDetail();
  };

  return (
    <AdminShell
      title={student ? `${student.name} (${student.studentId})` : 'Student Profile'}
      subtitle="Complete student profile, enrollments, payments, device info, and login activity"
      actions={
        <Link
          href="/students"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-bold text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Students
        </Link>
      }
    >
      {loading || !student ? (
        <SkeletonGrid count={4} />
      ) : (
        <div className="space-y-6">
          {/* LinkedIn-style Profile Card matching Mobile Profile UI */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                {student.profile.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={student.profile.avatarUrl}
                    alt={student.name}
                    className="h-20 w-20 rounded-full border border-[#E5E7EB] object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#E8F1FA] text-2xl font-extrabold text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]">
                    {student.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                      {student.name}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        student.accountStatus === 'active'
                          ? 'bg-[#ECFDF5] text-[#057642]'
                          : 'bg-[#FEE2E2] text-[#DC2626]'
                      }`}
                    >
                      {student.accountStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#4B5563] dark:text-[#AAAAAA]">
                    {student.profile.educationLevel || 'Student'} |{' '}
                    {student.profile.state || 'India'}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#6B7280]">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-[#0A66C2]" />
                      {student.phone || 'Not linked'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5 text-[#0A66C2]" />
                      {student.email || 'No email provided'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#0A66C2]" />
                      {student.profile.state || 'India'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void toggleStatus()}
                className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold ${
                  student.accountStatus === 'active'
                    ? 'bg-[#FEE2E2] text-[#DC2626]'
                    : 'bg-[#057642] text-white'
                }`}
              >
                {student.accountStatus === 'active' ? (
                  <>
                    <Ban className="h-4 w-4" />
                    Suspend Account
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Reactivate Account
                  </>
                )}
              </button>
            </div>

            {/* Skills / Subjects matching Mobile Profile Blue Section */}
            <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-[#272727]">
              <p className="text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                Skills &amp; Exam Interests
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(student.profile.subjects.length > 0
                  ? student.profile.subjects
                  : ['General Studies']
                ).map((subj) => (
                  <span
                    key={subj}
                    className="rounded-full border border-[#0A66C2] bg-[#E8F1FA] px-3 py-1 text-xs font-bold text-[#0A66C2] dark:border-[#3EA6FF] dark:bg-[#1D2A38] dark:text-[#3EA6FF]"
                  >
                    {subj}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Account Metadata + Device & App Version */}
          <div className="grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#6B7280]">
                <Calendar className="h-4 w-4 text-[#0A66C2]" />
                ACCOUNT TIMELINE
              </div>
              <p className="text-xs text-[#6B7280]">
                Created:{' '}
                <strong className="text-[#111827] dark:text-[#F1F1F1]">
                  {new Date(student.createdAt).toLocaleString('en-IN')}
                </strong>
              </p>
              <p className="mt-1.5 text-xs text-[#6B7280]">
                Last Active:{' '}
                <strong className="text-[#111827] dark:text-[#F1F1F1]">
                  {student.lastLoginAt
                    ? new Date(student.lastLoginAt).toLocaleString('en-IN')
                    : 'Never'}
                </strong>
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#6B7280]">
                <Smartphone className="h-4 w-4 text-[#0A66C2]" />
                DEVICE &amp; APP VERSION
              </div>
              <p className="text-xs text-[#6B7280]">
                Device:{' '}
                <strong className="text-[#111827] dark:text-[#F1F1F1]">
                  {student.device.deviceName}
                </strong>
              </p>
              <p className="mt-1.5 text-xs text-[#6B7280]">
                Platform &amp; Version:{' '}
                <strong className="capitalize text-[#111827] dark:text-[#F1F1F1]">
                  {student.device.platform} · v{student.device.appVersion}
                </strong>
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#6B7280]">
                <Shield className="h-4 w-4 text-[#057642]" />
                SUBSCRIPTION &amp; PRIVACY
              </div>
              <p className="text-xs text-[#6B7280]">
                Subscription:{' '}
                <strong className="capitalize text-[#111827] dark:text-[#F1F1F1]">
                  {student.subscriptionStatus}
                </strong>
              </p>
              <p className="mt-1.5 text-[11px] text-[#057642]">
                Tokens, OTP hashes &amp; E2EE keys redacted
              </p>
            </div>
          </div>

          {/* Enrollments & Payment History */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-3 flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#0A66C2]" />
                <h3 className="text-sm font-bold">Course Enrollment History</h3>
              </div>
              {student.enrollments.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280]">
                  No paid course enrollments yet (accessing Free courses).
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272727]">
                  {student.enrollments.map((enr) => (
                    <div key={enr._id} className="flex justify-between py-2.5">
                      <span className="font-bold">{enr.courseTitle}</span>
                      <span className="text-[#6B7280]">
                        {new Date(enr.enrolledAt).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="mb-3 flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#057642]" />
                <h3 className="text-sm font-bold">Payment &amp; Subscription History</h3>
              </div>
              {student.payments.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280]">
                  No payment transactions recorded.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272727]">
                  {student.payments.map((pay) => (
                    <div key={pay.id} className="flex justify-between py-2.5">
                      <div>
                        <p className="font-bold">{pay.courseTitle}</p>
                        <p className="text-[11px] text-[#6B7280]">{pay.transactionId}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold">₹{pay.amount}</p>
                        <p className="text-[11px] uppercase text-[#057642]">{pay.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Login Activity History */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="mb-3 text-sm font-bold">
              Login &amp; Single-Device Session History
            </h3>
            {student.loginHistory.length === 0 ? (
              <p className="py-4 text-xs text-[#6B7280]">No device logins recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] text-[11px] uppercase text-[#6B7280] dark:border-[#272727]">
                    <tr>
                      <th className="py-2 pr-4">Device</th>
                      <th className="py-2 pr-4">Platform</th>
                      <th className="py-2 pr-4">App Version</th>
                      <th className="py-2 pr-4">Session State</th>
                      <th className="py-2 pr-4">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272727]">
                    {student.loginHistory.map((lh) => (
                      <tr key={lh.id}>
                        <td className="py-2.5 pr-4 font-semibold">{lh.deviceName}</td>
                        <td className="py-2.5 pr-4 capitalize">{lh.platform}</td>
                        <td className="py-2.5 pr-4">v{lh.appVersion}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                              lh.revoked
                                ? 'bg-[#F3F4F6] text-[#6B7280] dark:bg-[#272727]'
                                : 'bg-[#ECFDF5] text-[#057642]'
                            }`}
                          >
                            {lh.revoked ? 'Revoked' : 'Active'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[#6B7280]">
                          {new Date(lh.lastUsedAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminShell>
  );
}
