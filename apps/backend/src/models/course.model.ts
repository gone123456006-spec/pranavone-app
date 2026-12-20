import { type Document, model, Schema, type Types } from 'mongoose';

export type CourseStatus = 'draft' | 'published' | 'archived';

export interface ICourse extends Document {
  title: string;
  slug: string;
  description?: string;
  thumbnailKey?: string;
  examTarget?: string;
  price: number;
  discountPrice?: number;
  validityDays: number;
  status: CourseStatus;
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
    thumbnailKey: { type: String, trim: true },
    examTarget: { type: String, trim: true, maxlength: 80 },
    price: { type: Number, required: true, min: 0, default: 0 },
    discountPrice: { type: Number, min: 0 },
    validityDays: { type: Number, min: 1, default: 365 },
    status: {
      type: String,
      enum: ['draft', 'published', 'archived'],
      default: 'draft',
      required: true,
    },
    teacherIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

courseSchema.index({ status: 1, examTarget: 1, createdAt: -1 });
courseSchema.index({ teacherIds: 1 });

export const Course = model<ICourse>('Course', courseSchema);
