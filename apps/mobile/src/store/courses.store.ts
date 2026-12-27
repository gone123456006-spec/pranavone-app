import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { COURSES_DATA, type CourseItem, type CourseVideo } from '@/data/courses';
import { api } from '@/lib/api';

const ENDED_LIVE_KEY = 'pranavone_ended_live_courses';

export interface LiveStudent {
  id: string;
  name: string;
  city: string;
  handRaised?: boolean;
}

export const DEMO_LIVE_STUDENTS: LiveStudent[] = [];

export interface LiveChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
  type?: 'chat' | 'doubt' | 'hand';
  isTeacher?: boolean;
  isSelf?: boolean;
  avatarUrl?: string;
}

const DEFAULT_CHAT_SEED: LiveChatMessage[] = [];

function convertCourseLiveToRecorded(course: CourseItem): CourseItem {
  if (!course.liveSession) return course;
  const live = course.liveSession;
  const recordedId = `rec-${live.id}`;
  const alreadySaved = course.videos.some((v) => v.id === recordedId);
  const recordedVideo: CourseVideo = {
    id: recordedId,
    title: `${live.title} (Recorded)`,
    chapter: live.chapter,
    duration: 'Recorded',
    videoUrl: live.videoUrl,
  };
  return {
    ...course,
    deliveryMode: 'Recorded',
    statusText: `Recorded | Started on ${course.startedOn}`,
    liveSession: undefined,
    videos: alreadySaved ? course.videos : [recordedVideo, ...course.videos],
  };
}

interface CoursesState {
  courses: CourseItem[];
  endedLiveCourseIds: string[];
  chatByCourse: Record<string, LiveChatMessage[]>;
  handRaisedByCourse: Record<string, boolean>;
  hydrated: boolean;
  hydrateCourses: () => Promise<void>;
  syncCoursesFromBackend: () => Promise<void>;
  endLiveClass: (courseId: string) => Promise<CourseVideo | null>;
  sendLiveChatMessage: (
    courseId: string,
    sender: string,
    text: string,
    type?: 'chat' | 'doubt' | 'hand',
    isTeacher?: boolean,
    isSelf?: boolean,
    avatarUrl?: string,
  ) => void;
  toggleRaiseHand: (courseId: string, sender: string, avatarUrl?: string) => boolean;
  adjustLiveViewers: (courseId: string, delta: number) => void;
}

