import { Types } from 'mongoose';
import type {
  AdminRole,
  ITeacherProfile,
  TeacherVerificationStatus,
  UserRole,
} from '../models/user.model';
import type {
  CourseDeliveryType,
  CourseStatus,
  ICourseLiveSession,
} from '../models/course.model';
import type { ILessonPdfResource } from '../models/lesson.model';
import type {
  NotificationAudienceType,
  NotificationCampaignStatus,
  NotificationCampaignType,
} from '../models/notification-campaign.model';
import type { AppUpdateMode } from '../models/app-config.model';
import type { IUploadJobPdf, UploadJobStatus } from '../models/upload-job.model';

interface DevOtpEntry {
  phone: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  blockedUntil?: Date;
  used: boolean;
  createdAt: Date;
}

export interface DevUserEntry {
  _id: string;
  phone?: string;
  firebaseUid?: string;
  adminGoogleUid?: string;
  email?: string;
  passwordHash?: string;
  name?: string;
  role: UserRole;
  adminRole?: AdminRole;
  accountStatus: 'active' | 'suspended' | 'deleted';
  isPhoneVerified: boolean;
  isActive: boolean;
  isOnboarded: boolean;
  profileCompleted: boolean;
  teacherVerificationStatus?: TeacherVerificationStatus;
  fcmToken?: string;
  appVersion?: string;
  platform?: 'android' | 'ios' | 'web';
  subscriptionStatus?: 'free' | 'active' | 'expired';
  enrolledCourseIds?: string[];
  teacherProfile?: ITeacherProfile;
  lastLoginAt: Date;
  createdAt?: Date;
}

export interface DevProfileEntry {
  _id: string;
  userId: string;
  name?: string;
  state?: string;
  educationLevel?: string;
  subjects: string[];
  bio?: string;
  avatarUrl?: string;
}

export interface DevSessionEntry {
  _id: string;
  userId: string;
  refreshTokenHash: string;
  previousRefreshTokenHash?: string;
  deviceId: string;
  deviceName?: string;
  platform?: string;
  appVersion?: string;
  ip?: string;
  expiresAt: Date;
  revoked: boolean;
  revokedAt?: Date;
  lastUsedAt: Date;
  createdAt: Date;
}

