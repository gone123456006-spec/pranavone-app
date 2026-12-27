'use client';

import axios from 'axios';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Save,
  Sparkles,
  User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { adminApi, uploadMediaFile } from '@/lib/api';
import { type AdminProfile, useAdminStore } from '@/store/admin.store';

export default function TeacherProfilePage() {
  const router = useRouter();
  const admin = useAdminStore((s) => s.admin);
  const setAdmin = useAdminStore((s) => s.setAdmin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [subjectsInput, setSubjectsInput] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [qualification, setQualification] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/profile');
      const data = res.data.data as AdminProfile;
      setName(data.name ?? '');
      setAvatarUrl(data.avatarUrl ?? data.teacherProfile?.avatarUrl ?? '');
      setHeadline(data.teacherProfile?.headline ?? '');
      setBio(data.teacherProfile?.bio ?? '');
      setSubjectsInput((data.teacherProfile?.subjects ?? []).join(', '));
      setExperienceYears(String(data.teacherProfile?.experienceYears ?? 0));
      setQualification(data.teacherProfile?.qualification ?? '');
      setCity(data.teacherProfile?.city ?? '');
    } catch {
      pushToast({
        title: 'Failed to load profile',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchProfile();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchProfile]);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile(file, 'thumbnails');
      setAvatarUrl(uploaded.publicUrl);
      pushToast({
        title: 'Profile photo uploaded',
        description: 'Click Save Profile to apply.',
      });
    } catch {
      pushToast({
        title: 'Photo upload failed',
        variant: 'error',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const subjects = subjectsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await adminApi.put('/admin/profile', {
        name: name.trim(),
        avatarUrl: avatarUrl.trim(),
        headline: headline.trim(),
        bio: bio.trim(),
        subjects,
        experienceYears: Math.max(0, Number.parseInt(experienceYears, 10) || 0),
        qualification: qualification.trim(),
        city: city.trim(),
      });
      const updated = res.data.data as AdminProfile;
      const wasIncomplete = admin?.profileCompleted === false;
      setAdmin(updated);
      const isApproved = updated.teacherVerificationStatus === 'approved';
      pushToast({
        title: wasIncomplete ? 'Profile submitted!' : 'Profile saved',
        description:
          updated.adminRole === 'teacher' && !isApproved
            ? 'Submitted for verification.'
            : 'Saved successfully.',
      });
      if (wasIncomplete && isApproved) {
        router.replace('/courses');
      }
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Unable to save profile.')
        : 'Unable to save profile.';
      pushToast({
        title: 'Save failed',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const parsedSubjects = subjectsInput
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isTeacher = admin?.adminRole === 'teacher';
  const isOnboarding = isTeacher && admin?.profileCompleted === false;
  const verifyStatus = admin?.teacherVerificationStatus ?? 'pending';

  return (
    <AdminShell
      title={isOnboarding ? 'Complete Your Profile' : 'My Profile'}
    >
      {isOnboarding ? (
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[#BFDBFE] bg-[#E7F3FF] px-4 py-3.5 dark:border-[#1E3A8A] dark:bg-[#1D2D44]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0866FF] text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
              Complete your profile
            </p>
            <p className="text-xs text-[#374151] dark:text-[#CCCCCC]">
              Submit your details so the administrator can verify your teacher account.
            </p>
          </div>
        </div>
      ) : isTeacher && verifyStatus !== 'approved' ? (
        <div
          className={`mb-5 flex items-center gap-3 rounded-2xl border px-4 py-3.5 ${
            verifyStatus === 'rejected'
              ? 'border-[#FECACA] bg-[#FEE2E2] text-[#DC2626] dark:border-[#7F1D1D] dark:bg-[#3B1212]'
              : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] dark:border-[#78350F] dark:bg-[#3B2608] dark:text-[#FBBF24]'
          }`}
        >
          {verifyStatus === 'rejected' ? (
            <AlertCircle className="h-5 w-5 shrink-0" />
          ) : (
            <Clock className="h-5 w-5 shrink-0" />
          )}
          <div className="text-xs">
            <p className="font-extrabold">
              {verifyStatus === 'rejected'
                ? 'Verification Rejected — Please update and save to resubmit'
                : 'Verification Pending'}
            </p>
            <p className="mt-0.5 opacity-90">
              {verifyStatus === 'rejected'
                ? 'Review your qualification, subjects, and bio, then click Save.'
                : 'Courses and Live Classes unlock automatically once verified.'}
            </p>
          </div>
        </div>
      ) : isTeacher && verifyStatus === 'approved' ? (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-3 text-xs text-[#057642] dark:border-[#14532D] dark:bg-[#123524] dark:text-[#4ADE80]">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Verified Teacher Account</span>
          </div>
          <button
            type="button"
            onClick={() => router.push('/courses')}
            className="inline-flex items-center gap-1 font-extrabold underline"
          >
            <span>Go to Courses</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-white dark:bg-[#181818]" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Live Preview Card */}
          <div className="rounded-2xl border border-[#DDDFE2] bg-white p-6 shadow-xs dark:border-[#272727] dark:bg-[#181818]">
            <p className="mb-4 text-[11px] font-bold uppercase tracking-wider text-[#65676B] dark:text-[#AAAAAA]">
              Student-Facing Profile Card
            </p>
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-3">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={name || 'Teacher'}
                    className="h-24 w-24 rounded-full border-2 border-[#E7F3FF] object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#E7F3FF] text-2xl font-extrabold text-[#0866FF] dark:bg-[#1D2D44] dark:text-[#60A5FA]">
                    {(name || admin?.name || 'T').charAt(0).toUpperCase()}
                  </div>
                )}
                <label className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black text-white shadow-md hover:opacity-90 dark:bg-white dark:text-black">
                  <Camera className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoUpload(e)}
                    className="hidden"
                    disabled={uploadingPhoto}
                  />
                </label>
              </div>
              <h2 className="text-base font-extrabold text-[#1C1E21] dark:text-[#F1F1F1]">
                {name || 'Your Name'}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#0866FF] dark:text-[#60A5FA]">
                {headline || 'Educator at Pranavone'}
              </p>
              <p className="mt-1 text-[11px] text-[#65676B] dark:text-[#AAAAAA]">
                {admin?.email}
              </p>

              {parsedSubjects.length > 0 ? (
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {parsedSubjects.map((sub) => (
                    <span
                      key={sub}
                      className="rounded-full bg-[#F0F2F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1E21] dark:bg-[#272727] dark:text-[#E4E6EB]"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 w-full space-y-2 border-t border-[#EBEDF0] pt-4 text-left text-xs text-[#4B5563] dark:border-[#272727] dark:text-[#AAAAAA]">
                {qualification ? (
                  <p className="flex items-center gap-2">
                    <Award className="h-3.5 w-3.5 text-[#0866FF]" />
                    <span>{qualification}</span>
                  </p>
                ) : null}
                <p className="flex items-center gap-2">
                  <Briefcase className="h-3.5 w-3.5 text-[#0866FF]" />
                  <span>{experienceYears || '0'} years teaching experience</span>
                </p>
                {city ? (
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-[#0866FF]" />
                    <span>{city}</span>
                  </p>
                ) : null}
              </div>

              {bio ? (
                <p className="mt-3 w-full rounded-xl bg-[#F5F6F7] p-3 text-left text-xs leading-relaxed text-[#374151] dark:bg-[#212121] dark:text-[#CCCCCC]">
                  {bio}
                </p>
              ) : null}
            </div>
          </div>

          {/* Profile Form */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="space-y-4 rounded-2xl border border-[#DDDFE2] bg-white p-6 shadow-xs lg:col-span-2 dark:border-[#272727] dark:bg-[#181818]"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Full Name*
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-[#D1D5DB] px-3 py-2.5 dark:border-[#272727] dark:bg-[#121212]">
                  <User className="h-4 w-4 text-[#6B7280]" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-transparent text-sm outline-none dark:text-[#F1F1F1]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Teaching Headline
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-[#D1D5DB] px-3 py-2.5 dark:border-[#272727] dark:bg-[#121212]">
                  <Briefcase className="h-4 w-4 text-[#6B7280]" />
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="Senior Mathematics & Physics Mentor"
                    className="w-full bg-transparent text-sm outline-none dark:text-[#F1F1F1]"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Subjects (comma-separated)
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-[#D1D5DB] px-3 py-2.5 dark:border-[#272727] dark:bg-[#121212]">
                  <BookOpen className="h-4 w-4 text-[#6B7280]" />
                  <input
                    type="text"
                    value={subjectsInput}
                    onChange={(e) => setSubjectsInput(e.target.value)}
                    placeholder="Physics, Chemistry, Mathematics"
                    className="w-full bg-transparent text-sm outline-none dark:text-[#F1F1F1]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Experience (Years)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2.5 text-sm outline-none dark:border-[#272727] dark:bg-[#121212] dark:text-[#F1F1F1]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  Qualification
                </label>
                <input
                  type="text"
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  placeholder="M.Tech / Ph.D. / B.Ed."
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2.5 text-sm outline-none dark:border-[#272727] dark:bg-[#121212] dark:text-[#F1F1F1]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru / Delhi"
                  className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2.5 text-sm outline-none dark:border-[#272727] dark:bg-[#121212] dark:text-[#F1F1F1]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#374151] dark:text-[#AAAAAA]">
                Bio / About You
              </label>
              <textarea
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share your teaching approach, achievements, and exam specializations..."
                className="w-full rounded-xl border border-[#D1D5DB] bg-transparent px-3 py-2.5 text-sm outline-none dark:border-[#272727] dark:bg-[#121212] dark:text-[#F1F1F1]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="inline-flex items-center gap-2 rounded-full bg-black px-6 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {isOnboarding ? (
                  <>
                    <span>{saving ? 'Submitting...' : 'Submit for Verification'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Saving...' : 'Save Profile'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminShell>
  );
}
