import { type Document, model, Schema } from 'mongoose';

export type UserRole = 'student' | 'teacher' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'deleted';

export interface IUser extends Document {
  firebaseUid?: string;
  phone?: string;
  email?: string;
  name?: string;
  username?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  isPhoneVerified: boolean;
  isActive: boolean;
  isOnboarded: boolean;
  profileCompleted: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    firebaseUid: { type: String, trim: true, unique: true, sparse: true },
    phone: { type: String, trim: true, unique: true, sparse: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    name: { type: String, trim: true, maxlength: 120 },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      maxlength: 40,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin'],
      default: 'student',
      required: true,
    },
    accountStatus: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      required: true,
    },
    isPhoneVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isOnboarded: { type: Boolean, default: false },
    profileCompleted: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ createdAt: -1 });

export const User = model<IUser>('User', userSchema);
