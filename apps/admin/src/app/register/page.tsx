'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { ToastViewport } from '@/components/ui';
import { hasStoredAdminSession, useAdminStore } from '@/store/admin.store';

export default function TeacherRegisterPage() {
  const router = useRouter();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!hasStoredAdminSession()) return;
    const restored = useAdminStore.getState().hydrateAuth();
    if (restored?.adminRole === 'teacher') {
      router.replace(
        restored.profileCompleted === false ||
          restored.teacherVerificationStatus !== 'approved'
          ? '/profile'
          : '/courses',
      );
    } else {
      router.replace('/');
    }
  }, [router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F5] px-4 py-10 dark:bg-[#0F0F0F]">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#DDDFE2] bg-white shadow-sm dark:border-[#272727] dark:bg-[#181818]">
        <div className="flex flex-col items-center bg-[#F5F6F7] px-6 pb-6 pt-8 text-center dark:bg-[#212121]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Pranavone Logo"
            className="mb-3 h-14 w-14 rounded-2xl bg-white p-1.5 shadow-xs object-contain"
          />
          <h1 className="text-xl font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
            Create Teacher Account
          </h1>
          <p className="mt-1 text-xs text-[#65676B] dark:text-[#AAAAAA]">
            Continue with your Google account
          </p>
        </div>

        <div className="space-y-4 p-6">
          <GoogleAuthButton
            label="Continue with Google"
            onError={(msg) => setError(msg)}
          />

          {error ? (
            <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#DC2626] dark:bg-[#3B1212]">
              {error}
            </p>
          ) : null}

          <div className="border-t border-[#EBEDF0] pt-4 text-center text-xs dark:border-[#272727]">
            <Link
              href="/login"
              className="font-bold text-[#0866FF] hover:underline dark:text-[#60A5FA]"
            >
              Back to Sign In
            </Link>
          </div>
        </div>
      </div>
      <ToastViewport />
    </div>
  );
}
