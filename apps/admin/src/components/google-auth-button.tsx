'use client';

import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminApi } from '@/lib/api';
import { signInWithGoogleFirebase } from '@/lib/firebase';
import { type AdminProfile, useAdminStore } from '@/store/admin.store';

function GoogleGIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29a7.17 7.17 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.84 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function GoogleAuthButton({
  label = 'Continue with Google',
  onError,
}: {
  label?: string;
  onError?: (msg: string) => void;
}) {
  const router = useRouter();
  const setAdmin = useAdminStore((s) => s.setAdmin);
  const pushToast = useAdminStore((s) => s.pushToast);
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    onError?.('');
    setLoading(true);
    try {
      const idToken = await signInWithGoogleFirebase();
      const res = await adminApi.post('/admin/auth/google', { idToken });
      const data = res.data.data as {
        accessToken: string;
        refreshToken?: string;
        isNewAccount?: boolean;
        admin: AdminProfile;
      };
      setAdmin(data.admin, data.accessToken, data.refreshToken);
      const isTeacher = data.admin.adminRole === 'teacher';
      const needsProfileOrVerify =
        isTeacher &&
        (data.admin.profileCompleted === false ||
          data.admin.teacherVerificationStatus !== 'approved');
      pushToast({
        title: `Welcome, ${data.admin.name}`,
        description:
          isTeacher && data.admin.profileCompleted === false
            ? 'Complete your profile for verification.'
            : isTeacher && data.admin.teacherVerificationStatus !== 'approved'
              ? 'Your profile is awaiting verification.'
              : 'Signed in successfully.',
      });
      router.replace(
        needsProfileOrVerify ? '/profile' : isTeacher ? '/courses' : '/',
      );
    } catch (err) {
      let message = 'Google sign-in failed. Please try again.';
      if (axios.isAxiosError(err)) {
        message =
          (err.response?.data as { message?: string } | undefined)?.message ??
          message;
      } else if (err instanceof Error) {
        if (err.message.includes('auth/popup-closed-by-user')) {
          message = 'Sign-in was cancelled. Please try again.';
        } else if (
          err.message.includes('auth/unauthorized-domain') ||
          err.message.includes('auth/operation-not-allowed')
        ) {
          message = 'Google sign-in is currently unavailable. Please try again later.';
        } else {
          message = 'Unable to sign in with Google. Please try again.';
        }
      }
      onError?.(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      disabled={loading}
      onClick={() => void handleGoogleSignIn()}
      className="flex w-full items-center justify-center gap-2.5 rounded-full border border-[#DDDFE2] bg-white py-2.5 text-sm font-bold text-[#1C1E21] shadow-2xs transition-colors hover:bg-[#F5F6F7] disabled:opacity-60 dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1] dark:hover:bg-[#303234]"
    >
      <GoogleGIcon />
      <span>{loading ? 'Connecting with Google...' : label}</span>
    </button>
  );
}
