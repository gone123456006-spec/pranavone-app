import type { VideoSource } from 'expo-video';

export interface CoursePdfResource {
  title: string;
  fileKey: string;
  fileUrl: string;
}

export interface CourseVideo {
  id: string;
  title: string;
  description?: string;
  teacherName?: string;
  chapter: string;
  sectionTitle?: string;
  duration: string;
  videoUrl: VideoSource;
  hasProtectedMedia?: boolean;
  thumbnailUrl?: string;
  pdfAsset?: number;
  pdfUrl?: string;
  pdfResources?: CoursePdfResource[];
}

export interface CourseSection {
  id: string;
  title: string;
  order: number;
  chapters: Array<{
    id: string;
    title: string;
    order: number;
    lessons: Array<{
      id: string;
      title: string;
      description?: string;
      teacherName?: string;
      duration: string;
      videoUrl: string;
      thumbnailUrl?: string;
      pdfResources?: CoursePdfResource[];
    }>;
  }>;
}

export interface LiveClassSession {
  id: string;
  title: string;
  chapter: string;
  instructor: string;
  startedAt: string;
  viewerCount: number;
  videoUrl: VideoSource;
  isLive: boolean;
}

export interface CourseItem {
  id: string;
  title: string;
  category: string;
  targetClass: string;
  language: string;
  examTag: string;
  deliveryMode: 'Ongoing' | 'Recorded';
  startedOn: string;
  statusText: string;
  price: string;
  instructor: string;
  duration: string;
  level: string;
  description: string;
  thumbnailUrl?: string;
  isFree?: boolean;
  bannerBg: string;
  bannerAccent: string;
  liveSession?: LiveClassSession;
  sections?: CourseSection[];
  videos: CourseVideo[];
}

export const COURSES_DATA: CourseItem[] = [
  {
    id: '1',
    title: 'Pranavone JEE Physics 2027',
    category: 'Physics',
    targetClass: 'Class 11',
    language: 'Hinglish',
    examTag: 'JEE 2027',
    deliveryMode: 'Recorded',
    startedOn: "30th Nov'26",
    statusText: "Recorded | Started on 30th Nov'26",
    price: '₹4149',
    isFree: true,
    instructor: 'Pranav Sir',
    duration: '15h',
    level: 'Class 11–12 & JEE',
    description:
      'Master Mechanics, Laws of Motion, Electrostatics, and Rotational Dynamics with step-by-step numerical problem solving.',
    bannerBg: '#FFF4E6',
    bannerAccent: '#C2410C',
    videos: [
      {
        id: 'v1-1',
        title: 'Lecture 1: Vectors & Kinematics Basics',
        chapter: 'Chapter 1 · Motion',
        duration: 'Demo',
        videoUrl: require('@/assets/videos/demo-lecture.mov') as VideoSource,
        pdfAsset: require('@/assets/docs/class-01.pdf') as number,
      },
    ],
  },
];
