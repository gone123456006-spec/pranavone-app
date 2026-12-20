import { type Document, model, Schema, type Types } from 'mongoose';

export interface IStudentProfile extends Document {
  userId: Types.ObjectId;
  photoKey?: string;
  avatarUrl?: string;
  bio?: string;
  educationLevel?: string;
  classOrQualification?: string;
  boardOrUniversity?: string;
  stream?: string;
  examTarget?: string;
  targetYear?: number;
  subjects: string[];
  language: string;
  city?: string;
  state?: string;
  createdAt: Date;
  updatedAt: Date;
}

const studentProfileSchema = new Schema<IStudentProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    photoKey: { type: String, trim: true },
    avatarUrl: { type: String, trim: true, maxlength: 500 },
    bio: { type: String, trim: true, maxlength: 500 },
    educationLevel: { type: String, trim: true, maxlength: 60 },
    classOrQualification: { type: String, trim: true, maxlength: 80 },
    boardOrUniversity: { type: String, trim: true, maxlength: 100 },
    stream: { type: String, trim: true, maxlength: 60 },
    examTarget: { type: String, trim: true, maxlength: 80 },
    targetYear: { type: Number, min: 2024, max: 2040 },
    subjects: { type: [String], default: [] },
    language: { type: String, trim: true, default: 'en', maxlength: 20 },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
  },
  { timestamps: true },
);

studentProfileSchema.index({ examTarget: 1, targetYear: 1 });

export const StudentProfile = model<IStudentProfile>(
  'StudentProfile',
  studentProfileSchema,
);
