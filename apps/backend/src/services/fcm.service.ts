import { getMessaging } from 'firebase-admin/messaging';
import { logger } from '../utils/logger';
import { getFirebaseApp, isFirebaseConfigured } from './firebase.service';

export interface FcmMulticastResult {
  deliveredCount: number;
  failedCount: number;
  invalidTokens: string[];
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export async function dispatchFcmMulticast(params: {
  tokens: string[];
  title: string;
  body: string;
  imageUrl?: string;
  data?: Record<string, string>;
}): Promise<FcmMulticastResult> {
  const uniqueTokens = Array.from(
    new Set(params.tokens.map((t) => t.trim()).filter(Boolean)),
  );
  if (uniqueTokens.length === 0) {
    return { deliveredCount: 0, failedCount: 0, invalidTokens: [] };
  }

  if (!isFirebaseConfigured()) {
    logger.info(
      { recipientTokens: uniqueTokens.length, title: params.title },
      'FCM credentials not set; delivered via in-app Notification store',
    );
    return {
      deliveredCount: uniqueTokens.length,
      failedCount: 0,
      invalidTokens: [],
    };
  }

  try {
    const messaging = getMessaging(getFirebaseApp());
    let deliveredCount = 0;
    let failedCount = 0;
    const invalidTokens: string[] = [];

    // FCM sendEachForMulticast supports up to 500 tokens per batch
    for (let i = 0; i < uniqueTokens.length; i += 500) {
      const batch = uniqueTokens.slice(i, i + 500);
      const res = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: {
          title: params.title,
          body: params.body,
          ...(params.imageUrl ? { imageUrl: params.imageUrl } : {}),
        },
        data: params.data ?? {},
        android: {
          priority: 'high',
          notification: {
            sound: 'default',
            channelId: 'pranavone_default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              'content-available': 1,
            },
          },
        },
      });
      deliveredCount += res.successCount;
      failedCount += res.failureCount;

      res.responses.forEach((resp, idx) => {
        const code = resp.error?.code;
        if (!resp.success && code && INVALID_TOKEN_CODES.has(code)) {
          const badToken = batch[idx];
          if (badToken) invalidTokens.push(badToken);
        }
      });
    }

    return { deliveredCount, failedCount, invalidTokens };
  } catch (err) {
    logger.error({ err }, 'FCM multicast dispatch error');
    return {
      deliveredCount: 0,
      failedCount: uniqueTokens.length,
      invalidTokens: [],
    };
  }
}
