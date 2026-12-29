import { type Document, type Model, model, models, Schema, type Types } from 'mongoose';

export type UploadJobStatus =
  | 'pending'
  | 'uploading'
  | 'paused'
  | 'retrying'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface IUploadJobPdf {
  title: string;
  fileKey: string;
  fileUrl: string;
  sizeBytes?: number;
}

export interface IUploadJob extends Document {
  ownerId: Types.ObjectId;
  ownerRole: 'admin' | 'teacher';
  ownerName: string;
  clientUploadKey: string;
  courseId: Types.ObjectId;
  courseTitle: string;
  sectionId?: Types.ObjectId;
  chapterId?: Types.ObjectId;
  editingLessonId?: Types.ObjectId;
  lessonId?: Types.ObjectId;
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

const uploadJobPdfSchema = new Schema<IUploadJobPdf>(
  {
    title: { type: String, required: true, trim: true },
    fileKey: { type: String, required: true, trim: true },
    fileUrl: { type: String, default: '', trim: true },
    sizeBytes: { type: Number },
  },
  { _id: false },
);

const uploadJobSchema = new Schema<IUploadJob>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    ownerRole: {
      type: String,
      enum: ['admin', 'teacher'],
      required: true,
    },
    ownerName: { type: String, default: 'Instructor', trim: true },
    clientUploadKey: { type: String, required: true, trim: true, index: true },
    courseId: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    courseTitle: { type: String, required: true, trim: true },
    sectionId: { type: Schema.Types.ObjectId, ref: 'Subject' },
    chapterId: { type: Schema.Types.ObjectId, ref: 'Chapter' },
    editingLessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
    lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
    lessonOrder: { type: Number },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    teacherName: { type: String, default: 'Pranavone Faculty', trim: true },
    durationText: { type: String, default: '0:00', trim: true },
    isPublished: { type: Boolean, default: true },
    thumbnailKey: { type: String, trim: true },
    thumbnailUrl: { type: String, trim: true },
    pdfResources: { type: [uploadJobPdfSchema], default: [] },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, default: 'video/mp4', trim: true },
    totalBytes: { type: Number, required: true, min: 1 },
    originalFileSizeBytes: { type: Number, min: 0 },
    compressionSavedBytes: { type: Number, min: 0 },
    compressionPercent: { type: Number, min: 0, max: 100 },
    videoWidth: { type: Number, min: 0 },
    videoHeight: { type: Number, min: 0 },
    videoBitrateKbps: { type: Number, min: 0 },
    videoCodec: { type: String, trim: true, maxlength: 40 },
    videoFormat: { type: String, trim: true, maxlength: 40 },
    chunkSize: { type: Number, required: true, min: 1 },
    totalChunks: { type: Number, required: true, min: 1 },
    uploadedChunks: { type: [Number], default: [] },
    uploadedBytes: { type: Number, default: 0, min: 0 },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    stagingPrefix: { type: String, required: true, trim: true },
    finalVideoKey: { type: String, trim: true },
    finalVideoUrl: { type: String, trim: true },
    status: {
      type: String,
      enum: [
        'pending',
        'uploading',
        'paused',
        'retrying',
        'processing',
        'completed',
        'failed',
        'cancelled',
      ],
      default: 'pending',
      index: true,
    },
    statusMessage: { type: String, default: 'Pending upload' },
    errorMessage: { type: String },
    retryCount: { type: Number, default: 0, min: 0 },
    lastActivityAt: { type: Date, default: Date.now, index: true },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  { timestamps: true },
);

uploadJobSchema.index({ ownerId: 1, createdAt: -1 });
uploadJobSchema.index({ ownerId: 1, clientUploadKey: 1, status: 1 });
uploadJobSchema.index({ status: 1, lastActivityAt: 1 });

export const UploadJob: Model<IUploadJob> =
  (models.UploadJob as Model<IUploadJob> | undefined) ??
  model<IUploadJob>('UploadJob', uploadJobSchema);
