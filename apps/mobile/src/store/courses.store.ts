import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { COURSES_DATA, type CourseItem, type CourseVideo } from '@/data/courses';

const ENDED_LIVE_KEY = 'pranavone_ended_live_courses';

export interface LiveStudent {
  id: string;
  name: string;
  city: string;
  handRaised?: boolean;
}

export const DEMO_LIVE_STUDENTS: LiveStudent[] = [
  { id: 's1', name: 'Aarav Sharma', city: 'Delhi' },
  { id: 's2', name: 'Priya Verma', city: 'Lucknow', handRaised: true },
  { id: 's3', name: 'Rohan Gupta', city: 'Jaipur' },
  { id: 's4', name: 'Sneha Patel', city: 'Ahmedabad' },
  { id: 's5', name: 'Vikram Singh', city: 'Patna' },
  { id: 's6', name: 'Kavya Nair', city: 'Kochi' },
  { id: 's7', name: 'Arjun Mehta', city: 'Mumbai' },
  { id: 's8', name: 'Anjali Tiwari', city: 'Bhopal' },
];

export interface LiveChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
  type?: 'chat' | 'doubt' | 'hand';
  isTeacher?: boolean;
  isSelf?: boolean;
}

const DEFAULT_CHAT_SEED: LiveChatMessage[] = [
  {
    id: 'm1',
    sender: 'Ananya Ma’am',
    text: 'Welcome everyone! Today we will solve Limits & Continuity PYQs live.',
    time: 'Just now',
    isTeacher: true,
  },
  {
    id: 'm2',
    sender: 'Aarav',
    text: 'Good morning ma’am! Audio and video are crystal clear.',
    time: '1m ago',
  },
  {
    id: 'm3',
    sender: 'Priya',
    text: 'Ma’am please explain L’Hôpital’s rule shortcut once more.',
    time: '1m ago',
  },
  {
    id: 'm4',
    sender: 'Rohan',
    text: 'Excited for the Class 11th Crash Course live session!',
    time: '2m ago',
  },
];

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
  endLiveClass: (courseId: string) => Promise<CourseVideo | null>;
  sendLiveChatMessage: (
    courseId: string,
    sender: string,
    text: string,
    type?: 'chat' | 'doubt' | 'hand',
    isTeacher?: boolean,
    isSelf?: boolean,
  ) => void;
  toggleRaiseHand: (courseId: string, sender: string) => boolean;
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
    };
    set((state) => ({
      chatByCourse: {
        ...state.chatByCourse,
        [courseId]: [...existing, nextMsg],
      },
    }));
  },

  toggleRaiseHand: (courseId, sender) => {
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
