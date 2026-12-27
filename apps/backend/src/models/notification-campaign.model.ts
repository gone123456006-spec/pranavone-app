import { type Document, model, Schema, type Types } from 'mongoose';

export type NotificationCampaignType =
  | 'general'
  | 'new_course'
  | 'new_video'
  | 'new_pdf'
  | 'live_reminder'
  | 'exam'
  | 'important';

export type NotificationAudienceType =
  | 'all'
  | 'selected'
  | 'course'
  | 'app_version'
  | 'new_students'
  | 'active'
  | 'inactive';

export type NotificationCampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'sent'
  | 'failed';

export interface INotificationCampaign extends Document {
  title: string;
  message: string;
  imageUrl?: string;
  type: NotificationCampaignType;
  targetAudience: NotificationAudienceType;
  targetCourseId?: string;
  targetAppVersion?: string;
  selectedUserIds: string[];
  status: NotificationCampaignStatus;
  scheduledAt?: Date;
  sentAt?: Date;
  stats: {
    totalRecipients: number;
    deliveredCount: number;
    failedCount: number;
    clickCount: number;
  };
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const notificationCampaignSchema = new Schema<INotificationCampaign>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    imageUrl: { type: String, trim: true },
    type: {
      type: String,
      enum: [
        'general',
        'new_course',
        'new_video',
        'new_pdf',
        'live_reminder',
        'exam',
        'important',
      ],
      default: 'general',
    },
    targetAudience: {
      type: String,
      enum: [
        'all',
        'selected',
        'course',
        'app_version',
        'new_students',
        'active',
        'inactive',
      ],
      default: 'all',
    },
    targetCourseId: { type: String, trim: true },
    targetAppVersion: { type: String, trim: true, maxlength: 32 },
    selectedUserIds: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'sent', 'failed'],
      default: 'draft',
    },
    scheduledAt: { type: Date },
    sentAt: { type: Date },
    stats: {
      totalRecipients: { type: Number, default: 0 },
      deliveredCount: { type: Number, default: 0 },
      failedCount: { type: Number, default: 0 },
      clickCount: { type: Number, default: 0 },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

notificationCampaignSchema.index({ status: 1, createdAt: -1 });
notificationCampaignSchema.index({ status: 1, scheduledAt: 1 });

export const NotificationCampaign = model<INotificationCampaign>(
  'NotificationCampaign',
  notificationCampaignSchema,
);