export const useCoursesStore = create<CoursesState>((set, get) => ({
  courses: COURSES_DATA,
  endedLiveCourseIds: [],
  chatByCourse: {},
  handRaisedByCourse: {},
  hydrated: false,

  hydrateCourses: async () => {
    let endedIds: string[] = [];
    if (Platform.OS !== 'web') {
      try {
        const raw = await SecureStore.getItemAsync(ENDED_LIVE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            endedIds = parsed.filter((x): x is string => typeof x === 'string');
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
    set({
      endedLiveCourseIds: endedIds,
      courses: COURSES_DATA.map((c) =>
        endedIds.includes(c.id) ? convertCourseLiveToRecorded(c) : c,
      ),
      hydrated: true,
    });
    void get().syncCoursesFromBackend();
  },

  syncCoursesFromBackend: async () => {
    try {
      const res = await api.get('/courses', { timeout: 6000 });
      const remote = res.data?.data as CourseItem[] | undefined;
      if (!Array.isArray(remote)) return;

      const endedIds = get().endedLiveCourseIds;
      const merged = remote.map((rc) => {
        const localMatch = COURSES_DATA.find((lc) => lc.id === rc.id);
        const videos = (rc.videos?.length ? rc.videos : localMatch?.videos ?? []).map(
          (rv) => {
            const lv = localMatch?.videos.find((x) => x.id === rv.id);
            return {
              ...rv,
              videoUrl: rv.videoUrl || lv?.videoUrl || '',
              pdfAsset: lv?.pdfAsset,
            };
          },
        );
        const normalized: CourseItem = {
          ...rc,
          videos,
          liveSession: rc.liveSession
            ? {
                ...rc.liveSession,
                videoUrl: rc.liveSession.videoUrl || videos[0]?.videoUrl || '',
              }
            : undefined,
        };
        return endedIds.includes(normalized.id)
          ? convertCourseLiveToRecorded(normalized)
          : normalized;
      });
      set({ courses: merged });
    } catch {
      // Keep current synced courses when offline
    }
  },

  endLiveClass: async (courseId) => {
    const target = get().courses.find((c) => c.id === courseId);
    if (!target?.liveSession) return null;

    const updatedCourse = convertCourseLiveToRecorded(target);
    const savedVideo = updatedCourse.videos[0] ?? null;
    const nextEnded = Array.from(new Set([...get().endedLiveCourseIds, courseId]));

    set((state) => ({
      endedLiveCourseIds: nextEnded,
      courses: state.courses.map((c) => (c.id === courseId ? updatedCourse : c)),
    }));

    if (Platform.OS !== 'web') {
      try {
        await SecureStore.setItemAsync(ENDED_LIVE_KEY, JSON.stringify(nextEnded));
      } catch {
        // Ignore storage errors
      }
    }
    return savedVideo;
  },

  sendLiveChatMessage: (
    courseId,
    sender,
    text,
    type = 'chat',
    isTeacher = false,
    isSelf = true,
    avatarUrl,
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const existing = get().chatByCourse[courseId] ?? DEFAULT_CHAT_SEED;
    const nextMsg: LiveChatMessage = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: sender.trim() || 'Student',
      text: trimmed,
      time: 'Just now',
      type,
      isTeacher,
      isSelf,
      avatarUrl,
    };
    set((state) => ({
      chatByCourse: {
        ...state.chatByCourse,
        [courseId]: [...existing, nextMsg],
      },
    }));
  },

  toggleRaiseHand: (courseId, sender, avatarUrl) => {
    const currentlyRaised = Boolean(get().handRaisedByCourse[courseId]);
    const nextRaised = !currentlyRaised;
    const existing = get().chatByCourse[courseId] ?? DEFAULT_CHAT_SEED;
    const statusMsg: LiveChatMessage = {
      id: `hand-${Date.now()}`,
      sender: sender.trim() || 'Student',
      text: nextRaised
        ? 'Raised hand to ask a doubt'
        : 'Lowered hand',
      time: 'Just now',
      type: 'hand',
      isSelf: true,
      avatarUrl,
    };
    set((state) => ({
      handRaisedByCourse: {
        ...state.handRaisedByCourse,
        [courseId]: nextRaised,
      },
      chatByCourse: {
        ...state.chatByCourse,
        [courseId]: nextRaised ? [...existing, statusMsg] : existing,
      },
    }));
    return nextRaised;
  },

  adjustLiveViewers: (courseId, delta) => {
    set((state) => ({
      courses: state.courses.map((c) => {
        if (c.id !== courseId || !c.liveSession) return c;
        const nextCount = Math.max(1, c.liveSession.viewerCount + delta);
        return {
          ...c,
          liveSession: {
            ...c.liveSession,
            viewerCount: nextCount,
          },
        };
      }),
    }));
  },
}));

export function getInitialLiveChat(): LiveChatMessage[] {
  return DEFAULT_CHAT_SEED;
}

export interface SignedLessonMedia {
  videoUrl: string;
  pdfUrl: string;
  pdfResources: Array<{ title: string; fileKey: string; fileUrl: string }>;
}

/**
 * Fetches short-lived signed Firebase Storage URLs for a protected lesson.
 * If the course is free and the student isn't enrolled yet, enrolls automatically first.
 */
export async function resolveProtectedLessonMedia(
  courseId: string,
  lessonId: string,
): Promise<SignedLessonMedia | null> {
  try {
    const res = await api.get(`/courses/${courseId}/lessons/${lessonId}/media`, {
      timeout: 8000,
    });
    return (res.data?.data as SignedLessonMedia) ?? null;
  } catch (err: unknown) {
    const code = (err as { response?: { data?: { error?: { code?: string } } } })
      ?.response?.data?.error?.code;
    if (code === 'ENROLLMENT_REQUIRED') {
      try {
        await api.post(`/courses/${courseId}/enroll`, {}, { timeout: 6000 });
        const retry = await api.get(
          `/courses/${courseId}/lessons/${lessonId}/media`,
          { timeout: 8000 },
        );
        return (retry.data?.data as SignedLessonMedia) ?? null;
      } catch {
        return null;
      }
    }
    return null;
  }
}
