import { type Document, model, Schema, type Types } from 'mongoose';

export type AppUpdateMode = 'none' | 'optional' | 'mandatory';

export interface IAppConfig extends Document {
  singletonKey: string;
  androidVersion: string;
  iosVersion: string;
  minSupportedVersion: string;
  latestVersion: string;
  totalDownloads: number;
  updateMode: AppUpdateMode;
  announcementTitle: string;
  updateMessage: string;
  playStoreUrl: string;
  appStoreUrl: string;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const appConfigSchema = new Schema<IAppConfig>(
  {
    singletonKey: {
      type: String,
      default: 'global',
      unique: true,
      required: true,
    },
    androidVersion: { type: String, default: '1.0.0', trim: true, maxlength: 32 },
    iosVersion: { type: String, default: '1.0.0', trim: true, maxlength: 32 },
    minSupportedVersion: {
      type: String,
      default: '1.0.0',
      trim: true,
      maxlength: 32,
    },
    latestVersion: { type: String, default: '1.0.0', trim: true, maxlength: 32 },
    totalDownloads: { type: Number, default: 1280, min: 0 },
    updateMode: {
      type: String,
      enum: ['none', 'optional', 'mandatory'],
      default: 'optional',
    },
    announcementTitle: {
      type: String,
      default: 'New Pranavone Update Available',
      trim: true,
      maxlength: 160,
    },
    updateMessage: {
      type: String,
      default:
        'Update to the latest version for live classes, smooth mini-player, and offline PDF notes.',
      trim: true,
      maxlength: 600,
    },
    playStoreUrl: {
      type: String,
      default: 'https://play.google.com/store/apps/details?id=com.pranavone.app',
      trim: true,
    },
    appStoreUrl: {
      type: String,
      default: 'https://apps.apple.com/app/pranavone',
      trim: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const AppConfig = model<IAppConfig>('AppConfig', appConfigSchema);
