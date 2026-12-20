import { type Document, model, Schema, type Types } from 'mongoose';

export type LessonType = 'video' | 'pdf' | 'assignment' | 'test';

export interface ILesson extends Document {
  courseId: Types.ObjectId;
  subjectId: Types.ObjectId;
  chapterId: Types.ObjectId;
  title: string;
  type: LessonType;
  order: number;
  videoKey?: string;
  pdfKey?: string;
  durationSeconds?: number;
  isFreePreview: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const lessonSchema = new Schema<ILesson>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    chapterId: { type: Schema.Types.ObjectId, ref: 'Chapter', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    type: {
      type: String,
      enum: ['video', 'pdf', 'assignment', 'test'],
      default: 'video',
      required: true,
    },
    order: { type: Number, default: 0, min: 0 },
    videoKey: { type: String, trim: true },
    pdfKey: { type: String, trim: true },
    durationSeconds: { type: Number, min: 0 },
    isFreePreview: { type: Boolean, default: false },
  },
  { timestamps: true },
);

lessonSchema.index({ chapterId: 1, order: 1 });
lessonSchema.index({ courseId: 1, isFreePreview: 1 });

export const Lesson = model<ILesson>('Lesson', lessonSchema);
