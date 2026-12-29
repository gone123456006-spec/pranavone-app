import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { buildCorsOptions } from '../config/cors';
import { Course } from '../models';
import { isMongoConnected } from '../middleware/admin.middleware';
import { devAuthStore } from '../services/dev-store.service';
import { verifyAccessToken } from '../utils/jwt';
import { logger } from '../utils/logger';

export interface LiveWatcherInfo {
  userId: string;
  name: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  educationLevel?: string;
  state?: string;
  handRaised: boolean;
  isMuted: boolean;
  isBlocked: boolean;
  joinedAt: string;
}

export interface LiveRoomMessage {
  id: string;
  userId: string;
  sender: string;
  text: string;
  time: string;
  type: 'chat' | 'doubt' | 'hand';
  isTeacher: boolean;
  avatarUrl?: string;
}

interface InternalRoomState {
  courseId: string;
  watchers: Map<string, LiveWatcherInfo & { socketIds: Set<string> }>;
  messages: LiveRoomMessage[];
  pinnedMessage: LiveRoomMessage | null;
  chatEnabled: boolean;
  mutedUserIds: Set<string>;
  blockedUserIds: Set<string>;
}

interface AuthedSocket extends Socket {
  data: {
    userId?: string;
    role?: 'student' | 'teacher' | 'admin';
    joinedCourseIds?: Set<string>;
  };
}

let ioInstance: SocketIOServer | null = null;
const liveRooms = new Map<string, InternalRoomState>();

function getOrCreateRoom(courseId: string): InternalRoomState {
  let room = liveRooms.get(courseId);
  if (!room) {
    room = {
      courseId,
      watchers: new Map(),
      messages: [],
      pinnedMessage: null,
      chatEnabled: true,
      mutedUserIds: new Set(),
      blockedUserIds: new Set(),
    };
    liveRooms.set(courseId, room);
  }
  return room;
}

function serializeWatchers(room: InternalRoomState): LiveWatcherInfo[] {
  return Array.from(room.watchers.values()).map((w) => ({
    userId: w.userId,
    name: w.name,
    phone: w.phone,
    email: w.email,
    avatarUrl: w.avatarUrl,
    educationLevel: w.educationLevel,
    state: w.state,
    handRaised: w.handRaised,
    isMuted: room.mutedUserIds.has(w.userId),
    isBlocked: room.blockedUserIds.has(w.userId),
    joinedAt: w.joinedAt,
  }));
}

function serializeRoomState(room: InternalRoomState) {
  return {
    courseId: room.courseId,
    viewerCount: room.watchers.size,
    watchers: serializeWatchers(room),
    messages: room.messages,
    pinnedMessage: room.pinnedMessage,
    chatEnabled: room.chatEnabled,
    mutedUserIds: Array.from(room.mutedUserIds),
    blockedUserIds: Array.from(room.blockedUserIds),
  };
}

async function syncViewerCountToStore(courseId: string, count: number): Promise<void> {
  try {
    if (isMongoConnected()) {
      await Course.updateOne(
        { _id: courseId, 'liveSession.isLive': true },
        { $set: { 'liveSession.viewerCount': Math.max(0, count) } },
      );
    } else {
      const c = devAuthStore.courses.get(courseId);
      if (c?.liveSession?.isLive) {
        c.liveSession.viewerCount = Math.max(0, count);
      }
    }
  } catch {
    // Non-fatal telemetry sync
  }
}

function broadcastRoomWatchers(courseId: string, room: InternalRoomState): void {
  if (!ioInstance) return;
  const watchers = serializeWatchers(room);
  const viewerCount = watchers.length;
  ioInstance.to(`live:${courseId}`).emit('live:viewers', {
    courseId,
    viewerCount,
    watchers,
  });
  void syncViewerCountToStore(courseId, viewerCount);
}

function broadcastModeration(courseId: string, room: InternalRoomState): void {
  if (!ioInstance) return;
  ioInstance.to(`live:${courseId}`).emit('live:moderation', {
    courseId,
    chatEnabled: room.chatEnabled,
    mutedUserIds: Array.from(room.mutedUserIds),
    blockedUserIds: Array.from(room.blockedUserIds),
  });
}

function isAdminSocket(socket: AuthedSocket): boolean {
  return socket.data.role === 'admin' || socket.data.role === 'teacher';
}

export function emitCatalogUpdated(reason: string, resourceId?: string): void {
  if (!ioInstance) return;
  ioInstance.emit('catalog:updated', {
    reason,
    resourceId,
    timestamp: new Date().toISOString(),
  });
}

