import { type Document, model, Schema, type Types } from 'mongoose';

export interface ISession extends Document {
  userId: Types.ObjectId;
  refreshTokenHash: string;
  previousRefreshTokenHash?: string;
  deviceId: string;
  deviceName?: string;
  platform?: string;
  appVersion?: string;
  ip?: string;
  expiresAt: Date;
  revoked: boolean;
  revokedAt?: Date;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    refreshTokenHash: { type: String, required: true, unique: true },
    previousRefreshTokenHash: { type: String },
    deviceId: { type: String, required: true, trim: true, maxlength: 120 },
    deviceName: { type: String, trim: true, maxlength: 120 },
    platform: { type: String, trim: true, maxlength: 40 },
    appVersion: { type: String, trim: true, maxlength: 32 },
    ip: { type: String, trim: true, maxlength: 64 },
    expiresAt: { type: Date, required: true },
    revoked: { type: Boolean, default: false },
    revokedAt: { type: Date },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

sessionSchema.index({ userId: 1, revoked: 1, expiresAt: -1 });
sessionSchema.index({ userId: 1, deviceId: 1 });

export const Session = model<ISession>('Session', sessionSchema);
