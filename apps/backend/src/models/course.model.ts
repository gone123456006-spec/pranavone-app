import { type Document, model, Schema, type Types } from 'mongoose';

export type CourseStatus = 'draft' | 'published' | 'unpublished' | 'archived';
export type CourseDeliveryType = 'Recorded' | 'Ongoing';

export interface ICourseLiveSession {
  isLive: boolean;
  title: string;
  chapter: string;
  instructor: string;
  startedAt?: Date;
  viewerCount: number;
  videoUrl?: string;
}

export interface ICourse extends Document {
  title: string;
  slug: string;
  description?: string;
  category: string;
  targetClass: string;
  courseType: CourseDeliveryType;
  language: string;
  startDate?: Date;
  endDate?: Date;
  startedOnText?: string;
  instructorName: string;
  durationText: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  bannerBg: string;
  bannerAccent: string;
  examTarget?: string;
  price: number;
  discountPrice?: number;
  isFree: boolean;
  validityDays: number;
  status: CourseStatus;
  enrollmentCount: number;
  liveSession?: ICourseLiveSession;
  teacherIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const courseSchema = new Schema<ICourse>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    description: { type: String, trim: true, maxlength: 4000 },
    category: { type: String, trim: true, default: 'Physics', maxlength: 80 },
    targetClass: { type: String, trim: true, default: 'Class 11', maxlength: 80 },
    courseType: {
      type: String,
      enum: ['Recorded', 'Ongoing'],
      default: 'Recorded',
    },
    language: { type: String, trim: true, default: 'Hinglish', maxlength: 40 },
    startDate: { type: Date },
    endDate: { type: Date },
    startedOnText: { type: String, trim: true, maxlength: 60 },
    instructorName: { type: String, trim: true, default: 'Pranavone Faculty', maxlength: 120 },
    durationText: { type: String, trim: true, default: '12h', maxlength: 40 },
    thumbnailKey: { type: String, trim: true },
    thumbnailUrl: { type: String, trim: true },
    bannerBg: { type: String, trim: true, default: '#F3F4F6', maxlength: 20 },
    bannerAccent: { type: String, trim: true, default: '#111827', maxlength: 20 },
    examTarget: { type: String, trim: true, maxlength: 80 },
    price: { type: Number, required: true, min: 0, default: 0 },
    discountPrice: { type: Number, min: 0 },
    isFree: { type: Boolean, default: false },
    validityDays: { type: Number, min: 1, default: 365 },
    status: {
      type: String,
      enum: ['draft', 'published', 'unpublished', 'archived'],
      default: 'draft',
      required: true,
    },
    enrollmentCount: { type: Number, min: 0, default: 0 },
    liveSession: {
      isLive: { type: Boolean, default: false },
      title: { type: String, trim: true },
      chapter: { type: String, trim: true },
      instructor: { type: String, trim: true },
      startedAt: { type: Date },
      viewerCount: { type: Number, default: 0 },
      videoUrl: { type: String, trim: true },
    },
    teacherIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

courseSchema.index({ status: 1, examTarget: 1, createdAt: -1 });
courseSchema.index({ teacherIds: 1 });

export const Course = model<ICourse>('Course', courseSchema);