export function emitNotificationBroadcast(campaignId?: string): void {
  if (!ioInstance) return;
  ioInstance.emit('notification:new', {
    campaignId,
    timestamp: new Date().toISOString(),
  });
}

export function emitLiveEnded(courseId: string): void {
  if (!ioInstance) return;
  ioInstance.to(`live:${courseId}`).emit('live:ended', {
    courseId,
    timestamp: new Date().toISOString(),
  });
  liveRooms.delete(courseId);
}

export function emitCourseDeleted(courseId: string): void {
  if (!ioInstance) return;
  const timestamp = new Date().toISOString();
  ioInstance.emit('course:deleted', {
    courseId,
    timestamp,
  });
  ioInstance.emit('catalog:updated', {
    reason: 'DELETE_COURSE',
    resourceId: courseId,
    timestamp,
  });
  if (liveRooms.has(courseId)) {
    emitLiveEnded(courseId);
  }
}

export function emitLessonDeleted(courseId: string, lessonId: string): void {
  if (!ioInstance) return;
  const timestamp = new Date().toISOString();
  ioInstance.emit('lesson:deleted', {
    courseId,
    lessonId,
    timestamp,
  });
  ioInstance.emit('catalog:updated', {
    reason: 'DELETE_LESSON',
    resourceId: lessonId,
    timestamp,
  });
}

