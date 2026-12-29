import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { COURSES_DATA, type CourseItem, type CourseVideo } from '@/data/courses';
import { API_BASE_URL, api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

function normalizeMediaUrl(url?: string): string | undefined {
  if (!url) return url;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url)) {
    const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/i, '');
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, apiOrigin);
  }
  return url;
}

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
  syncCoursesFromBackend: (force?: boolean) => Promise<void>;
  removeCourseLocally: (courseId: string) => void;
  removeLessonLocally: (courseId: string, lessonId: string) => void;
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

let syncCoursesInFlight: Promise<void> | null = null;
let lastCoursesSyncAt = 0;
let syncGeneration = 0;
let pendingForcedSync = false;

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

  syncCoursesFromBackend: async (force = false) => {
    if (syncCoursesInFlight) {
      if (force) pendingForcedSync = true;
      return syncCoursesInFlight;
    }
    if (!force && Date.now() - lastCoursesSyncAt < 12_000) return;

    const requestGen = syncGeneration;
    syncCoursesInFlight = (async () => {
      try {
        const res = await api.get('/courses', {
          timeout: 6000,
          params: force ? { _t: Date.now() } : undefined,
          headers: force
            ? { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
            : undefined,
        });
        const remote = res.data?.data as CourseItem[] | undefined;
        if (!Array.isArray(remote)) return;

        // Discard stale responses that started before a local deletion event
        if (requestGen !== syncGeneration) {
          pendingForcedSync = true;
          return;
        }

        const endedIds = get().endedLiveCourseIds;
        const merged = remote.map((rc) => {
          const localMatch = COURSES_DATA.find((lc) => lc.id === rc.id);
          const videos = (
            Array.isArray(rc.videos) ? rc.videos : localMatch?.videos ?? []
          ).map((rv) => {
            const lv = localMatch?.videos.find((x) => x.id === rv.id);
            return {
              ...rv,
              videoUrl: rv.videoUrl || lv?.videoUrl || '',
              pdfAsset: lv?.pdfAsset,
            };
          });
          const normalized: CourseItem = {
            ...rc,
            thumbnailUrl: normalizeMediaUrl(rc.thumbnailUrl),
            videos: videos.map((v) => ({
              ...v,
              thumbnailUrl: normalizeMediaUrl(v.thumbnailUrl),
            })),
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
        lastCoursesSyncAt = Date.now();
        set({ courses: merged });
      } catch {
        // Keep current synced courses when offline
      } finally {
        syncCoursesInFlight = null;
        if (pendingForcedSync) {
          pendingForcedSync = false;
          void get().syncCoursesFromBackend(true);
        }
      }
    })();

    return syncCoursesInFlight;
  },

  removeCourseLocally: (courseId) => {
    if (!courseId) return;
    syncGeneration += 1;
    lastCoursesSyncAt = 0;

    const prefix = `${courseId}:`;
    for (const key of signedMediaCache.keys()) {
      if (key.startsWith(prefix)) signedMediaCache.delete(key);
    }
    for (const key of signedMediaInFlight.keys()) {
      if (key.startsWith(prefix)) signedMediaInFlight.delete(key);
    }
    courseBundlePrefetchedAt.delete(courseId);
    courseBundleInFlight.delete(courseId);

    set((state) => {
      const nextChat = { ...state.chatByCourse };
      delete nextChat[courseId];
      const nextHand = { ...state.handRaisedByCourse };
      delete nextHand[courseId];
      return {
        courses: state.courses.filter((c) => c.id !== courseId),
        endedLiveCourseIds: state.endedLiveCourseIds.filter((id) => id !== courseId),
        chatByCourse: nextChat,
        handRaisedByCourse: nextHand,
      };
    });
  },

  removeLessonLocally: (courseId, lessonId) => {
    if (!lessonId) return;
    syncGeneration += 1;
    lastCoursesSyncAt = 0;

    if (courseId) {
      const exactKey = `${courseId}:${lessonId}`;
      signedMediaCache.delete(exactKey);
      signedMediaInFlight.delete(exactKey);
      courseBundlePrefetchedAt.delete(courseId);
    } else {
      const suffix = `:${lessonId}`;
      for (const key of signedMediaCache.keys()) {
        if (key.endsWith(suffix)) signedMediaCache.delete(key);
      }
      for (const key of signedMediaInFlight.keys()) {
        if (key.endsWith(suffix)) signedMediaInFlight.delete(key);
      }
      courseBundlePrefetchedAt.clear();
    }

    set((state) => ({
      courses: state.courses.map((c) => {
        if (courseId && c.id !== courseId) return c;
        const nextVideos = c.videos.filter((v) => v.id !== lessonId);
        const nextSections = c.sections?.map((sec) => ({
          ...sec,
          chapters: sec.chapters.map((ch) => ({
            ...ch,
            lessons: ch.lessons.filter((l) => l.id !== lessonId),
          })),
        }));
        if (nextVideos.length === c.videos.length && !nextSections) {
          return c;
        }
        return {
          ...c,
          videos: nextVideos,
          ...(nextSections ? { sections: nextSections } : {}),
        };
      }),
    }));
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

const SIGNED_MEDIA_CACHE_TTL_MS = 30 * 60 * 1000;
const COURSE_BUNDLE_COOLDOWN_MS = 10 * 60 * 1000;
const signedMediaCache = new Map<string, { data: SignedLessonMedia; expiresAt: number }>();
const signedMediaInFlight = new Map<string, Promise<SignedLessonMedia | null>>();
const courseBundleInFlight = new Map<string, Promise<void>>();
const courseBundlePrefetchedAt = new Map<string, number>();
let batchMediaUnavailableUntil = 0;

export function getCachedLessonMedia(
  courseId: string,
  lessonId: string,
): SignedLessonMedia | null {
  const entry = signedMediaCache.get(`${courseId}:${lessonId}`);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    signedMediaCache.delete(`${courseId}:${lessonId}`);
    return null;
  }
  return entry.data;
}

/**
 * Fetches short-lived signed Firebase Storage URLs for a protected lesson,
 * cached in memory for 30 minutes with in-flight request deduplication.
 * If the course is free and the student isn't enrolled yet, enrolls automatically first.
 */
export async function resolveProtectedLessonMedia(
  courseId: string,
  lessonId: string,
): Promise<SignedLessonMedia | null> {
  if (!courseId || !lessonId) return null;

  const cached = getCachedLessonMedia(courseId, lessonId);
  if (cached) return cached;

  const cacheKey = `${courseId}:${lessonId}`;
  const existingPromise = signedMediaInFlight.get(cacheKey);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<SignedLessonMedia | null> => {
    try {
      const res = await api.get(`/courses/${courseId}/lessons/${lessonId}/media`, {
        timeout: 8000,
      });
      const data = (res.data?.data as SignedLessonMedia) ?? null;
      if (data) {
        signedMediaCache.set(cacheKey, {
          data,
          expiresAt: Date.now() + SIGNED_MEDIA_CACHE_TTL_MS,
        });
      }
      return data;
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
          const data = (retry.data?.data as SignedLessonMedia) ?? null;
          if (data) {
            signedMediaCache.set(cacheKey, {
              data,
              expiresAt: Date.now() + SIGNED_MEDIA_CACHE_TTL_MS,
            });
          }
          return data;
        } catch {
          return null;
        }
      }
      return null;
    } finally {
      signedMediaInFlight.delete(cacheKey);
    }
  })();

  signedMediaInFlight.set(cacheKey, task);
  return task;
}

export function prefetchLessonMedia(courseId: string, lessonId: string): void {
  if (!courseId || !lessonId) return;
  if (getCachedLessonMedia(courseId, lessonId)) return;
  void resolveProtectedLessonMedia(courseId, lessonId);
}

/**
 * Warms signed Firebase Storage URLs for a course in a single batch API call.
 * If the server doesn't have the batch route yet (404), avoids request storms
 * and only warms the first lesson cleanly.
 */
export function prefetchCourseMedia(
  courseId: string,
  videos: Array<{ id: string; videoUrl?: unknown; hasProtectedMedia?: boolean }>,
): void {
  if (!courseId || !videos.length || !useAuthStore.getState().accessToken) return;
  const targetVideos = videos.filter(
    (v) => v?.id && (!v.videoUrl || v.hasProtectedMedia) && !getCachedLessonMedia(courseId, v.id),
  );
  if (targetVideos.length === 0) return;

  const lastAt = courseBundlePrefetchedAt.get(courseId) ?? 0;
  if (Date.now() - lastAt < COURSE_BUNDLE_COOLDOWN_MS) return;
  if (courseBundleInFlight.has(courseId)) return;

  if (Date.now() < batchMediaUnavailableUntil) {
    const first = targetVideos[0];
    if (first?.id) prefetchLessonMedia(courseId, first.id);
    courseBundlePrefetchedAt.set(courseId, Date.now());
    return;
  }

  const task = (async () => {
    try {
      const res = await api.get(`/courses/${courseId}/media`, { timeout: 6000 });
      const lessons = res.data?.data?.lessons as
        | Array<SignedLessonMedia & { lessonId?: string }>
        | undefined;
      if (Array.isArray(lessons)) {
        const expiresAt = Date.now() + SIGNED_MEDIA_CACHE_TTL_MS;
        for (const item of lessons) {
          if (item?.lessonId) {
            signedMediaCache.set(`${courseId}:${item.lessonId}`, {
              data: {
                videoUrl: item.videoUrl ?? '',
                pdfUrl: item.pdfUrl ?? '',
                pdfResources: item.pdfResources ?? [],
              },
              expiresAt,
            });
          }
        }
        courseBundlePrefetchedAt.set(courseId, Date.now());
        return;
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      const code = (err as { response?: { data?: { error?: { code?: string } } } })
        ?.response?.data?.error?.code;
      if (code === 'PAYMENT_REQUIRED') {
        courseBundlePrefetchedAt.set(courseId, Date.now());
        return;
      }
      if (status === 404) {
        batchMediaUnavailableUntil = Date.now() + 10 * 60 * 1000;
      }
    }

    // Fallback: warm only the first lesson so we never congest the backend worker
    const first = targetVideos[0];
    if (first?.id) {
      prefetchLessonMedia(courseId, first.id);
    }
    courseBundlePrefetchedAt.set(courseId, Date.now());
  })().finally(() => {
    courseBundleInFlight.delete(courseId);
  });

  courseBundleInFlight.set(courseId, task);
}
