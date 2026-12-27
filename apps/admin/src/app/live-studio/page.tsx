'use client';

import {
  Ban,
  ExternalLink,
  Hand,
  MessageSquare,
  MessageSquareOff,
  MicOff,
  Pin,
  PinOff,
  Radio,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  UserCheck,
  Users,
  Volume2,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { AdminShell } from '@/components/admin-shell';
import { EmptyState, SkeletonGrid } from '@/components/ui';
import { ADMIN_API_BASE, adminApi } from '@/lib/api';
import { useAdminStore } from '@/store/admin.store';

interface AdminCourseItem {
  id: string;
  title: string;
  targetClass: string;
  instructorName: string;
  courseType: 'Recorded' | 'Ongoing';
  liveSession?: {
    isLive: boolean;
    title: string;
    chapter: string;
    instructor: string;
    viewerCount: number;
    videoUrl?: string;
  };
}

interface LiveWatcherInfo {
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

interface LiveRoomMessage {
  id: string;
  userId: string;
  sender: string;
  text: string;
  time: string;
  type: 'chat' | 'doubt' | 'hand';
  isTeacher: boolean;
  avatarUrl?: string;
}

function resolveSocketBaseUrl(): string {
  return ADMIN_API_BASE.replace(/\/api\/v1\/?$/, '');
}

export default function LiveStudioPage() {
  const admin = useAdminStore((s) => s.admin);
  const pushToast = useAdminStore((s) => s.pushToast);

  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<AdminCourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');

  // Go-Live controls
  const [liveTitle, setLiveTitle] = useState('');
  const [liveChapter, setLiveChapter] = useState('');
  const [liveVideoUrl, setLiveVideoUrl] = useState('');
  const [togglingLive, setTogglingLive] = useState(false);

  // Real-time live room state
  const [connected, setConnected] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [watchers, setWatchers] = useState<LiveWatcherInfo[]>([]);
  const [messages, setMessages] = useState<LiveRoomMessage[]>([]);
  const [pinnedMessage, setPinnedMessage] = useState<LiveRoomMessage | null>(null);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [mutedUserIds, setMutedUserIds] = useState<string[]>([]);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);

  const [teacherDraft, setTeacherDraft] = useState('');
  const [watcherSearch, setWatcherSearch] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const loadCourses = useCallback(async () => {
    try {
      const res = await adminApi.get('/admin/courses');
      const list = (res.data.data ?? []) as AdminCourseItem[];
      setCourses(list);
      setSelectedCourseId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        const liveFirst = list.find((c) => c.liveSession?.isLive);
        return liveFirst?.id ?? list[0]?.id ?? '';
      });
    } catch {
      // Handled by 401 interceptor
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!admin) return;
    const timer = window.setTimeout(() => {
      void loadCourses();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, loadCourses]);

  // Connect Socket.IO to the selected live room as authenticated Admin/Teacher
  useEffect(() => {
    if (!admin || !selectedCourseId) return;

    const token =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem('pranavone_admin_token') ?? ''
        : '';

    const socket = io(resolveSocketBaseUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('live:join', {
        courseId: selectedCourseId,
        asAdmin: true,
        profile: { name: admin.name },
      });
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on(
      'live:state',
      (state: {
        viewerCount: number;
        watchers: LiveWatcherInfo[];
        messages: LiveRoomMessage[];
        pinnedMessage: LiveRoomMessage | null;
        chatEnabled: boolean;
        mutedUserIds: string[];
        blockedUserIds: string[];
      }) => {
        setViewerCount(state.viewerCount ?? 0);
        setWatchers(state.watchers ?? []);
        setMessages(state.messages ?? []);
        setPinnedMessage(state.pinnedMessage ?? null);
        setChatEnabled(state.chatEnabled ?? true);
        setMutedUserIds(state.mutedUserIds ?? []);
        setBlockedUserIds(state.blockedUserIds ?? []);
      },
    );

    socket.on(
      'live:viewers',
      (payload: { viewerCount: number; watchers: LiveWatcherInfo[] }) => {
        setViewerCount(payload.viewerCount ?? 0);
        setWatchers(payload.watchers ?? []);
      },
    );

    socket.on('live:message', (payload: { message: LiveRoomMessage }) => {
      setMessages((prev) => [...prev.slice(-199), payload.message]);
    });

    socket.on('live:message-deleted', (payload: { messageId: string }) => {
      setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
    });

    socket.on('live:pinned', (payload: { pinnedMessage: LiveRoomMessage | null }) => {
      setPinnedMessage(payload.pinnedMessage ?? null);
    });

    socket.on(
      'live:moderation',
      (payload: {
        chatEnabled: boolean;
        mutedUserIds: string[];
        blockedUserIds: string[];
      }) => {
        setChatEnabled(payload.chatEnabled);
        setMutedUserIds(payload.mutedUserIds ?? []);
        setBlockedUserIds(payload.blockedUserIds ?? []);
      },
    );

    return () => {
      socket.emit('live:leave', { courseId: selectedCourseId });
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [admin, selectedCourseId]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId);
  const isLive = Boolean(selectedCourse?.liveSession?.isLive);

  const handleGoLive = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    setTogglingLive(true);
    try {
      await adminApi.post(`/admin/courses/${selectedCourse.id}/live`, {
        action: 'start',
        title: liveTitle.trim() || `Live Class: ${selectedCourse.title}`,
        chapter: liveChapter.trim() || 'Live Classroom',
        instructor: selectedCourse.instructorName || admin?.name || 'Instructor',
        videoUrl: liveVideoUrl.trim(),
      });
      pushToast({
        title: 'Live class started!',
        description: 'Students see the red LIVE badge immediately in real time.',
      });
      await loadCourses();
    } catch {
      pushToast({ title: 'Could not start live session', variant: 'error' });
    } finally {
      setTogglingLive(false);
    }
  };

  const handleEndLive = async () => {
    if (!selectedCourse) return;
    setTogglingLive(true);
    try {
      await adminApi.post(`/admin/courses/${selectedCourse.id}/live`, {
        action: 'end',
        saveRecording: true,
      });
      pushToast({
        title: 'Live class ended & saved',
        description: 'Converted to Recorded lesson and synced to all student apps.',
      });
      await loadCourses();
    } catch {
      pushToast({ title: 'Could not end live session', variant: 'error' });
    } finally {
      setTogglingLive(false);
    }
  };

  const handleSendTeacherMessage = (e: FormEvent) => {
    e.preventDefault();
    const text = teacherDraft.trim();
    if (!text || !selectedCourseId || !socketRef.current) return;
    socketRef.current.emit('live:send-message', {
      courseId: selectedCourseId,
      sender: selectedCourse?.instructorName || admin?.name || 'Instructor',
      text,
      type: 'chat',
    });
    setTeacherDraft('');
  };

  const handlePinMessage = (msg: LiveRoomMessage) => {
    socketRef.current?.emit('live:pin-message', {
      courseId: selectedCourseId,
      messageId: msg.id,
    });
    pushToast({ title: 'Message pinned for all students' });
  };

  const handleUnpin = () => {
    socketRef.current?.emit('live:unpin-message', { courseId: selectedCourseId });
  };

  const handleDeleteMessage = (messageId: string) => {
    socketRef.current?.emit('live:delete-message', {
      courseId: selectedCourseId,
      messageId,
    });
  };

  const handleToggleMuteUser = (userId: string, currentlyMuted: boolean) => {
    socketRef.current?.emit('live:mute-user', {
      courseId: selectedCourseId,
      userId,
      muted: !currentlyMuted,
    });
    pushToast({
      title: currentlyMuted ? 'Student chat enabled' : 'Student chat disabled',
    });
  };

  const handleToggleBlockUser = (userId: string, currentlyBlocked: boolean) => {
    socketRef.current?.emit('live:block-user', {
      courseId: selectedCourseId,
      userId,
      blocked: !currentlyBlocked,
    });
    pushToast({
      title: currentlyBlocked ? 'Student unblocked' : 'Student blocked from live class',
      variant: currentlyBlocked ? 'info' : 'error',
    });
  };

  const handleToggleGlobalChat = () => {
    socketRef.current?.emit('live:toggle-chat', {
      courseId: selectedCourseId,
      enabled: !chatEnabled,
    });
    pushToast({
      title: chatEnabled ? 'Live chat paused for students' : 'Live chat enabled',
    });
  };

  const handleLowerHand = (userId: string) => {
    socketRef.current?.emit('live:lower-hand', {
      courseId: selectedCourseId,
      userId,
    });
  };

  const filteredWatchers = watchers.filter((w) => {
    const q = watcherSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      w.name.toLowerCase().includes(q) ||
      (w.phone ?? '').toLowerCase().includes(q) ||
      (w.state ?? '').toLowerCase().includes(q)
    );
  });

  const raisedHandCount = watchers.filter((w) => w.handRaised).length;

  return (
    <AdminShell
      title="Live Studio"
      subtitle="YouTube-style real-time live classroom control, viewer profiles, and chat moderation"
      actions={
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
              connected
                ? 'bg-[#DCFCE7] text-[#057642] dark:bg-[#0F2E1D] dark:text-[#22C55E]'
                : 'bg-[#F3F4F6] text-[#6B7280] dark:bg-[#272727]'
            }`}>
            <span
              className={`h-2 w-2 rounded-full ${
                connected ? 'bg-[#057642]' : 'bg-[#9CA3AF]'
              }`}
            />
            {connected ? 'Real-Time Connected' : 'Connecting...'}
          </span>
        </div>
      }>
      {loading ? (
        <SkeletonGrid count={3} />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<Radio className="h-5 w-5" />}
          title="No courses available"
          subtitle="Create a course first in Courses to start a live classroom."
          action={
            <Link
              href="/courses"
              className="rounded-full bg-black px-5 py-2 text-xs font-bold text-white dark:bg-white dark:text-black">
              Go to Courses
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Course Selector + Go Live / End Live Bar */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-[#272727] dark:bg-[#181818]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-[240px] flex-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
                  Select Course Classroom
                </label>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="mt-1.5 w-full max-w-md rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm font-bold text-[#111827] outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121] dark:text-[#F1F1F1]">
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.liveSession?.isLive ? '🔴 [LIVE] ' : ''}
                      {c.title} ({c.targetClass})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 rounded-full bg-[#F3F4F6] px-4 py-2 text-xs font-bold dark:bg-[#272727]">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      isLive ? 'bg-[#DC2626]' : 'bg-[#9CA3AF]'
                    }`}
                  />
                  <span>{isLive ? 'LIVE NOW' : 'OFFLINE'}</span>
                </div>

                <div className="flex items-center gap-1.5 rounded-full bg-[#E8F1FA] px-4 py-2 text-xs font-bold text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]">
                  <Users className="h-3.5 w-3.5" />
                  <span>{viewerCount} Watching</span>
                </div>

                {raisedHandCount > 0 ? (
                  <div className="flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-4 py-2 text-xs font-bold text-[#B45309]">
                    <Hand className="h-3.5 w-3.5" />
                    <span>{raisedHandCount} Hand Raised</span>
                  </div>
                ) : null}

                {isLive ? (
                  <button
                    type="button"
                    disabled={togglingLive}
                    onClick={() => void handleEndLive()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#DC2626] px-5 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50">
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>End Live &amp; Save Recording</span>
                  </button>
                ) : null}
              </div>
            </div>

            {!isLive ? (
              <form
                onSubmit={(e) => void handleGoLive(e)}
                className="mt-4 grid gap-3 border-t border-[#E5E7EB] pt-4 sm:grid-cols-4 dark:border-[#272727]">
                <input
                  type="text"
                  value={liveTitle}
                  onChange={(e) => setLiveTitle(e.target.value)}
                  placeholder="Live session title..."
                  className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 text-xs outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
                <input
                  type="text"
                  value={liveChapter}
                  onChange={(e) => setLiveChapter(e.target.value)}
                  placeholder="Chapter / Topic"
                  className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 text-xs outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
                <input
                  type="url"
                  value={liveVideoUrl}
                  onChange={(e) => setLiveVideoUrl(e.target.value)}
                  placeholder="Stream / Video URL (optional)"
                  className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 text-xs outline-none focus:border-black dark:border-[#272727] dark:bg-[#212121]"
                />
                <button
                  type="submit"
                  disabled={togglingLive}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#DC2626] px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50">
                  <Radio className="h-3.5 w-3.5" />
                  <span>{togglingLive ? 'Starting...' : 'Go Live Now'}</span>
                </button>
              </form>
            ) : null}
          </div>

          {/* Main 2-Column YouTube Live Control Room */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* LEFT: Live Viewers & Real-Time Student Profiles (5 cols) */}
            <div className="flex flex-col rounded-2xl border border-[#E5E7EB] bg-white p-5 lg:col-span-5 dark:border-[#272727] dark:bg-[#181818]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                    Live Students ({viewerCount})
                  </h2>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#AAAAAA]">
                    Real-time watchers with full profiles &amp; instant moderation
                  </p>
                </div>
                <input
                  type="text"
                  value={watcherSearch}
                  onChange={(e) => setWatcherSearch(e.target.value)}
                  placeholder="Search student..."
                  className="w-36 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 text-xs outline-none dark:border-[#272727] dark:bg-[#212121]"
                />
              </div>

              <div className="mt-4 max-h-[460px] flex-1 space-y-2.5 overflow-y-auto pr-1">
                {filteredWatchers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Users className="h-8 w-8 text-[#9CA3AF]" />
                    <p className="mt-2 text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                      No students currently in this room
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      Students appear here immediately when they open the live class.
                    </p>
                  </div>
                ) : (
                  filteredWatchers.map((w) => {
                    const isMuted = mutedUserIds.includes(w.userId);
                    return (
                      <div
                        key={w.userId}
                        className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 dark:border-[#272727] dark:bg-[#212121]">
                        <div className="flex items-start gap-2.5">
                          {w.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={w.avatarUrl}
                              alt={w.name}
                              className="h-9 w-9 shrink-0 rounded-full object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F1FA] text-xs font-bold text-[#0A66C2] dark:bg-[#1D2A38] dark:text-[#3EA6FF]">
                              {w.name.charAt(0).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[#111827] dark:text-[#F1F1F1]">
                                {w.name}
                              </p>
                              {w.handRaised ? (
                                <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                                  ✋ Raised
                                </span>
                              ) : null}
                              {isMuted ? (
                                <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                                  Muted
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">
                              {[w.phone, w.educationLevel, w.state]
                                .filter(Boolean)
                                .join(' · ') || 'Registered Student'}
                            </p>
                          </div>

                          {!w.userId.startsWith('guest-') ? (
                            <Link
                              href={`/students/${w.userId}`}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#0A66C2] hover:bg-[#E8F1FA] dark:border-[#333] dark:bg-[#181818] dark:text-[#3EA6FF]">
                              <span>Profile</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          ) : null}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#E5E7EB] pt-2 dark:border-[#272727]">
                          {w.handRaised ? (
                            <button
                              type="button"
                              onClick={() => handleLowerHand(w.userId)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[10.5px] font-bold text-[#B45309] hover:opacity-90">
                              <Hand className="h-3 w-3" />
                              <span>Lower Hand</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => handleToggleMuteUser(w.userId, isMuted)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                              isMuted
                                ? 'bg-[#DCFCE7] text-[#057642]'
                                : 'bg-[#F3F4F6] text-[#374151] dark:bg-[#272727] dark:text-[#D1D5DB]'
                            }`}>
                            {isMuted ? (
                              <>
                                <Volume2 className="h-3 w-3" />
                                <span>Enable Chat</span>
                              </>
                            ) : (
                              <>
                                <MicOff className="h-3 w-3" />
                                <span>Disable Chat</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleBlockUser(w.userId, false)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2.5 py-1 text-[10.5px] font-bold text-[#DC2626] hover:opacity-90 dark:bg-[#3B1212]">
                            <Ban className="h-3 w-3" />
                            <span>Block User</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Blocked Users Unblock Strip */}
              {blockedUserIds.length > 0 ? (
                <div className="mt-4 border-t border-[#E5E7EB] pt-3 dark:border-[#272727]">
                  <p className="text-[11px] font-bold text-[#DC2626]">
                    Blocked Users ({blockedUserIds.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {blockedUserIds.map((uid) => (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => handleToggleBlockUser(uid, true)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DC2626]/30 bg-[#FEE2E2]/50 px-2.5 py-1 text-[10.5px] font-bold text-[#DC2626]">
                        <UserCheck className="h-3 w-3" />
                        <span>Unblock {uid.slice(-6)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* RIGHT: YouTube-Style Live Chat Moderation Panel (7 cols) */}
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white lg:col-span-7 dark:border-[#272727] dark:bg-[#181818]">
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272727]">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#0A66C2]" />
                  <h2 className="text-sm font-extrabold text-[#111827] dark:text-[#F1F1F1]">
                    Live Chat Moderation ({messages.length})
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={handleToggleGlobalChat}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    chatEnabled
                      ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-[#3B1212]'
                      : 'bg-[#DCFCE7] text-[#057642] dark:bg-[#0F2E1D] dark:text-[#22C55E]'
                  }`}>
                  {chatEnabled ? (
                    <>
                      <MessageSquareOff className="h-3.5 w-3.5" />
                      <span>Disable All Chat</span>
                    </>
                  ) : (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Enable All Chat</span>
                    </>
                  )}
                </button>
              </div>

              {/* Pinned Message Banner */}
              {pinnedMessage ? (
                <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#E8F1FA] px-5 py-2.5 dark:border-[#272727] dark:bg-[#1A2634]">
                  <div className="flex min-w-0 items-center gap-2">
                    <Pin className="h-3.5 w-3.5 shrink-0 text-[#0A66C2] dark:text-[#3EA6FF]" />
                    <p className="truncate text-xs text-[#0F2B46] dark:text-[#E2EEFF]">
                      <strong className="font-bold">{pinnedMessage.sender}:</strong>{' '}
                      {pinnedMessage.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnpin}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[10.5px] font-bold text-[#0A66C2] dark:bg-[#272727] dark:text-[#3EA6FF]">
                    <PinOff className="h-3 w-3" />
                    <span>Unpin</span>
                  </button>
                </div>
              ) : null}

              {/* Real-Time Chat Messages Stream */}
              <div className="h-[420px] space-y-2.5 overflow-y-auto px-5 py-4">
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <MessageSquare className="h-8 w-8 text-[#9CA3AF]" />
                    <p className="mt-2 text-xs font-bold text-[#374151] dark:text-[#D1D5DB]">
                      No live chat messages yet
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      Messages from students and your teacher announcements appear here in real time.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMuted = mutedUserIds.includes(msg.userId);
                    const isPinned = pinnedMessage?.id === msg.id;
                    return (
                      <div
                        key={msg.id}
                        className={`group flex items-start justify-between gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-[#F3F4F6] dark:hover:bg-[#212121] ${
                          msg.type === 'doubt'
                            ? 'bg-[#FFF8E1] dark:bg-[#2B2412]'
                            : ''
                        }`}>
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          {msg.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={msg.avatarUrl}
                              alt={msg.sender}
                              className="mt-0.5 h-6 w-6 shrink-0 rounded-full object-cover"
                            />
                          ) : (
                            <div
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                                msg.isTeacher ? 'bg-[#0A66C2]' : 'bg-[#4B5563]'
                              }`}>
                              {msg.sender.charAt(0).toUpperCase()}
                            </div>
                          )}

                          <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#111827] dark:text-[#F1F1F1]">
                            <span
                              className={`font-bold ${
                                msg.isTeacher
                                  ? 'text-[#0A66C2] dark:text-[#3EA6FF]'
                                  : 'text-[#6B7280] dark:text-[#AAAAAA]'
                              }`}>
                              {msg.sender}
                            </span>
                            {msg.isTeacher ? (
                              <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-[#0A66C2] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                                <ShieldCheck className="h-2.5 w-2.5" />
                                Teacher
                              </span>
                            ) : null}
                            {msg.type === 'doubt' ? (
                              <span className="ml-1 rounded bg-[#F59E0B] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#111827]">
                                DOUBT
                              </span>
                            ) : null}
                            <span className="ml-2">{msg.text}</span>
                            <span className="ml-2 text-[10px] text-[#9CA3AF]">
                              {msg.time}
                            </span>
                          </p>
                        </div>

                        {/* Inline Moderation Actions (Pin / Delete / Mute / Block) */}
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              isPinned ? handleUnpin() : handlePinMessage(msg)
                            }
                            title={isPinned ? 'Unpin message' : 'Pin message'}
                            className={`rounded-lg p-1.5 hover:bg-white dark:hover:bg-[#272727] ${
                              isPinned ? 'text-[#0A66C2]' : 'text-[#6B7280]'
                            }`}>
                            <Pin className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg.id)}
                            title="Delete message"
                            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-white hover:text-[#DC2626] dark:hover:bg-[#272727]">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>

                          {!msg.isTeacher ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleMuteUser(msg.userId, isMuted)
                                }
                                title={
                                  isMuted
                                    ? 'Enable chat for user'
                                    : 'Disable chat for user'
                                }
                                className={`rounded-lg p-1.5 hover:bg-white dark:hover:bg-[#272727] ${
                                  isMuted ? 'text-[#057642]' : 'text-[#6B7280]'
                                }`}>
                                <MicOff className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleBlockUser(msg.userId, false)
                                }
                                title="Block user from live class"
                                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-white hover:text-[#DC2626] dark:hover:bg-[#272727]">
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Teacher Message Composer */}
              <form
                onSubmit={handleSendTeacherMessage}
                className="flex items-center gap-2.5 border-t border-[#E5E7EB] px-4 py-3 dark:border-[#272727]">
                <input
                  type="text"
                  value={teacherDraft}
                  onChange={(e) => setTeacherDraft(e.target.value)}
                  placeholder="Send message as Teacher (visible to all students in real time)..."
                  maxLength={300}
                  className="flex-1 rounded-full bg-[#F3F4F6] px-4 py-2.5 text-xs text-[#111827] outline-none dark:bg-[#272727] dark:text-[#F1F1F1]"
                />
                <button
                  type="submit"
                  disabled={!teacherDraft.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-black px-5 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40 dark:bg-white dark:text-black">
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
