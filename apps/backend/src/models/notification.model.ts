import { type Document, model, Schema, type Types } from 'mongoose';

export interface INotification extends Document {
  userId: Types.ObjectId;
  campaignId?: Types.ObjectId;
  title: string;
  message: string;
  imageUrl?: string;
  type: string;
  courseId?: string;
  read: boolean;
  clicked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'NotificationCampaign' },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    imageUrl: { type: String, trim: true },
    type: { type: String, trim: true, default: 'general', maxlength: 60 },
    courseId: { type: String, trim: true },
    read: { type: Boolean, default: false },
    clicked: { type: Boolean, default: false },
  },
  { timestamps: true },
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ campaignId: 1 });

export const Notification = model<INotification>(
  'Notification',
  notificationSchema,
);
