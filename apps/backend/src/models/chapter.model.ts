import { type Document, model, Schema, type Types } from 'mongoose';

export interface IChapter extends Document {
  courseId: Types.ObjectId;
  subjectId: Types.ObjectId;
  title: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const chapterSchema = new Schema<IChapter>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    order: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

chapterSchema.index({ subjectId: 1, order: 1 });
chapterSchema.index({ courseId: 1 });

export const Chapter = model<IChapter>('Chapter', chapterSchema);
