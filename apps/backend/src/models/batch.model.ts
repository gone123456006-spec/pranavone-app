import { type Document, model, Schema, type Types } from 'mongoose';

export interface IBatch extends Document {
  courseId: Types.ObjectId;
  name: string;
  startDate: Date;
  endDate?: Date;
  teacherIds: Types.ObjectId[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    teacherIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

batchSchema.index({ courseId: 1, isActive: 1 });
batchSchema.index({ teacherIds: 1 });

export const Batch = model<IBatch>('Batch', batchSchema);
