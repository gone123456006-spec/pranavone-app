import { type Document, model, Schema, type Types } from 'mongoose';

export interface IUserSettings extends Document {
  userId: Types.ObjectId;
  privacySettings: {
    showProfilePhoto: 'everyone' | 'contacts' | 'nobody';
    showLastSeen: boolean;
  };
  notificationSettings: {
    pushEnabled: boolean;
    classReminders: boolean;
    testAlerts: boolean;
  };
  language: string;
  theme: 'light' | 'dark' | 'system';
  createdAt: Date;
  updatedAt: Date;
}

const userSettingsSchema = new Schema<IUserSettings>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    privacySettings: {
      showProfilePhoto: {
        type: String,
        enum: ['everyone', 'contacts', 'nobody'],
        default: 'everyone',
      },
      showLastSeen: { type: Boolean, default: true },
    },
    notificationSettings: {
      pushEnabled: { type: Boolean, default: true },
      classReminders: { type: Boolean, default: true },
      testAlerts: { type: Boolean, default: true },
    },
    language: { type: String, trim: true, default: 'en', maxlength: 20 },
    theme: {
      type: String,
      enum: ['light', 'dark', 'system'],
      default: 'light',
    },
  },
  { timestamps: true },
);

export const UserSettings = model<IUserSettings>(
  'UserSettings',
  userSettingsSchema,
);
