import type { Response } from 'express';
import { z } from 'zod';
import { isMongoConnected } from '../middleware/admin.middleware';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import {
  Notification,
  PrivateMessage,
  UserKeyPair,
  UserSettings,
} from '../models';
import { devAuthStore } from '../services/dev-store.service';

export const updateSettingsSchema = z.object({
  language: z.string().trim().min(2).max(20).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  notificationSettings: z
    .object({
      pushEnabled: z.boolean().optional(),
      classReminders: z.boolean().optional(),
      testAlerts: z.boolean().optional(),
    })
    .optional(),
  privacySettings: z
    .object({
      showProfilePhoto: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      showLastSeen: z.boolean().optional(),
    })
    .optional(),
});

export const registerKeySchema = z.object({
  publicKey: z.string().trim().min(16).max(2048),
  algorithm: z.string().trim().max(40).default('ECDH-P256'),
});

export const sendEncryptedMessageSchema = z.object({
  recipientId: z.string().trim().min(12).max(64),
  ciphertext: z.string().min(1).max(16384),
  iv: z.string().min(8).max(128),
  authTag: z.string().min(8).max(128),
  keyVersion: z.number().int().min(1).default(1),
});

export const mediaKeyQuerySchema = z.object({
  key: z.string().trim().min(3).max(300),
});

export async function getSettingsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const settings = await UserSettings.findOneAndUpdate(
    { userId: req.auth.userId },
    { $setOnInsert: { userId: req.auth.userId } },
    { new: true, upsert: true },
  );
  res.status(200).json({ success: true, data: settings });
}

export async function updateSettingsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const payload = req.body as z.infer<typeof updateSettingsSchema>;
  const settings = await UserSettings.findOneAndUpdate(
    { userId: req.auth.userId },
    { $set: payload },
    { new: true, upsert: true },
  );
  res.status(200).json({ success: true, data: settings });
}

export async function listNotificationsHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  if (!isMongoConnected()) {
    const items = Array.from(devAuthStore.notifications.values())
      .filter((n) => n.userId === req.auth?.userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 50);
    res.status(200).json({ success: true, data: items });
    return;
  }
  const items = await Notification.find({ userId: req.auth.userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.status(200).json({ success: true, data: items });
}

export async function markNotificationReadHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const id = String(req.params.id ?? '');
  if (!isMongoConnected()) {
    const item = devAuthStore.notifications.get(id);
    if (!item || item.userId !== req.auth.userId) {
      throw new AppError('Notification not found.', 404, 'NOT_FOUND');
    }
    item.read = true;
    res.status(200).json({ success: true, data: item });
    return;
  }
  const updated = await Notification.findOneAndUpdate(
    { _id: id, userId: req.auth.userId },
    { $set: { read: true } },
    { new: true },
  );
  if (!updated) {
    throw new AppError('Notification not found.', 404, 'NOT_FOUND');
  }
  res.status(200).json({ success: true, data: updated });
}

export async function registerPublicKeyHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const { publicKey, algorithm } = req.body as z.infer<typeof registerKeySchema>;
  const keyDoc = await UserKeyPair.findOneAndUpdate(
    { userId: req.auth.userId },
    { $set: { publicKey, algorithm } },
    { new: true, upsert: true },
  );
  res.status(200).json({
    success: true,
    data: {
      userId: String(keyDoc.userId),
      publicKey: keyDoc.publicKey,
      algorithm: keyDoc.algorithm,
    },
  });
}

export async function getPublicKeyHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const targetUserId = String(req.params.userId ?? '');
  const keyDoc = await UserKeyPair.findOne({ userId: targetUserId }).lean();
  if (!keyDoc) {
    throw new AppError('Public key not found.', 404, 'NOT_FOUND');
  }
  res.status(200).json({
    success: true,
    data: {
      userId: String(keyDoc.userId),
      publicKey: keyDoc.publicKey,
      algorithm: keyDoc.algorithm,
    },
  });
}

export async function sendEncryptedMessageHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const { recipientId, ciphertext, iv, authTag, keyVersion } =
    req.body as z.infer<typeof sendEncryptedMessageSchema>;

  const msg = await PrivateMessage.create({
    senderId: req.auth.userId,
    recipientId,
    ciphertext,
    iv,
    authTag,
    keyVersion,
  });

  res.status(201).json({
    success: true,
    data: {
      id: String(msg._id),
      senderId: String(msg.senderId),
      recipientId: String(msg.recipientId),
      ciphertext: msg.ciphertext,
      iv: msg.iv,
      authTag: msg.authTag,
      keyVersion: msg.keyVersion,
      createdAt: msg.createdAt,
    },
  });
}

export async function listEncryptedMessagesHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const peerId = String(req.params.peerId ?? '');
  const myId = req.auth.userId;

  const messages = await PrivateMessage.find({
    $or: [
      { senderId: myId, recipientId: peerId },
      { senderId: peerId, recipientId: myId },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.status(200).json({ success: true, data: messages });
}

export function assertOwnedMediaKey(userId: string, key: string): void {
  const normalized = key.replace(/^\/+/, '');
  const expectedPrefix = `users/${userId}/`;
  if (!normalized.startsWith(expectedPrefix) || normalized.includes('..')) {
    throw new AppError(
      'Access denied to requested media object.',
      403,
      'FORBIDDEN',
    );
  }
}

export async function getPrivateMediaAccessHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  if (!req.auth) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  const key = String(req.query.key ?? '');
  assertOwnedMediaKey(req.auth.userId, key);
  res.status(200).json({
    success: true,
    data: {
      authorized: true,
      ownerId: req.auth.userId,
      key,
    },
  });
}
