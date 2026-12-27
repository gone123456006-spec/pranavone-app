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

interface AdminState {
  admin: AdminProfile | null;
  checkedAuth: boolean;
  isDark: boolean;
  sidebarCollapsed: boolean;
  selectedTeacherId: string;
  teachersList: TeacherAccountSummary[];
  toasts: ToastItem[];
  setAdmin: (admin: AdminProfile | null, token?: string) => void;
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

  setAdmin: (admin, token) => {
    if (typeof window !== 'undefined') {
      if (token) {
        window.sessionStorage.setItem('pranavone_admin_token', token);
      } else if (!admin) {
        window.sessionStorage.removeItem('pranavone_admin_token');
        window.sessionStorage.removeItem('pranavone_selected_teacher');
      }
    }
    const nextTeacherScope =
      !admin || admin.adminRole !== 'super_admin'
        ? 'all'
        : typeof window !== 'undefined'
          ? (window.sessionStorage.getItem('pranavone_selected_teacher') ?? 'all')
          : 'all';
    set({ admin, checkedAuth: true, selectedTeacherId: nextTeacherScope });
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
        window.sessionStorage.setItem('pranavone_selected_teacher', teacherId);
      } else {
        window.sessionStorage.removeItem('pranavone_selected_teacher');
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
