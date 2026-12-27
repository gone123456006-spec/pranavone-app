'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Save,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { SkeletonGrid } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface VersionBreakdownItem {
  version: string;
  users: number;
  isOutdated: boolean;
  belowMinimum: boolean;
}

interface AppConfigData {
  androidVersion: string;
  iosVersion: string;
  minSupportedVersion: string;
  latestVersion: string;
  totalDownloads: number;
  updateMode: 'none' | 'optional' | 'mandatory';
  announcementTitle: string;
  updateMessage: string;
  playStoreUrl: string;
  appStoreUrl: string;
}

export default function AppManagementPage() {
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<AppConfigData>({
    androidVersion: '1.0.0',
    iosVersion: '1.0.0',
    minSupportedVersion: '1.0.0',
    latestVersion: '1.0.0',
    totalDownloads: 0,
    updateMode: 'none',
    announcementTitle: 'New Update Available',
    updateMessage:
      'Upgrade Pranavone for smoother live classes, faster PDF downloads, and stability improvements.',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.pranavone.app',
    appStoreUrl: 'https://apps.apple.com/app/pranavone/id0000000000',
  });

  const [versionBreakdown, setVersionBreakdown] = useState<VersionBreakdownItem[]>([]);
  const [outdatedUsers, setOutdatedUsers] = useState(0);
  const [totalTrackedUsers, setTotalTrackedUsers] = useState(0);

  const loadConfig = useCallback(async () => {
    await Promise.resolve();
    try {
      const res = await adminApi.get('/admin/app-config');
      const payload = res.data.data as {
        config: AppConfigData;
        versionBreakdown: VersionBreakdownItem[];
        outdatedUsers: number;
        totalTrackedUsers: number;
      };
      if (payload.config) {
        setForm({
          androidVersion: payload.config.androidVersion ?? '1.0.0',
          iosVersion: payload.config.iosVersion ?? '1.0.0',
          minSupportedVersion: payload.config.minSupportedVersion ?? '1.0.0',
          latestVersion: payload.config.latestVersion ?? '1.0.0',
          totalDownloads: payload.config.totalDownloads ?? 0,
          updateMode: payload.config.updateMode ?? 'none',
          announcementTitle:
            payload.config.announcementTitle ?? 'New Update Available',
          updateMessage:
            payload.config.updateMessage ??
            'Upgrade to the latest version of Pranavone.',
          playStoreUrl:
            payload.config.playStoreUrl ??
            'https://play.google.com/store/apps/details?id=com.pranavone.app',
          appStoreUrl:
            payload.config.appStoreUrl ??
            'https://apps.apple.com/app/pranavone/id0000000000',
        });
      }
      setVersionBreakdown(payload.versionBreakdown ?? []);
      setOutdatedUsers(payload.outdatedUsers ?? 0);
      setTotalTrackedUsers(payload.totalTrackedUsers ?? 0);
    } catch {
      pushToast({
        title: 'Failed to load app configuration',
        description: 'Super Admin access is required for App Version Management.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void loadConfig();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, loadConfig]);

  const handleSave = async () => {
    if (
      !form.androidVersion.trim() ||
      !form.iosVersion.trim() ||
      !form.minSupportedVersion.trim() ||
      !form.latestVersion.trim()
    ) {
      pushToast({
        title: 'Version numbers required',
        description: 'Please enter valid semantic versions (e.g. 1.2.0).',
        variant: 'error',
      });
      return;
    }

    setSaving(true);
    try {
      await adminApi.put('/admin/app-config', {
        ...form,
        totalDownloads: Number(form.totalDownloads) || 0,
      });
      pushToast({
        title: 'App version policy saved',
        description: 'Synchronized immediately with student mobile installations.',
      });
      await loadConfig();
    } catch {
      pushToast({
        title: 'Could not save app config',
        description: 'Verify Store URLs are valid https:// links.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="App Version Management"
      subtitle="Monitor Android & iOS client installations, detect outdated versions, and publish update policies"
    >
      {loading ? (
        <SkeletonGrid count={6} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Current Android App Version</span>
              <Smartphone className="h-4 w-4 text-[#057642]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              v{form.androidVersion}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">Google Play release</p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Current iOS App Version</span>
              <Smartphone className="h-4 w-4 text-[#0A66C2]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              v{form.iosVersion}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">Apple App Store release</p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Minimum Supported Version</span>
              <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              v{form.minSupportedVersion}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Older builds prompt mandatory upgrade
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Latest Available Version</span>
              <CheckCircle2 className="h-4 w-4 text-[#057642]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#057642] dark:text-[#22C55E]">
              v{form.latestVersion}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Active policy: {form.updateMode.toUpperCase()}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Total Tracked Installations</span>
              <Download className="h-4 w-4 text-[#111827] dark:text-[#F1F1F1]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              {totalTrackedUsers.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Store downloads: {form.totalDownloads.toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] dark:text-[#AAAAAA]">
              <span>Users Running Outdated Versions</span>
              <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-3 text-2xl font-extrabold text-[#DC2626]">
              {outdatedUsers.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Detected via mobile client heartbeat
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Configuration Form */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 lg:col-span-7 dark:border-[#272727] dark:bg-[#181818]">
          <h2 className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
            Configure Version & Update Policy
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
            Student apps query `/api/v1/app-config` on startup to check update requirements
          </p>

          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Current Android Version
                </label>
                <input
                  type="text"
                  value={form.androidVersion}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, androidVersion: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Current iOS Version
                </label>
                <input
                  type="text"
                  value={form.iosVersion}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, iosVersion: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Minimum Supported Version
                </label>
                <input
                  type="text"
                  value={form.minSupportedVersion}
                  onChange={(e) =>
                    setForm((s) => ({
                      ...s,
                      minSupportedVersion: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Latest Available Version
                </label>
                <input
                  type="text"
                  value={form.latestVersion}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, latestVersion: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Total Store Downloads
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.totalDownloads}
                  onChange={(e) =>
                    setForm((s) => ({
                      ...s,
                      totalDownloads: Number.parseInt(e.target.value || '0', 10),
                    }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Update Enforcement Mode
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-2.5">
                {(
                  [
                    { key: 'none', label: 'No Prompt' },
                    { key: 'optional', label: 'Optional Update' },
                    { key: 'mandatory', label: 'Mandatory Update' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setForm((s) => ({ ...s, updateMode: opt.key }))}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                      form.updateMode === opt.key
                        ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
                        : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#374151] hover:bg-[#F3F4F6] dark:border-[#272727] dark:bg-[#212121] dark:text-[#D1D5DB]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Update Announcement Title
              </label>
              <input
                type="text"
                value={form.announcementTitle}
                onChange={(e) =>
                  setForm((s) => ({ ...s, announcementTitle: e.target.value }))
                }
                className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                Update Message
              </label>
              <textarea
                rows={3}
                value={form.updateMessage}
                onChange={(e) =>
                  setForm((s) => ({ ...s, updateMessage: e.target.value }))
                }
                className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Google Play Store URL
                </label>
                <input
                  type="url"
                  value={form.playStoreUrl}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, playStoreUrl: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-xs outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                  Apple App Store URL
                </label>
                <input
                  type="url"
                  value={form.appStoreUrl}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, appStoreUrl: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-xs outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>
            </div>

            <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272727]">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-2 rounded-full bg-black px-6 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving Policy...' : 'Publish App Policy'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Version Breakdown + Mobile Update Prompt Preview */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              Total Users on Each Version
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
              Live telemetry from student iOS and Android devices
            </p>

            <div className="mt-4 space-y-3">
              {versionBreakdown.length === 0 ? (
                <p className="py-4 text-xs text-[#6B7280]">
                  No student client installations recorded yet.
                </p>
              ) : (
                versionBreakdown.map((item) => {
                  const pct =
                    totalTrackedUsers > 0
                      ? Math.round((item.users / totalTrackedUsers) * 100)
                      : 0;
                  return (
                    <div
                      key={item.version}
                      className="rounded-xl border border-[#E5E7EB] p-3 dark:border-[#272727]"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                            v{item.version}
                          </span>
                          {item.belowMinimum ? (
                            <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                              Unsupported
                            </span>
                          ) : item.isOutdated ? (
                            <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                              Outdated
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#057642]">
                              Latest
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-[#374151] dark:text-[#D1D5DB]">
                          {item.users} users ({pct}%)
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F3F4F6] dark:bg-[#272727]">
                        <div
                          className={`h-full rounded-full ${
                            item.belowMinimum
                              ? 'bg-[#DC2626]'
                              : item.isOutdated
                                ? 'bg-[#F59E0B]'
                                : 'bg-[#057642]'
                          }`}
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Mobile Update Dialog Preview */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-[#272727] dark:bg-[#181818]">
            <h3 className="text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              Student App Update Prompt Preview
            </h3>
            <div className="mt-4 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-5 text-center dark:border-[#272727] dark:bg-[#0F0F0F]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Pranavone"
                className="mx-auto h-11 w-11 rounded-xl object-contain"
              />
              <p className="mt-3 text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                {form.announcementTitle || 'Update Available'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563] dark:text-[#AAAAAA]">
                {form.updateMessage}
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <a
                  href={form.playStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-black px-4 py-2.5 text-xs font-bold text-white dark:bg-white dark:text-black"
                >
                  <span>Update to v{form.latestVersion}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                {form.updateMode !== 'mandatory' ? (
                  <span className="text-[11px] font-semibold text-[#6B7280]">
                    {form.updateMode === 'optional'
                      ? 'Remind Me Later'
                      : 'Prompt currently disabled'}
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#DC2626]">
                    Mandatory update — older builds blocked
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