export function initSockets(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: buildCorsOptions(),
  });
  ioInstance = io;

  io.use((socket: AuthedSocket, next) => {
    const rawToken =
      (socket.handshake.auth?.token as string | undefined) ||
      (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');

    if (rawToken) {
      try {
        const decoded = verifyAccessToken(rawToken);
        socket.data.userId = decoded.sub;
        socket.data.role = decoded.role;
      } catch {
        // Allow public catalog listeners without an expired token crashing the handshake
      }
    }
    socket.data.joinedCourseIds = new Set();
    next();
  });

  io.on('connection', (socket: AuthedSocket) => {
    logger.debug(
      { socketId: socket.id, role: socket.data.role ?? 'guest' },
      'Socket client connected',
    );

    socket.on(
      'live:join',
      (payload: {
        courseId?: string;
        asAdmin?: boolean;
        profile?: {
          name?: string;
          phone?: string;
          email?: string;
          avatarUrl?: string;
          educationLevel?: string;
          state?: string;
        };
      }) => {
        const courseId = String(payload?.courseId ?? '').trim();
        if (!courseId) return;

        const room = getOrCreateRoom(courseId);
        const userId = socket.data.userId || `guest-${socket.id}`;
        const adminJoining = Boolean(payload?.asAdmin) && isAdminSocket(socket);

        if (!adminJoining && room.blockedUserIds.has(userId)) {
          socket.emit('live:blocked', {
            courseId,
            reason: 'You have been blocked from this live class by the instructor.',
          });
          return;
        }

        void socket.join(`live:${courseId}`);
        socket.data.joinedCourseIds?.add(courseId);

        if (!adminJoining) {
          const existing = room.watchers.get(userId);
          if (existing) {
            existing.socketIds.add(socket.id);
            if (payload?.profile?.name) existing.name = payload.profile.name;
            if (payload?.profile?.avatarUrl) existing.avatarUrl = payload.profile.avatarUrl;
            if (payload?.profile?.phone) existing.phone = payload.profile.phone;
            if (payload?.profile?.educationLevel) {
              existing.educationLevel = payload.profile.educationLevel;
            }
            if (payload?.profile?.state) existing.state = payload.profile.state;
          } else {
            room.watchers.set(userId, {
              userId,
              name: payload?.profile?.name?.trim() || 'Student',
              phone: payload?.profile?.phone,
              email: payload?.profile?.email,
              avatarUrl: payload?.profile?.avatarUrl,
              educationLevel: payload?.profile?.educationLevel,
              state: payload?.profile?.state,
              handRaised: false,
              isMuted: room.mutedUserIds.has(userId),
              isBlocked: false,
              joinedAt: new Date().toISOString(),
              socketIds: new Set([socket.id]),
            });
          }
          broadcastRoomWatchers(courseId, room);
        }

        socket.emit('live:state', serializeRoomState(room));
      },
    );

    socket.on('live:leave', (payload: { courseId?: string }) => {
      const courseId = String(payload?.courseId ?? '').trim();
      if (!courseId) return;
      void socket.leave(`live:${courseId}`);
      socket.data.joinedCourseIds?.delete(courseId);

      const room = liveRooms.get(courseId);
      const userId = socket.data.userId || `guest-${socket.id}`;
      const watcher = room?.watchers.get(userId);
      if (room && watcher) {
        watcher.socketIds.delete(socket.id);
        if (watcher.socketIds.size === 0) {
          room.watchers.delete(userId);
          broadcastRoomWatchers(courseId, room);
        }
      }
    });

    socket.on(
      'live:send-message',
      (payload: {
        courseId?: string;
        sender?: string;
        text?: string;
        type?: 'chat' | 'doubt' | 'hand';
        avatarUrl?: string;
      }) => {
        const courseId = String(payload?.courseId ?? '').trim();
        const text = String(payload?.text ?? '').trim().slice(0, 300);
        if (!courseId || !text) return;

        const room = getOrCreateRoom(courseId);
        const userId = socket.data.userId || `guest-${socket.id}`;
        const teacher = isAdminSocket(socket);

        if (!teacher) {
          if (room.blockedUserIds.has(userId)) {
            socket.emit('live:blocked', {
              courseId,
              reason: 'You have been blocked from this live class.',
            });
            return;
          }
          if (!room.chatEnabled) {
            socket.emit('live:error', {
              code: 'CHAT_DISABLED',
              message: 'Live chat is currently disabled by the instructor.',
            });
            return;
          }
          if (room.mutedUserIds.has(userId)) {
            socket.emit('live:error', {
              code: 'USER_MUTED',
              message: 'Your chat has been disabled by the instructor.',
            });
            return;
          }
        }

        const now = new Date();
        const msg: LiveRoomMessage = {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId,
          sender:
            payload?.sender?.trim() ||
            room.watchers.get(userId)?.name ||
            (teacher ? 'Instructor' : 'Student'),
          text,
          time: now.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          type: payload?.type === 'doubt' ? 'doubt' : payload?.type === 'hand' ? 'hand' : 'chat',
          isTeacher: teacher,
          avatarUrl: payload?.avatarUrl || room.watchers.get(userId)?.avatarUrl,
        };

        room.messages.push(msg);
        if (room.messages.length > 200) {
          room.messages = room.messages.slice(-200);
        }

        io.to(`live:${courseId}`).emit('live:message', { courseId, message: msg });
      },
    );

    socket.on(
      'live:raise-hand',
      (payload: { courseId?: string; raised?: boolean; sender?: string; avatarUrl?: string }) => {
        const courseId = String(payload?.courseId ?? '').trim();
        if (!courseId) return;
        const room = getOrCreateRoom(courseId);
        const userId = socket.data.userId || `guest-${socket.id}`;
        if (room.blockedUserIds.has(userId)) return;

        const watcher = room.watchers.get(userId);
        const raised = Boolean(payload?.raised);
        if (watcher) {
          watcher.handRaised = raised;
          broadcastRoomWatchers(courseId, room);
        }
        if (raised && room.chatEnabled && !room.mutedUserIds.has(userId)) {
          const msg: LiveRoomMessage = {
            id: `hand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            userId,
            sender: payload?.sender?.trim() || watcher?.name || 'Student',
            text: 'Raised hand to ask a doubt',
            time: new Date().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            type: 'hand',
            isTeacher: false,
            avatarUrl: payload?.avatarUrl || watcher?.avatarUrl,
          };
          room.messages.push(msg);
          if (room.messages.length > 200) room.messages = room.messages.slice(-200);
          io.to(`live:${courseId}`).emit('live:message', { courseId, message: msg });
        }
      },
    );

    socket.on('live:reaction', (payload: { courseId?: string; emoji?: string }) => {
      const courseId = String(payload?.courseId ?? '').trim();
      const emoji = String(payload?.emoji ?? '').trim().slice(0, 8);
      if (!courseId || !emoji) return;
      io.to(`live:${courseId}`).emit('live:reaction', { courseId, emoji });
    });

    // ---------------- Teacher / Admin Moderation Controls ----------------
    socket.on(
      'live:pin-message',
      (payload: { courseId?: string; messageId?: string; customText?: string; sender?: string }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        if (!courseId) return;
        const room = getOrCreateRoom(courseId);

        let target: LiveRoomMessage | null = null;
        if (payload?.messageId) {
          target = room.messages.find((m) => m.id === payload.messageId) ?? null;
        } else if (payload?.customText?.trim()) {
          target = {
            id: `pin-${Date.now()}`,
            userId: socket.data.userId || 'admin',
            sender: payload.sender?.trim() || 'Instructor',
            text: payload.customText.trim().slice(0, 260),
            time: 'Pinned',
            type: 'chat',
            isTeacher: true,
          };
        }

        room.pinnedMessage = target;
        io.to(`live:${courseId}`).emit('live:pinned', {
          courseId,
          pinnedMessage: target,
        });
      },
    );

    socket.on('live:unpin-message', (payload: { courseId?: string }) => {
      if (!isAdminSocket(socket)) return;
      const courseId = String(payload?.courseId ?? '').trim();
      if (!courseId) return;
      const room = getOrCreateRoom(courseId);
      room.pinnedMessage = null;
      io.to(`live:${courseId}`).emit('live:pinned', {
        courseId,
        pinnedMessage: null,
      });
    });

    socket.on(
      'live:delete-message',
      (payload: { courseId?: string; messageId?: string }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        const messageId = String(payload?.messageId ?? '').trim();
        if (!courseId || !messageId) return;
        const room = getOrCreateRoom(courseId);
        room.messages = room.messages.filter((m) => m.id !== messageId);
        if (room.pinnedMessage?.id === messageId) {
          room.pinnedMessage = null;
          io.to(`live:${courseId}`).emit('live:pinned', {
            courseId,
            pinnedMessage: null,
          });
        }
        io.to(`live:${courseId}`).emit('live:message-deleted', {
          courseId,
          messageId,
        });
      },
    );

    socket.on(
      'live:mute-user',
      (payload: { courseId?: string; userId?: string; muted?: boolean }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        const targetUserId = String(payload?.userId ?? '').trim();
        if (!courseId || !targetUserId) return;
        const room = getOrCreateRoom(courseId);

        if (payload?.muted === false) {
          room.mutedUserIds.delete(targetUserId);
        } else {
          room.mutedUserIds.add(targetUserId);
        }
        broadcastModeration(courseId, room);
        broadcastRoomWatchers(courseId, room);
      },
    );

    socket.on(
      'live:block-user',
      (payload: { courseId?: string; userId?: string; blocked?: boolean }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        const targetUserId = String(payload?.userId ?? '').trim();
        if (!courseId || !targetUserId) return;
        const room = getOrCreateRoom(courseId);

        if (payload?.blocked === false) {
          room.blockedUserIds.delete(targetUserId);
        } else {
          room.blockedUserIds.add(targetUserId);
          const watcher = room.watchers.get(targetUserId);
          if (watcher) {
            for (const sid of watcher.socketIds) {
              const targetSock = io.sockets.sockets.get(sid);
              if (targetSock) {
                targetSock.emit('live:blocked', {
                  courseId,
                  reason: 'You have been blocked from this live class by the instructor.',
                });
                void targetSock.leave(`live:${courseId}`);
              }
            }
            room.watchers.delete(targetUserId);
          }
          // Remove blocked user's messages from live feed
          room.messages = room.messages.filter((m) => m.userId !== targetUserId);
        }

        broadcastModeration(courseId, room);
        broadcastRoomWatchers(courseId, room);
        io.to(`live:${courseId}`).emit('live:state', serializeRoomState(room));
      },
    );

    socket.on(
      'live:toggle-chat',
      (payload: { courseId?: string; enabled?: boolean }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        if (!courseId) return;
        const room = getOrCreateRoom(courseId);
        room.chatEnabled = Boolean(payload?.enabled);
        broadcastModeration(courseId, room);
      },
    );

    socket.on(
      'live:lower-hand',
      (payload: { courseId?: string; userId?: string }) => {
        if (!isAdminSocket(socket)) return;
        const courseId = String(payload?.courseId ?? '').trim();
        const targetUserId = String(payload?.userId ?? '').trim();
        if (!courseId || !targetUserId) return;
        const room = getOrCreateRoom(courseId);
        const watcher = room.watchers.get(targetUserId);
        if (watcher) {
          watcher.handRaised = false;
          broadcastRoomWatchers(courseId, room);
        }
      },
    );

    socket.on('disconnect', (reason) => {
      const userId = socket.data.userId || `guest-${socket.id}`;
      for (const courseId of socket.data.joinedCourseIds ?? []) {
        const room = liveRooms.get(courseId);
        const watcher = room?.watchers.get(userId);
        if (room && watcher) {
          watcher.socketIds.delete(socket.id);
          if (watcher.socketIds.size === 0) {
            room.watchers.delete(userId);
            broadcastRoomWatchers(courseId, room);
          }
        }
      }
      logger.debug({ socketId: socket.id, reason }, 'Socket client disconnected');
    });
  });

  return io;
}