export interface DevCourseEntry {
  _id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  targetClass: string;
  courseType: CourseDeliveryType;
  language: string;
  startDate?: Date;
  endDate?: Date;
  startedOnText: string;
  instructorName: string;
  durationText: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  bannerBg: string;
  bannerAccent: string;
  examTarget?: string;
  price: number;
  isFree: boolean;
  status: CourseStatus;
  enrollmentCount: number;
  liveSession?: ICourseLiveSession;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DevSectionEntry {
  _id: string;
  courseId: string;
  title: string;
  description?: string;
  order: number;
  createdAt: Date;
}

export interface DevChapterEntry {
  _id: string;
  courseId: string;
  subjectId: string;
  title: string;
  order: number;
  createdAt: Date;
}

export interface DevLessonEntry {
  _id: string;
  courseId: string;
  subjectId: string;
  chapterId: string;
  title: string;
  description?: string;
  teacherName?: string;
  order: number;
  videoKey?: string;
  videoUrl?: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: ILessonPdfResource[];
  durationText: string;
  fileSizeBytes?: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  isPublished: boolean;
  isLiveRecording: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DevEnrollmentEntry {
  _id: string;
  userId: string;
  courseId: string;
  courseTitle: string;
  amountPaid: number;
  currency: string;
  paymentStatus: 'free' | 'paid' | 'refunded';
  transactionId?: string;
  enrolledAt: Date;
}

export interface DevCampaignEntry {
  _id: string;
  title: string;
  message: string;
  imageUrl?: string;
  type: NotificationCampaignType;
  targetAudience: NotificationAudienceType;
  targetCourseId?: string;
  targetAppVersion?: string;
  selectedUserIds: string[];
  status: NotificationCampaignStatus;
  scheduledAt?: Date;
  sentAt?: Date;
  stats: {
    totalRecipients: number;
    deliveredCount: number;
    failedCount: number;
    clickCount: number;
  };
  createdBy: string;
  createdAt: Date;
}

export interface DevNotificationEntry {
  _id: string;
  userId: string;
  campaignId?: string;
  title: string;
  message: string;
  imageUrl?: string;
  type: string;
  courseId?: string;
  read: boolean;
  clicked: boolean;
  createdAt: Date;
}

export interface DevAuditEntry {
  _id: string;
  actorId: string;
  actorRole: UserRole;
  actorAdminRole?: AdminRole;
  actorName?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

export interface DevAppConfigEntry {
  androidVersion: string;
  iosVersion: string;
  minSupportedVersion: string;
  latestVersion: string;
  totalDownloads: number;
  updateMode: AppUpdateMode;
  announcementTitle: string;
  updateMessage: string;
  playStoreUrl: string;
  appStoreUrl: string;
  updatedAt: Date;
}

export interface DevUploadJobEntry {
  _id: string;
  ownerId: string;
  ownerRole: 'admin' | 'teacher';
  ownerName: string;
  clientUploadKey: string;
  courseId: string;
  courseTitle: string;
  sectionId?: string;
  chapterId?: string;
  editingLessonId?: string;
  lessonId?: string;
  lessonOrder?: number;
  title: string;
  description: string;
  teacherName: string;
  durationText: string;
  isPublished: boolean;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfResources: IUploadJobPdf[];
  fileName: string;
  mimeType: string;
  totalBytes: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
  progress: number;
  stagingPrefix: string;
  finalVideoKey?: string;
  finalVideoUrl?: string;
  status: UploadJobStatus;
  statusMessage: string;
  errorMessage?: string;
  retryCount: number;
  lastActivityAt: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const now = new Date();

const demoCourseId = '1';
const demoSectionId = 'sec-1';
const demoChapterId = 'ch-1';

const initialCourses = new Map<string, DevCourseEntry>([
  [
    demoCourseId,
    {
      _id: demoCourseId,
      title: 'Pranavone JEE Physics 2027',
      slug: 'pranavone-jee-physics-2027',
      description:
        'Master Mechanics, Laws of Motion, Electrostatics, and Rotational Dynamics with step-by-step numerical problem solving.',
      category: 'Physics',
      targetClass: 'Class 11',
      courseType: 'Recorded',
      language: 'Hinglish',
      startDate: new Date('2026-11-30'),
      startedOnText: "30th Nov'26",
      instructorName: 'Pranav Sir',
      durationText: '15h',
      bannerBg: '#FFF4E6',
      bannerAccent: '#C2410C',
      examTarget: 'JEE 2027',
      price: 4149,
      isFree: true,
      status: 'published',
      enrollmentCount: 0,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
  ],
]);

const initialSections = new Map<string, DevSectionEntry>([
  [
    demoSectionId,
    {
      _id: demoSectionId,
      courseId: demoCourseId,
      title: 'Section 1: Mechanics & Kinematics',
      order: 0,
      createdAt: now,
    },
  ],
]);

const initialChapters = new Map<string, DevChapterEntry>([
  [
    demoChapterId,
    {
      _id: demoChapterId,
      courseId: demoCourseId,
      subjectId: demoSectionId,
      title: 'Chapter 1 · Motion',
      order: 0,
      createdAt: now,
    },
  ],
]);

const initialLessons = new Map<string, DevLessonEntry>([
  [
    'v1-1',
    {
      _id: 'v1-1',
      courseId: demoCourseId,
      subjectId: demoSectionId,
      chapterId: demoChapterId,
      title: 'Lecture 1: Vectors & Kinematics Basics',
      description:
        'Core vector addition, resolution, and projectile motion equations.',
      teacherName: 'Pranav Sir',
      order: 0,
      videoUrl: '',
      pdfResources: [],
      durationText: 'Demo',
      isPublished: true,
      isLiveRecording: false,
      createdAt: now,
      updatedAt: now,
    },
  ],
]);

export const devAuthStore = {
  otps: [] as DevOtpEntry[],
  users: new Map<string, DevUserEntry>(),
  profiles: new Map<string, DevProfileEntry>(),
  sessions: new Map<string, DevSessionEntry>(),
  courses: initialCourses,
  sections: initialSections,
  chapters: initialChapters,
  lessons: initialLessons,
  enrollments: new Map<string, DevEnrollmentEntry>(),
  campaigns: new Map<string, DevCampaignEntry>(),
  notifications: new Map<string, DevNotificationEntry>(),
  uploadJobs: new Map<string, DevUploadJobEntry>(),
  auditLogs: [] as DevAuditEntry[],
  appConfig: {
    androidVersion: '1.0.0',
    iosVersion: '1.0.0',
    minSupportedVersion: '1.0.0',
    latestVersion: '1.0.0',
    totalDownloads: 0,
    updateMode: 'none',
    announcementTitle: 'Pranavone Update Available',
    updateMessage: 'Upgrade to the latest version of Pranavone.',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.pranavone.app',
    appStoreUrl: 'https://apps.apple.com/app/pranavone',
    updatedAt: now,
  } as DevAppConfigEntry,
  newId: () => String(new Types.ObjectId()),
};
