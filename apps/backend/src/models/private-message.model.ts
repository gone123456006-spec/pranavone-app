import { type Document, model, Schema, type Types } from 'mongoose';

export interface IUserKeyPair extends Document {
  userId: Types.ObjectId;
  publicKey: string;
  algorithm: string;
  createdAt: Date;
  updatedAt: Date;
}

const userKeyPairSchema = new Schema<IUserKeyPair>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    publicKey: { type: String, required: true, trim: true, maxlength: 2048 },
    algorithm: { type: String, default: 'ECDH-P256', maxlength: 40 },
  },
  { timestamps: true },
);

export const UserKeyPair = model<IUserKeyPair>(
  'UserKeyPair',
  userKeyPairSchema,
);

export interface IPrivateMessage extends Document {
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  createdAt: Date;
}

const privateMessageSchema = new Schema<IPrivateMessage>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ciphertext: { type: String, required: true, maxlength: 16384 },
    iv: { type: String, required: true, maxlength: 128 },
    authTag: { type: String, required: true, maxlength: 128 },
    keyVersion: { type: Number, default: 1, min: 1 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

privateMessageSchema.index({ senderId: 1, recipientId: 1, createdAt: -1 });
privateMessageSchema.index({ recipientId: 1, createdAt: -1 });

export const PrivateMessage = model<IPrivateMessage>(
  'PrivateMessage',
  privateMessageSchema,
);
