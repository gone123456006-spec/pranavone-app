'use client';

import { create } from 'zustand';

export type AdminRole =
  | 'super_admin'
  | 'course_manager'
  | 'student_manager'
  | 'notification_manager'
  | 'teacher';

export interface TeacherProfile {
  avatarUrl?: string;
  headline?: string;
  bio?: string;
  subjects?: string[];
  experienceYears?: number;
  qualification?: string;
  city?: string;
}

export type TeacherVerificationStatus = 'pending' | 'approved' | 'rejected';

export interface AdminProfile {
  id: string;
  email: string;
  name: string;
  userRole?: 'admin' | 'teacher';
  adminRole: AdminRole;
  profileCompleted?: boolean;
  teacherVerificationStatus?: TeacherVerificationStatus;
  avatarUrl?: string;
  teacherProfile?: TeacherProfile;
}

export interface TeacherCourseSummary {
  id: string;
  title: string;
  status: string;
  courseType: string;
  targetClass: string;
  price: number;
  enrollmentCount: number;
  isLive: boolean;
}

export interface TeacherAccountSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  headline: string;
  bio?: string;
  subjects: string[];
  experienceYears?: number;
  qualification?: string;
  city?: string;
  profileCompleted?: boolean;
  teacherVerificationStatus?: TeacherVerificationStatus;
  isActive: boolean;
  accountStatus?: string;
  authProvider?: 'google' | 'email';
  courseCount: number;
  liveCourseCount?: number;
  lessonsCount?: number;
  enrolledStudentsCount?: number;
  lastLoginAt?: string;
  createdAt?: string;
  courses?: TeacherCourseSummary[];
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'success' | 'error' | 'info';
}

export const ADMIN_TOKEN_KEY = 'pranavone_admin_token';
export const ADMIN_REFRESH_TOKEN_KEY = 'pranavone_admin_refresh_token';
export const ADMIN_PROFILE_KEY = 'pranavone_admin_profile';
export const ADMIN_SELECTED_TEACHER_KEY = 'pranavone_selected_teacher';

export function hasStoredAdminSession(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.localStorage.getItem(ADMIN_TOKEN_KEY) ||
      window.localStorage.getItem(ADMIN_REFRESH_TOKEN_KEY) ||
      window.localStorage.getItem(ADMIN_PROFILE_KEY),
  );
}

function readStoredAdminProfile(): AdminProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ADMIN_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminProfile | null;
    return parsed?.id ? parsed : null;
  } catch {
    return null;
  }
}

interface AdminState {
  admin: AdminProfile | null;
  checkedAuth: boolean;
  isDark: boolean;
  sidebarCollapsed: boolean;
  selectedTeacherId: string;
  teachersList: TeacherAccountSummary[];
  toasts: ToastItem[];
  setAdmin: (admin: AdminProfile | null, token?: string, refreshToken?: string) => void;
  hydrateAuth: () => AdminProfile | null;
  clearAdminAuth: () => void;
  setCheckedAuth: (checked: boolean) => void;
  toggleDarkMode: () => void;
  toggleSidebarCollapsed: () => void;
  setSelectedTeacherId: (teacherId: string) => void;
  setTeachersList: (teachers: TeacherAccountSummary[]) => void;
  hydrateTheme: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAdminStore = create<AdminState>((set, get) => ({
  admin: null,
  checkedAuth: false,
  isDark: false,
  sidebarCollapsed: false,
  selectedTeacherId: 'all',
  teachersList: [],
  toasts: [],

  setAdmin: (admin, token, refreshToken) => {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
      }
      if (refreshToken) {
        window.localStorage.setItem(ADMIN_REFRESH_TOKEN_KEY, refreshToken);
      }
      if (admin) {
        try {
          window.localStorage.setItem(ADMIN_PROFILE_KEY, JSON.stringify(admin));
        } catch {
          // Ignore quota errors
        }
      }
      // NOTE: Never remove tokens here. Only clearAdminAuth() (explicit Logout) clears auth.
    }
    const nextTeacherScope =
      !admin || admin.adminRole !== 'super_admin'
        ? 'all'
        : typeof window !== 'undefined'
          ? (window.localStorage.getItem(ADMIN_SELECTED_TEACHER_KEY) ?? 'all')
          : 'all';
    set({ admin, checkedAuth: true, selectedTeacherId: nextTeacherScope });
  },

  hydrateAuth: () => {
    const cached = readStoredAdminProfile();
    const current = get().admin;
    const resolved = current ?? cached;
    if (resolved) {
      const nextTeacherScope =
        resolved.adminRole !== 'super_admin'
          ? 'all'
          : typeof window !== 'undefined'
            ? (window.localStorage.getItem(ADMIN_SELECTED_TEACHER_KEY) ?? 'all')
            : 'all';
      set({
        admin: resolved,
        checkedAuth: true,
        selectedTeacherId: nextTeacherScope,
      });
    }
    return resolved;
  },

  clearAdminAuth: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
      window.localStorage.removeItem(ADMIN_REFRESH_TOKEN_KEY);
      window.localStorage.removeItem(ADMIN_PROFILE_KEY);
      window.localStorage.removeItem(ADMIN_SELECTED_TEACHER_KEY);
    }
    set({ admin: null, checkedAuth: true, selectedTeacherId: 'all' });
  },

  setCheckedAuth: (checkedAuth) => set({ checkedAuth }),

  toggleDarkMode: () => {
    const next = !get().isDark;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('pranavone_admin_dark', next ? '1' : '0');
      document.documentElement.classList.toggle('dark', next);
    }
    set({ isDark: next });
  },

  toggleSidebarCollapsed: () => {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
  },

  setSelectedTeacherId: (teacherId) => {
    if (typeof window !== 'undefined') {
      if (teacherId && teacherId !== 'all') {
        window.localStorage.setItem('pranavone_selected_teacher', teacherId);
      } else {
        window.localStorage.removeItem('pranavone_selected_teacher');
      }
    }
    set({ selectedTeacherId: teacherId || 'all' });
  },

  setTeachersList: (teachersList) => set({ teachersList }),

  hydrateTheme: () => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('pranavone_admin_dark') === '1';
      document.documentElement.classList.toggle('dark', saved);
      set({ isDark: saved });
    }
  },

  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3800);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function canAccessModule(role: AdminRole | undefined, moduleKey: string): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  if (role === 'teacher') {
    return (
      moduleKey === 'courses' ||
      moduleKey === 'course-content' ||
      moduleKey === 'uploads' ||
      moduleKey === 'live-studio' ||
      moduleKey === 'profile'
    );
  }
  if (
    moduleKey === 'dashboard' ||
    moduleKey === 'analytics' ||
    moduleKey === 'profile' ||
    moduleKey === 'settings'
  ) {
    return true;
  }
  if (role === 'course_manager') {
    return (
      moduleKey === 'courses' ||
      moduleKey === 'course-content' ||
      moduleKey === 'uploads' ||
      moduleKey === 'live-studio'
    );
  }
  if (role === 'student_manager') {
    return moduleKey === 'students';
  }
  if (role === 'notification_manager') {
    return moduleKey === 'notifications';
  }
  return false;
}
