import { env } from '../config/env';
import { isMongoConnected } from '../middleware/admin.middleware';
import {
  Enrollment,
  Notification,
  NotificationCampaign,
  User,
} from '../models';
import { logger } from '../utils/logger';
import { devAuthStore } from './dev-store.service';
import { dispatchFcmMulticast } from './fcm.service';

export interface TargetFilter {
  targetAudience: string;
  targetCourseId?: string;
  targetAppVersion?: string;
  selectedUserIds: string[];
}

export async function resolveNotificationRecipients(
  payload: TargetFilter,
): Promise<Array<{ id: string; fcmToken?: string }>> {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  if (isMongoConnected()) {
    const query: Record<string, unknown> = { role: 'student' };
    if (payload.targetAudience === 'selected') {
      query._id = { $in: payload.selectedUserIds };
    } else if (payload.targetAudience === 'app_version' && payload.targetAppVersion) {
      query.appVersion = payload.targetAppVersion;
    } else if (payload.targetAudience === 'new_students') {
      query.createdAt = { $gte: sevenDaysAgo };
    } else if (payload.targetAudience === 'active') {
      query.accountStatus = 'active';
      query.isActive = true;
    } else if (payload.targetAudience === 'inactive') {
      query.accountStatus = { $ne: 'active' };
    } else if (payload.targetAudience === 'course' && payload.targetCourseId) {
      const enr = await Enrollment.find({ courseId: payload.targetCourseId })
        .select('userId')
        .lean();
      query.$or = [
        { _id: { $in: enr.map((e) => e.userId) } },
        { enrolledCourseIds: payload.targetCourseId },
      ];
    }
    const users = await User.find(query).select('_id fcmToken').lean();
    return users.map((u) => ({ id: String(u._id), fcmToken: u.fcmToken }));
  }

  let users = Array.from(devAuthStore.users.values()).filter(
    (u) => u.role === 'student',
  );
  if (payload.targetAudience === 'selected') {
    users = users.filter((u) => payload.selectedUserIds.includes(u._id));
  } else if (payload.targetAudience === 'app_version' && payload.targetAppVersion) {
    users = users.filter(
      (u) => (u.appVersion ?? '1.0.0') === payload.targetAppVersion,
    );
  } else if (payload.targetAudience === 'new_students') {
    users = users.filter((u) => (u.createdAt ?? u.lastLoginAt) >= sevenDaysAgo);
  } else if (payload.targetAudience === 'active') {
    users = users.filter((u) => u.accountStatus === 'active' && u.isActive);
  } else if (payload.targetAudience === 'inactive') {
    users = users.filter((u) => u.accountStatus !== 'active' || !u.isActive);
  } else if (payload.targetAudience === 'course' && payload.targetCourseId) {
    const enrolledIds = new Set(
      Array.from(devAuthStore.enrollments.values())
        .filter((e) => e.courseId === payload.targetCourseId)
        .map((e) => e.userId),
    );
    users = users.filter(
      (u) =>
        enrolledIds.has(u._id) ||
        (u.enrolledCourseIds ?? []).includes(payload.targetCourseId!),
    );
  }

  return users.map((u) => ({ id: u._id, fcmToken: u.fcmToken }));
}

export async function pruneInvalidFcmTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  if (isMongoConnected()) {
    await User.updateMany(
      { fcmToken: { $in: tokens } },
      { $unset: { fcmToken: '' } },
    ).catch(() => {});
    return;
  }
  const badSet = new Set(tokens);
  for (const user of devAuthStore.users.values()) {
    if (user.fcmToken && badSet.has(user.fcmToken)) {
      user.fcmToken = undefined;
    }
  }
}

/**
 * Finds all scheduled campaigns whose `scheduledAt <= now` and dispatches them
 * via FCM + isolated per-user in-app Notification records.
 */
