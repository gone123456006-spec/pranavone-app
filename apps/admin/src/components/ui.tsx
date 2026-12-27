'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Sparkles,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useAdminStore } from '@/store/admin.store';

export interface CourseCardPreviewProps {
  title: string;
  targetClass: string;
  category?: string;
  language: string;
  courseType: 'Recorded' | 'Ongoing';
  startedOnText: string;
  price: number;
  isFree?: boolean;
  instructorName?: string;
  durationText?: string;
  lessonsCount?: number;
  thumbnailUrl?: string;
  bannerBg?: string;
  bannerAccent?: string;
  isLive?: boolean;
  onAction?: () => void;
  actionLabel?: string;
}

/**
 * Exact replica of the React Native Student App Course Card (`apps/mobile/src/app/courses.tsx`):
 * - 16:9 YouTube-sized banner with thumbnail or soft geometric SVG + category/language sparkle tag + duration pill + red LIVE badge
 * - Class label + Language pill
 * - Bold Course Title
 * - Ongoing (red dot) / Recorded (dark dot) + Started on date
 * - Diagonal rupee strikethrough + green FREE text (when free) or ₹ price + blue-outlined "Watch Videos" button (no arrow)
 */
export function StudentAppCourseCard({
  title,
  targetClass,
  category = 'Physics',
  language,
  courseType,
  startedOnText,
  price,
  isFree = false,
  instructorName = 'Pranavone Faculty',
  durationText = '12h',
  lessonsCount = 0,
  thumbnailUrl,
  bannerBg = '#FFF4E6',
  bannerAccent = '#C2410C',
  isLive = false,
  onAction,
  actionLabel = 'Watch Videos',
}: CourseCardPreviewProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xs transition-all hover:shadow-md dark:border-[#272727] dark:bg-[#181818]">
      {/* 16:9 YouTube-aspect Banner */}
      <div
        className="relative aspect-video w-full overflow-hidden"
        style={{ backgroundColor: bannerBg }}
      >
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt={title}
            className="h-full w-full object-cover"
          />
        ) : (
          <>
            <svg
              viewBox="0 0 320 180"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 h-full w-full"
            >
              <rect width="320" height="180" fill={bannerBg} />
              <circle
                cx="265"
                cy="40"
                r="64"
                fill={bannerAccent}
                fillOpacity="0.12"
              />
              <circle
                cx="52"
                cy="150"
                r="52"
                fill={bannerAccent}
                fillOpacity="0.1"
              />
              <path
                d="M210 180C210 142 235 122 260 122C285 122 310 142 310 180Z"
                fill={bannerAccent}
                fillOpacity="0.18"
              />
            </svg>
            <div className="relative z-10 flex h-full flex-col justify-between p-4">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold tracking-wide">
                <Sparkles className="h-3 w-3" style={{ color: bannerAccent }} />
                <span style={{ color: bannerAccent }}>
                  {category.toUpperCase()} · {language}
                </span>
              </div>
              <div>
                <h4 className="line-clamp-2 text-base font-extrabold leading-snug text-[#111827]">
                  {title || 'Untitled Course'}
                </h4>
                <p className="mt-1 text-xs font-medium text-[#4B5563]">
                  {instructorName} · {lessonsCount} Lectures
                </p>
              </div>
            </div>
          </>
        )}

        {/* Duration Pill */}
        <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white">
          {durationText}
        </span>

        {/* Red LIVE Badge */}
        {isLive ? (
          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#DC2626] px-2.5 py-1 text-[11px] font-bold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            LIVE
          </span>
        ) : null}
      </div>

      {/* Card Body matching Student App */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
            {targetClass || 'Class 11'}
          </span>
          <span className="rounded-md border border-[#E5E7EB] bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#4B5563] dark:border-[#272727] dark:bg-[#272727] dark:text-[#AAAAAA]">
            {language || 'Hinglish'}
          </span>
        </div>

        <h3 className="mt-1.5 line-clamp-2 text-[16px] font-bold leading-snug text-[#111827] dark:text-[#F1F1F1]">
          {title || 'Untitled Course'}
        </h3>

        <div className="mt-2 flex items-center gap-2 text-xs text-[#4B5563] dark:text-[#AAAAAA]">
          <span
            className={`h-2 w-2 rounded-full ${
              courseType === 'Ongoing' ? 'bg-[#DC2626]' : 'bg-[#6B7280]'
            }`}
          />
          <span>
            <strong className="font-semibold text-[#111827] dark:text-[#F1F1F1]">
              {courseType}
            </strong>
            {'  |  '}
            Started on {startedOnText || "Dec'26"}
          </span>
          {isLive ? (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626] dark:border-[#272727] dark:bg-[#3B1212]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
              LIVE
            </span>
          ) : null}
        </div>

        <div className="mt-3.5 flex items-center justify-between border-t border-[#E5E7EB] pt-3 dark:border-[#272727]">
          {isFree || price === 0 ? (
            <div className="flex items-center gap-2">
              {price > 0 ? (
                <span className="diagonal-strike text-sm font-semibold text-[#6B7280]">
                  ₹{price}
                </span>
              ) : null}
              <span className="text-sm font-extrabold text-[#057642] dark:text-[#22C55E]">
                FREE
              </span>
            </div>
          ) : (
            <span className="text-base font-extrabold text-[#111827] dark:text-[#F1F1F1]">
              ₹{price}
            </span>
          )}

          {/* Exact Blue-Outlined Watch Videos button (no trailing arrow) */}
          <button
            type="button"
            onClick={onAction}
            className="rounded-full border-[1.5px] border-[#0A66C2] bg-transparent px-4 py-1.5 text-xs font-bold text-[#0A66C2] transition-colors hover:bg-[#E8F1FA] dark:border-[#3EA6FF] dark:text-[#3EA6FF] dark:hover:bg-[#1D2A38]"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useAdminStore((s) => s.toasts);
  const dismissToast = useAdminStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2.5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex items-start gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-lg dark:border-[#272727] dark:bg-[#212121]"
        >
          {t.variant === 'error' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
          ) : t.variant === 'info' ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0A66C2]" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#057642]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
              {t.title}
            </p>
            {t.description ? (
              <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#AAAAAA]">
                {t.description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-[#9CA3AF] hover:text-[#111827] dark:hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl dark:border-[#272727] dark:bg-[#181818]">
        <h3 className="text-base font-bold text-[#111827] dark:text-[#F1F1F1]">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#4B5563] dark:text-[#AAAAAA]">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-[#E5E7EB] px-4 py-2 text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6] dark:border-[#272727] dark:text-[#F1F1F1] dark:hover:bg-[#272727]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-full px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 ${
              destructive
                ? 'bg-[#DC2626]'
                : 'bg-black dark:bg-white dark:text-black'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-28 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]"
        >
          <div className="h-3 w-24 rounded bg-[#E5E7EB] dark:bg-[#272727]" />
          <div className="mt-4 h-7 w-16 rounded bg-[#E5E7EB] dark:bg-[#272727]" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D1D5DB] bg-white px-6 py-12 text-center dark:border-[#272727] dark:bg-[#181818]">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F4F6] text-[#111827] dark:bg-[#272727] dark:text-[#F1F1F1]">
        {icon}
      </div>
      <h4 className="text-sm font-bold text-[#111827] dark:text-[#F1F1F1]">
        {title}
      </h4>
      <p className="mt-1 max-w-sm text-xs text-[#6B7280] dark:text-[#AAAAAA]">
        {subtitle}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
