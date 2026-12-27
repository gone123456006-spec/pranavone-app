import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import {
  AppConfig,
  Chapter,
  Course,
  Enrollment,
  Lesson,
  StudentProfile,
  Subject,
  User,
  UserSettings,
} from '../models';
import { logger } from '../utils/logger';

const DEMO_PHONE = '+919999999999';
const DEMO_COURSE_SLUG = 'pranavone-jee-physics-2027';

/**
 * Idempotent production seed script for MongoDB Atlas (`pranavone` database).
 * Safe to run multiple times — uses upserts and never creates duplicate records.
 *
 * Usage:
 *   npm --workspace=apps/backend run seed
 */
async function runSeed(): Promise<void> {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing in apps/backend/.env');
  }

  await connectDatabase();

  if (mongoose.connection.readyState !== 1) {
    throw new Error('Failed to establish MongoDB Atlas connection.');
  }

  logger.info('Synchronizing MongoDB indexes...');
  await Promise.all([
    User.syncIndexes(),
    StudentProfile.syncIndexes(),
    UserSettings.syncIndexes(),
    Course.syncIndexes(),
    Subject.syncIndexes(),
    Chapter.syncIndexes(),
    Lesson.syncIndexes(),
    Enrollment.syncIndexes(),
    AppConfig.syncIndexes(),
  ]);

  // 1. Super Admin account (uses .env credentials)
  const adminEmail = (env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@pranavone.in').toLowerCase();
  const adminPassword = env.ADMIN_BOOTSTRAP_PASSWORD ?? 'Pranavone@2027';
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  const superAdmin = await User.findOneAndUpdate(
    { email: adminEmail },
    {
      $setOnInsert: {
        email: adminEmail,
        passwordHash,
        name: 'Super Admin',
        role: 'admin',
        adminRole: 'super_admin',
        accountStatus: 'active',
        isPhoneVerified: true,
        isActive: true,
        isOnboarded: true,
        profileCompleted: true,
      },
    },
    { new: true, upsert: true },
  );

  // 2. Global AppConfig singleton
  await AppConfig.findOneAndUpdate(
    { singletonKey: 'global' },
    {
      $setOnInsert: {
        singletonKey: 'global',
        androidVersion: '1.0.0',
        iosVersion: '1.0.0',
        minSupportedVersion: '1.0.0',
        latestVersion: '1.0.0',
        totalDownloads: 0,
        updateMode: 'none',
        announcementTitle: 'Pranavone App Update',
        updateMessage: 'Stay up to date with the latest lectures and PDF notes.',
        playStoreUrl: 'https://play.google.com/store/apps/details?id=com.pranavone.app',
        appStoreUrl: 'https://apps.apple.com/app/pranavone',
        updatedBy: superAdmin._id,
      },
    },
    { new: true, upsert: true },
  );

  // 3. Test Student account (+919999999999 / OTP 123456)
  const demoStudent = await User.findOneAndUpdate(
    { phone: DEMO_PHONE },
    {
      $setOnInsert: {
        phone: DEMO_PHONE,
        name: 'Demo Student',
        role: 'student',
        accountStatus: 'active',
        isPhoneVerified: true,
        isActive: true,
        isOnboarded: true,
        profileCompleted: true,
        subscriptionStatus: 'free',
        appVersion: '1.0.0',
        platform: 'android',
        lastLoginAt: new Date(),
      },
    },
    { new: true, upsert: true },
  );

  await StudentProfile.findOneAndUpdate(
    { userId: demoStudent._id },
    {
      $setOnInsert: {
        userId: demoStudent._id,
        educationLevel: '10+2 / Intermediate (Class 11–12)',
        examTarget: 'JEE 2027',
        subjects: ['Physics', 'Mathematics', 'Chemistry'],
        language: 'en',
        state: 'Delhi (NCT)',
        bio: 'Demo student account for testing.',
      },
    },
    { new: true, upsert: true },
  );

  await UserSettings.findOneAndUpdate(
    { userId: demoStudent._id },
    { $setOnInsert: { userId: demoStudent._id, language: 'en', theme: 'light' } },
    { new: true, upsert: true },
  );

  // 4. Single Essential Demo Course -> Section -> Chapter -> Lesson
  const demoCourse = await Course.findOneAndUpdate(
    { slug: DEMO_COURSE_SLUG },
    {
      $setOnInsert: {
        title: 'Pranavone JEE Physics 2027',
        slug: DEMO_COURSE_SLUG,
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
        validityDays: 365,
        status: 'published',
        enrollmentCount: 1,
        createdBy: superAdmin._id,
        teacherIds: [superAdmin._id],
      },
    },
    { new: true, upsert: true },
  );

  const demoSection = await Subject.findOneAndUpdate(
    { courseId: demoCourse._id, order: 0 },
    {
      $setOnInsert: {
        courseId: demoCourse._id,
        title: 'Section 1: Mechanics & Kinematics',
        order: 0,
      },
    },
    { new: true, upsert: true },
  );

  const demoChapter = await Chapter.findOneAndUpdate(
    { courseId: demoCourse._id, subjectId: demoSection._id, order: 0 },
    {
      $setOnInsert: {
        courseId: demoCourse._id,
        subjectId: demoSection._id,
        title: 'Chapter 1 · Motion',
        order: 0,
      },
    },
    { new: true, upsert: true },
  );

  await Lesson.findOneAndUpdate(
    { courseId: demoCourse._id, chapterId: demoChapter._id, order: 0 },
    {
      $setOnInsert: {
        courseId: demoCourse._id,
        subjectId: demoSection._id,
        chapterId: demoChapter._id,
        title: 'Lecture 1: Vectors & Kinematics Basics',
        description:
          'Core vector addition, resolution, and projectile motion equations.',
        teacherName: 'Pranav Sir',
        type: 'video',
        order: 0,
        durationText: 'Demo',
        videoUrl: '',
        pdfResources: [],
        isFreePreview: true,
        isPublished: true,
        isLiveRecording: false,
      },
    },
    { new: true, upsert: true },
  );

  // 5. Enroll the demo student in the free demo course
  await Enrollment.findOneAndUpdate(
    { userId: demoStudent._id, courseId: demoCourse._id },
    {
      $setOnInsert: {
        userId: demoStudent._id,
        courseId: demoCourse._id,
        courseTitle: demoCourse.title,
        amountPaid: 0,
        currency: 'INR',
        paymentStatus: 'free',
        enrolledAt: new Date(),
      },
    },
    { new: true, upsert: true },
  );

  await User.updateOne(
    { _id: demoStudent._id },
    { $addToSet: { enrolledCourseIds: demoCourse._id } },
  );

  const [userCount, courseCount, lessonCount, enrollmentCount] = await Promise.all([
    User.countDocuments(),
    Course.countDocuments(),
    Lesson.countDocuments(),
    Enrollment.countDocuments(),
  ]);

  logger.info(
    {
      database: mongoose.connection.name,
      adminEmail,
      demoPhone: DEMO_PHONE,
      counts: {
        users: userCount,
        courses: courseCount,
        lessons: lessonCount,
        enrollments: enrollmentCount,
      },
    },
    'MongoDB Atlas seed completed successfully',
  );
}

runSeed()
  .then(async () => {
    await disconnectDatabase();
    process.exit(0);
  })
  .catch(async (err) => {
    logger.error({ err }, 'Seed failed');
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  });
