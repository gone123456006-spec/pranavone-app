import { type Document, model, Schema } from 'mongoose';

export interface IOtpRequest extends Document {
  phone: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  blockedUntil?: Date;
  used: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const otpRequestSchema = new Schema<IOtpRequest>(
  {
    phone: { type: String, required: true, trim: true },
    otpHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    blockedUntil: { type: Date },
    used: { type: Boolean, default: false },
  },
  { timestamps: true },
);

otpRequestSchema.index({ phone: 1, createdAt: -1 });
otpRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const OtpRequest = model<IOtpRequest>('OtpRequest', otpRequestSchema);
