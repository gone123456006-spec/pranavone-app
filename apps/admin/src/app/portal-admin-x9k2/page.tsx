'use client';

import axios from 'axios';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ToastViewport } from '@/components/ui';
import { adminApi } from '@/lib/api';
import { signInWithGoogleFirebase } from '@/lib/firebase';
import {
  type AdminProfile,
  hasStoredAdminSession,
  useAdminStore,
} from '@/store/admin.store';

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

export default function SecretAdminLoginPage() {
  const router = useRouter();
  const setAdmin = useAdminStore((s) => s.setAdmin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (step === 1) {
      emailRef.current?.focus();
    } else if (step === 2) {
      passwordRef.current?.focus();
    }
  }, [step]);

  const handleNextEmail = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setStep(2);
  };

  const handleVerifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('Please enter your password.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await adminApi.post('/admin/auth/verify-credentials', {
        email: email.trim(),
        password,
      });
      const data = res.data.data as { challengeToken: string };
      setChallengeToken(data.challengeToken);
      setStep(3);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Invalid email or password.')
        : 'Invalid email or password.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleVerify = async () => {
    if (!challengeToken) {
      setStep(1);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const idToken = await signInWithGoogleFirebase();
      const res = await adminApi.post('/admin/auth/complete-google', {
        challengeToken,
        idToken,
      });
      const data = res.data.data as {
        accessToken: string;
        refreshToken?: string;
        admin: AdminProfile;
      };
      setAdmin(data.admin, data.accessToken, data.refreshToken);
      pushToast({
        title: `Welcome back, ${data.admin.name}`,
        description: 'Signed in successfully.',
      });
      router.replace('/');
    } catch (err) {
      let msg = 'Google verification failed. Please try again.';
      if (axios.isAxiosError(err)) {
        msg =
          (err.response?.data as { message?: string } | undefined)?.message ??
          msg;
      } else if (err instanceof Error && err.message.includes('auth/popup-closed-by-user')) {
        msg = 'Sign-in was cancelled. Please try again.';
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const progressPct = step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F0F2F5] px-4 py-10 dark:bg-[#0F0F0F]">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#DDDFE2] bg-white shadow-sm dark:border-[#272727] dark:bg-[#181818]">
        <div className="h-1 w-full bg-[#EBEDF0] dark:bg-[#272727]">
          <div
            className="h-full bg-[#0866FF] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex flex-col items-center bg-[#F5F6F7] px-6 pb-6 pt-8 text-center dark:bg-[#212121]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Pranavone Logo"
            className="mb-3 h-14 w-14 rounded-2xl bg-white p-1.5 shadow-xs object-contain"
          />
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0866FF] dark:text-[#60A5FA]">
            Step {step} of 3
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-[#1C1E21] dark:text-[#F1F1F1]">
            {step === 1
              ? 'Admin Sign In'
              : step === 2
                ? 'Enter Password'
                : 'Verify with Google'}
          </h1>
          <p className="mt-1 text-xs text-[#65676B] dark:text-[#AAAAAA]">
            {step === 1
              ? 'Enter your email address'
              : step === 2
                ? 'Enter your password'
                : 'Complete sign-in with your Google account'}
          </p>
        </div>

        <div className="p-6">
          {step === 1 ? (
            <form onSubmit={handleNextEmail} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Email
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-3 focus-within:border-[#0866FF] dark:border-[#272727] dark:bg-[#121212]">
                  <Mail className="h-4 w-4 text-[#6B7280]" />
                  <input
                    ref={emailRef}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter your email"
                    className="w-full bg-transparent text-sm text-[#1C1E21] outline-none dark:text-[#F1F1F1]"
                  />
                </div>
              </div>

              {error ? (
                <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#DC2626] dark:bg-[#3B1212]">
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-full bg-black py-3 text-sm font-bold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : step === 2 ? (
            <form onSubmit={(e) => void handleVerifyPassword(e)} className="space-y-4">
              <div className="flex items-center justify-between rounded-full border border-[#DDDFE2] bg-[#F5F6F7] px-3.5 py-2 dark:border-[#2F2F2F] dark:bg-[#242526]">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0866FF] text-[11px] font-bold text-white">
                    {email.trim().charAt(0).toUpperCase()}
                  </div>
                  <span className="truncate text-xs font-semibold text-[#1C1E21] dark:text-[#F1F1F1]">
                    {email.trim()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError('');
                  }}
                  className="shrink-0 text-xs font-bold text-[#0866FF] hover:underline dark:text-[#60A5FA]"
                >
                  Change
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Password
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-3 focus-within:border-[#0866FF] dark:border-[#272727] dark:bg-[#121212]">
                  <Lock className="h-4 w-4 text-[#6B7280]" />
                  <input
                    ref={passwordRef}
                    type="password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter your password"
                    className="w-full bg-transparent text-sm text-[#1C1E21] outline-none dark:text-[#F1F1F1]"
                  />
                </div>
              </div>

              {error ? (
                <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#DC2626] dark:bg-[#3B1212]">
                  {error}
                </p>
              ) : null}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError('');
                  }}
                  className="flex items-center justify-center gap-1 rounded-full border border-[#DDDFE2] px-4 py-3 text-xs font-bold text-[#1C1E21] hover:bg-[#F5F6F7] dark:border-[#2F2F2F] dark:text-[#F1F1F1] dark:hover:bg-[#272727]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-full bg-black py-3 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
                >
                  <span>{loading ? 'Verifying...' : 'Continue'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#DCFCE7] px-3.5 py-2.5 text-xs font-semibold text-[#057642] dark:bg-[#123524] dark:text-[#4ADE80]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  Credentials verified for {email.trim()}
                </span>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleVerify()}
                className="flex w-full items-center justify-center gap-2.5 rounded-full border border-[#DDDFE2] bg-white py-3 text-sm font-bold text-[#1C1E21] shadow-2xs transition-colors hover:bg-[#F5F6F7] disabled:opacity-60 dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#F1F1F1] dark:hover:bg-[#303234]"
              >
                <GoogleGIcon />
                <span>{loading ? 'Verifying with Google...' : 'Continue with Google'}</span>
              </button>

              {error ? (
                <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#DC2626] dark:bg-[#3B1212]">
                  {error}
                </p>
              ) : null}

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setStep(2);
                  setError('');
                }}
                className="flex w-full items-center justify-center gap-1 py-1.5 text-xs font-semibold text-[#65676B] hover:text-[#1C1E21] dark:text-[#AAAAAA]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            </div>
          )}
        </div>
      </div>
      <ToastViewport />
    </div>
  );
}
