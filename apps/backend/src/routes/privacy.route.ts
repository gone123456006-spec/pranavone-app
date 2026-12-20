import { Router } from 'express';
import {
  getPrivateMediaAccessHandler,
  getPublicKeyHandler,
  getSettingsHandler,
  listEncryptedMessagesHandler,
  listNotificationsHandler,
  markNotificationReadHandler,
  registerKeySchema,
  registerPublicKeyHandler,
  sendEncryptedMessageHandler,
  sendEncryptedMessageSchema,
  updateSettingsHandler,
  updateSettingsSchema,
} from '../controllers/privacy.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';

export const privacyRouter = Router();

privacyRouter.get('/settings', requireAuth, getSettingsHandler);
privacyRouter.put(
  '/settings',
  requireAuth,
  validateBody(updateSettingsSchema),
  updateSettingsHandler,
);

privacyRouter.get('/notifications', requireAuth, listNotificationsHandler);
privacyRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  markNotificationReadHandler,
);

privacyRouter.put(
  '/e2ee/keys',
  requireAuth,
  validateBody(registerKeySchema),
  registerPublicKeyHandler,
);
privacyRouter.get('/e2ee/keys/:userId', requireAuth, getPublicKeyHandler);

privacyRouter.post(
  '/messages',
  requireAuth,
  validateBody(sendEncryptedMessageSchema),
  sendEncryptedMessageHandler,
);
privacyRouter.get('/messages/:peerId', requireAuth, listEncryptedMessagesHandler);

privacyRouter.get('/media/private', requireAuth, getPrivateMediaAccessHandler);
