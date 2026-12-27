import { type Document, model, Schema, type Types } from 'mongoose';

export interface IEnrollment extends Document {
  userId: Types.ObjectId;
  courseId: Types.ObjectId;
  courseTitle: string;
  amountPaid: number;
  currency: string;
  paymentStatus: 'free' | 'paid' | 'refunded';
  transactionId?: string;
  enrolledAt: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const enrollmentSchema = new Schema<IEnrollment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    courseTitle: { type: String, required: true, trim: true, maxlength: 160 },
    amountPaid: { type: Number, min: 0, default: 0 },
    currency: { type: String, default: 'INR', maxlength: 8 },
    paymentStatus: {
      type: String,
      enum: ['free', 'paid', 'refunded'],
      default: 'paid',
    },
    transactionId: { type: String, trim: true, maxlength: 120 },
    enrolledAt: { type: Date, default: Date.now },
    expiresAt: { type: Date },
  },
  { timestamps: true },
);

enrollmentSchema.index({ userId: 1, courseId: 1 }, { unique: true });
enrollmentSchema.index({ courseId: 1, createdAt: -1 });

export const Enrollment = model<IEnrollment>('Enrollment', enrollmentSchema);
