import type { VideoSource } from 'expo-video';

export interface CourseVideo {
  id: string;
  title: string;
  chapter: string;
  duration: string;
  videoUrl: VideoSource;
  pdfAsset?: number;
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
  bannerBg: string;
  bannerAccent: string;
  liveSession?: LiveClassSession;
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
        title: 'Lecture 1: Vectors & Kinematics Basics (Demo)',
        chapter: 'Chapter 1 · Motion',
        duration: 'Demo',
        videoUrl: require('@/assets/videos/demo-lecture.mov') as VideoSource,
        pdfAsset: require('@/assets/docs/class-01.pdf') as number,
      },
      {
        id: 'v1-2',
        title: 'Lecture 2: Newton’s Laws & Free Body Diagrams',
        chapter: 'Chapter 2 · Laws of Motion',
        duration: '18:45',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      },
      {
        id: 'v1-3',
        title: 'Lecture 3: Work, Energy & Power Numericals',
        chapter: 'Chapter 3 · Energy',
        duration: '22:10',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
      },
    ],
  },
  {
    id: '2',
    title: 'Class 11th Maths Crash Course',
    category: 'Mathematics',
    targetClass: 'Class 11',
    language: 'Hinglish',
    examTag: 'JEE 2027',
    deliveryMode: 'Ongoing',
    startedOn: "10th Dec'26",
    statusText: "Ongoing | Started on 10th Dec'26",
    price: '₹3499',
    instructor: 'Ananya Ma’am',
    duration: '12h',
    level: 'Class 11–12 & JEE',
    description:
      'Build speed and accuracy in Limits, Differentiation, Integration, Straight Lines, and Conic Sections.',
    bannerBg: '#EEF2FF',
    bannerAccent: '#3730A3',
    liveSession: {
      id: 'live-2',
      title: 'Live Class: Limits, Continuity & Doubt Solving',
      chapter: 'Live Session · Differential Calculus',
      instructor: 'Ananya Ma’am',
      startedAt: 'Live Now',
      viewerCount: 142,
      videoUrl: require('@/assets/videos/demo-lecture.mov') as VideoSource,
      isLive: true,
    },
    videos: [
      {
        id: 'v2-1',
        title: 'Lecture 1: Limits & Continuity Shortcuts',
        chapter: 'Chapter 1 · Differential Calculus',
        duration: '16:15',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4',
      },
      {
        id: 'v2-2',
        title: 'Lecture 2: Definite Integration Properties',
        chapter: 'Chapter 2 · Integral Calculus',
        duration: '20:30',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
      },
      {
        id: 'v2-3',
        title: 'Lecture 3: Circles & Parabola Practice',
        chapter: 'Chapter 3 · Coordinate Geometry',
        duration: '19:05',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WeAreGoingOnBullrun.mp4',
      },
    ],
  },
  {
    id: '3',
    title: 'Organic Chemistry Mastery 2027',
    category: 'Chemistry',
    targetClass: 'Class 12',
    language: 'Hinglish',
    examTag: 'NEET 2027',
    deliveryMode: 'Recorded',
    startedOn: "15th Nov'26",
    statusText: "Recorded | Started on 15th Nov'26",
    price: '₹2999',
    instructor: 'Rohit Sir',
    duration: '10h',
    level: 'NEET & JEE',
    description:
      'Understand GOC, Isomerism, Hydrocarbons, and named reactions with crystal-clear electron movement logic.',
    bannerBg: '#ECFDF5',
    bannerAccent: '#047857',
    videos: [
      {
        id: 'v3-1',
        title: 'Lecture 1: Inductive & Resonance Effects',
        chapter: 'Chapter 1 · General Organic Chemistry',
        duration: '15:40',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4',
      },
      {
        id: 'v3-2',
        title: 'Lecture 2: SN1 vs SN2 Reaction Pathways',
        chapter: 'Chapter 2 · Haloalkanes',
        duration: '17:55',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      },
    ],
  },
  {
    id: '4',
    title: 'Fighter NEET Biology 2027',
    category: 'Biology',
    targetClass: 'Class 11',
    language: 'English',
    examTag: 'NEET 2027',
    deliveryMode: 'Ongoing',
    startedOn: "1st Dec'26",
    statusText: "Ongoing | Started on 1st Dec'26",
    price: '₹3999',
    instructor: 'Meera Ma’am',
    duration: '11h',
    level: 'Class 11–12 & NEET',
    description:
      'High-yield NCERT revision covering Cell Biology, Genetics, Human Physiology, and Ecology.',
    bannerBg: '#FEF3C7',
    bannerAccent: '#B45309',
    videos: [
      {
        id: 'v4-1',
        title: 'Lecture 1: Cell Cycle & Division',
        chapter: 'Chapter 1 · Cell Biology',
        duration: '13:50',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      },
      {
        id: 'v4-2',
        title: 'Lecture 2: Molecular Basis of Inheritance',
        chapter: 'Chapter 2 · Genetics',
        duration: '21:15',
        videoUrl:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
      },
    ],
  },
];
