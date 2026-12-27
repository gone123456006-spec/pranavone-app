import { type Document, model, Schema } from 'mongoose';

export type UserRole = 'student' | 'teacher' | 'admin';
export type AdminRole =
  | 'super_admin'
  | 'course_manager'
  | 'student_manager'
  | 'notification_manager'
  | 'teacher';
export type AccountStatus = 'active' | 'suspended' | 'deleted';
export type TeacherVerificationStatus = 'pending' | 'approved' | 'rejected';

export interface ITeacherProfile {
  avatarUrl?: string;
  headline?: string;
  bio?: string;
  subjects: string[];
  experienceYears?: number;
  qualification?: string;
  city?: string;
}

export interface IUser extends Document {
  firebaseUid?: string;
  adminGoogleUid?: string;
  phone?: string;
  email?: string;
  passwordHash?: string;
  name?: string;
  username?: string;
  role: UserRole;
  adminRole?: AdminRole;
  accountStatus: AccountStatus;
  isPhoneVerified: boolean;
  isActive: boolean;
  isOnboarded: boolean;
  profileCompleted: boolean;
  teacherVerificationStatus?: TeacherVerificationStatus;
  fcmToken?: string;
  appVersion?: string;
  platform?: 'android' | 'ios' | 'web';
  subscriptionStatus: 'free' | 'active' | 'expired';
  enrolledCourseIds: Array<Schema.Types.ObjectId | string>;
  teacherProfile?: ITeacherProfile;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    firebaseUid: { type: String, trim: true, unique: true, sparse: true },
    adminGoogleUid: { type: String, trim: true },
    phone: { type: String, trim: true, unique: true, sparse: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    name: { type: String, trim: true, maxlength: 120 },
    passwordHash: { type: String, select: false },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      maxlength: 40,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin'],
      default: 'student',
      required: true,
    },
    adminRole: {
      type: String,
      enum: [
        'super_admin',
        'course_manager',
        'student_manager',
        'notification_manager',
        'teacher',
      ],
    },
    accountStatus: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      required: true,
    },
    isPhoneVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isOnboarded: { type: Boolean, default: false },
    profileCompleted: { type: Boolean, default: false },
    teacherVerificationStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    fcmToken: { type: String, trim: true },
    appVersion: { type: String, trim: true, maxlength: 32 },
    platform: { type: String, enum: ['android', 'ios', 'web'] },
    subscriptionStatus: {
      type: String,
      enum: ['free', 'active', 'expired'],
      default: 'free',
    },
    enrolledCourseIds: [{ type: Schema.Types.ObjectId, ref: 'Course' }],
    teacherProfile: {
      avatarUrl: { type: String, trim: true, maxlength: 500 },
      headline: { type: String, trim: true, maxlength: 160 },
      bio: { type: String, trim: true, maxlength: 1500 },
      subjects: { type: [String], default: [] },
      experienceYears: { type: Number, min: 0, max: 60 },
      qualification: { type: String, trim: true, maxlength: 160 },
      city: { type: String, trim: true, maxlength: 80 },
    },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ role: 1, appVersion: 1 });
userSchema.index({ createdAt: -1 });

export const User = model<IUser>('User', userSchema);
