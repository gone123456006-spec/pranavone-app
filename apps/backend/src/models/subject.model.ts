import { type Document, model, Schema, type Types } from 'mongoose';

export interface ISubject extends Document {
  courseId: Types.ObjectId;
  title: string;
  description?: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const subjectSchema = new Schema<ISubject>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000 },
    order: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

subjectSchema.index({ courseId: 1, order: 1 });

export const Subject = model<ISubject>('Subject', subjectSchema);