export async function processDueScheduledCampaigns(
  now = new Date(),
): Promise<number> {
  let processed = 0;

  if (isMongoConnected()) {
    const due = await NotificationCampaign.find({
      status: 'scheduled',
      scheduledAt: { $lte: now },
    })
      .sort({ scheduledAt: 1 })
      .limit(20);

    for (const camp of due) {
      try {
        const recipients = await resolveNotificationRecipients({
          targetAudience: camp.targetAudience,
          targetCourseId: camp.targetCourseId,
          targetAppVersion: camp.targetAppVersion,
          selectedUserIds: camp.selectedUserIds,
        });

        const fcmResult = await dispatchFcmMulticast({
          tokens: recipients.map((r) => r.fcmToken ?? '').filter(Boolean),
          title: camp.title,
          body: camp.message,
          imageUrl: camp.imageUrl,
          data: {
            type: camp.type,
            campaignId: String(camp._id),
            ...(camp.targetCourseId ? { courseId: camp.targetCourseId } : {}),
          },
        });
        await pruneInvalidFcmTokens(fcmResult.invalidTokens);

        camp.status = 'sent';
        camp.sentAt = new Date();
        camp.stats = {
          totalRecipients: recipients.length,
          deliveredCount: Math.max(0, recipients.length - fcmResult.failedCount),
          failedCount: fcmResult.failedCount,
          clickCount: camp.stats.clickCount,
        };
        await camp.save();

        if (recipients.length > 0) {
          await Notification.insertMany(
            recipients.map((r) => ({
              userId: r.id,
              campaignId: camp._id,
              title: camp.title,
              message: camp.message,
              imageUrl: camp.imageUrl,
              type: camp.type,
              courseId: camp.targetCourseId,
              read: false,
              clicked: false,
            })),
          );
        }
        processed += 1;
      } catch (err) {
        logger.error({ err, campaignId: String(camp._id) }, 'Scheduled campaign dispatch failed');
        camp.status = 'failed';
        await camp.save().catch(() => {});
      }
    }
    return processed;
  }

  for (const camp of devAuthStore.campaigns.values()) {
    if (
      camp.status !== 'scheduled' ||
      !camp.scheduledAt ||
      camp.scheduledAt.getTime() > now.getTime()
    ) {
      continue;
    }

    const recipients = await resolveNotificationRecipients(camp);
    const fcmResult = await dispatchFcmMulticast({
      tokens: recipients.map((r) => r.fcmToken ?? '').filter(Boolean),
      title: camp.title,
      body: camp.message,
      imageUrl: camp.imageUrl,
      data: { type: camp.type, campaignId: camp._id },
    });
    await pruneInvalidFcmTokens(fcmResult.invalidTokens);

    camp.status = 'sent';
    camp.sentAt = new Date();
    camp.stats.totalRecipients = recipients.length;
    camp.stats.deliveredCount = Math.max(0, recipients.length - fcmResult.failedCount);
    camp.stats.failedCount = fcmResult.failedCount;

    for (const r of recipients) {
      const nid = devAuthStore.newId();
      devAuthStore.notifications.set(nid, {
        _id: nid,
        userId: r.id,
        campaignId: camp._id,
        title: camp.title,
        message: camp.message,
        imageUrl: camp.imageUrl,
        type: camp.type,
        courseId: camp.targetCourseId,
        read: false,
        clicked: false,
        createdAt: new Date(),
      });
    }
    processed += 1;
  }

  return processed;
}

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;

export function startNotificationScheduler(): void {
  if (schedulerTimer || env.NODE_ENV === 'test') return;
  schedulerTimer = setInterval(() => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    void processDueScheduledCampaigns()
      .then((count) => {
        if (count > 0) {
          logger.info({ count }, 'Dispatched due scheduled notification campaigns');
        }
      })
      .catch((err) => {
        logger.error({ err }, 'Notification scheduler tick failed');
      })
      .finally(() => {
        schedulerRunning = false;
      });
  }, env.NOTIFICATION_SCHEDULER_INTERVAL_MS);
  schedulerTimer.unref?.();
}

export function stopNotificationScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
