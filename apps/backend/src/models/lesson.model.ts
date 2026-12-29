import { type Document, model, Schema, type Types } from 'mongoose';

export type LessonType = 'video' | 'pdf' | 'assignment' | 'test';

export interface ILessonPdfResource {
  title: string;
  fileKey: string;
  fileUrl: string;
  sizeBytes?: number;
}

export interface ILesson extends Document {
  courseId: Types.ObjectId;
  subjectId: Types.ObjectId;
  chapterId: Types.ObjectId;
  title: string;
  description?: string;
  teacherName?: string;
  type: LessonType;
  order: number;
  videoKey?: string;
  videoUrl?: string;
  thumbnailKey?: string;
  thumbnailUrl?: string;
  pdfKey?: string;
  pdfUrl?: string;
  pdfResources: ILessonPdfResource[];
  durationSeconds?: number;
  durationText?: string;
  fileSizeBytes?: number;
  originalFileSizeBytes?: number;
  compressionSavedBytes?: number;
  compressionPercent?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoBitrateKbps?: number;
  videoCodec?: string;
  videoFormat?: string;
  isFreePreview: boolean;
  isPublished: boolean;
  isLiveRecording: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const lessonSchema = new Schema<ILesson>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    chapterId: { type: Schema.Types.ObjectId, ref: 'Chapter', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 3000 },
    teacherName: { type: String, trim: true, maxlength: 120 },
    type: {
      type: String,
      enum: ['video', 'pdf', 'assignment', 'test'],
      default: 'video',
      required: true,
    },
    order: { type: Number, default: 0, min: 0 },
    videoKey: { type: String, trim: true },
    videoUrl: { type: String, trim: true },
    thumbnailKey: { type: String, trim: true },
    thumbnailUrl: { type: String, trim: true },
    pdfKey: { type: String, trim: true },
    pdfUrl: { type: String, trim: true },
    pdfResources: [
      {
        title: { type: String, required: true, trim: true, maxlength: 160 },
        fileKey: { type: String, required: true, trim: true },
        fileUrl: { type: String, required: true, trim: true },
        sizeBytes: { type: Number, min: 0 },
      },
    ],
    durationSeconds: { type: Number, min: 0 },
    durationText: { type: String, trim: true, maxlength: 40 },
    fileSizeBytes: { type: Number, min: 0 },
    originalFileSizeBytes: { type: Number, min: 0 },
    compressionSavedBytes: { type: Number, min: 0 },
    compressionPercent: { type: Number, min: 0, max: 100 },
    videoWidth: { type: Number, min: 0 },
    videoHeight: { type: Number, min: 0 },
    videoBitrateKbps: { type: Number, min: 0 },
    videoCodec: { type: String, trim: true, maxlength: 40 },
    videoFormat: { type: String, trim: true, maxlength: 40 },
    isFreePreview: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
    isLiveRecording: { type: Boolean, default: false },
  },
  { timestamps: true },
);

lessonSchema.index({ chapterId: 1, order: 1 });
lessonSchema.index({ courseId: 1, isPublished: 1 });

export const Lesson = model<ILesson>('Lesson', lessonSchema);
