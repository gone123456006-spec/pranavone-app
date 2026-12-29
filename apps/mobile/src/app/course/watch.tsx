import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import {
  type ContentType,
  type VideoPlayer,
  type VideoPlayerStatus,
  type VideoSource,
  VideoView,
} from 'expo-video';
import {
  Award,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Hand,
  HelpCircle,
  Languages,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  PlayCircle,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  SkipBack,
  SkipForward,
  ThumbsUp,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { VoiceWaveform } from '@/components/voice-waveform';
import { YouTubeLiveChat } from '@/components/youtube-live-chat';
import { type CourseItem, type CourseVideo } from '@/data/courses';
import { getMobileSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth.store';
import {
  getCachedLessonMedia,
  getInitialLiveChat,
  type LiveChatMessage,
  prefetchLessonMedia,
  resolveProtectedLessonMedia,
  useCoursesStore,
} from '@/store/courses.store';
import {
  createIndependentVideoPlayer,
  destroyParkedMiniPlayer,
  peekParkedMiniPlayer,
  releaseVideoPlayer,
  useMiniPlayerStore,
} from '@/store/mini-player.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#000000';
const BLUE_LIGHT = '#F3F4F6';
const PLAYBACK_RATES = [1.0, 1.25, 1.5, 2.0, 0.75] as const;
const QUALITY_OPTIONS = ['Low', 'Medium', 'High'] as const;

const EMPTY_VIDEO: CourseVideo = {
  id: '',
  title: '',
  chapter: '',
  duration: '0:00',
  videoUrl: '',
};
const EMPTY_COURSE: CourseItem = {
  id: '',
  title: '',
  category: '',
  targetClass: '',
  language: '',
  examTag: '',
  deliveryMode: 'Recorded' as const,
  startedOn: '',
  statusText: '',
  price: '',
  instructor: '',
  duration: '',
  level: '',
  description: '',
  bannerBg: '#F3F4F6',
  bannerAccent: '#111827',
  videos: [] as CourseVideo[],
};

function buildPlayableSource(rawSource: unknown): VideoSource {
  if (!rawSource) return null;
  if (typeof rawSource === 'string') {
    const trimmed = rawSource.trim();
    if (!trimmed) return null;
    const isHls = trimmed.toLowerCase().includes('.m3u8');
    const isRemote = trimmed.startsWith('http://') || trimmed.startsWith('https://');
    if (isRemote) {
      return {
        uri: trimmed,
        contentType: (isHls ? 'hls' : 'progressive') as ContentType,
        // Direct HTTP byte-range streaming avoids SimpleCache/ResourceLoaderDelegate stalls.
        useCaching: false,
      };
    }
    return trimmed;
  }
  if (typeof rawSource === 'number') {
    return rawSource;
  }
  if (typeof rawSource === 'object') {
    const obj = rawSource as {
      uri?: string;
      useCaching?: boolean;
      contentType?: ContentType;
    };
    if (typeof obj.uri === 'string') {
      const isHls = obj.uri.toLowerCase().includes('.m3u8');
      return {
        ...obj,
        contentType:
          obj.contentType ?? ((isHls ? 'hls' : 'progressive') as ContentType),
        useCaching: false,
      };
    }
    return rawSource as VideoSource;
  }
  return null;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function WatchVideoScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    courseId?: string;
    videoId?: string;
    mode?: string;
  }>();

  const courses = useCoursesStore((s) => s.courses);
  const chatByCourse = useCoursesStore((s) => s.chatByCourse);
  const handRaisedByCourse = useCoursesStore((s) => s.handRaisedByCourse);
  const sendLiveChatMessage = useCoursesStore((s) => s.sendLiveChatMessage);
  const toggleRaiseHand = useCoursesStore((s) => s.toggleRaiseHand);
  const adjustLiveViewers = useCoursesStore((s) => s.adjustLiveViewers);
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const studentName = user?.name || profile?.name || 'Student';
  const avatarKey = user?.id
    ? `pranavone_profile_avatar_${user.id}`
    : 'pranavone_profile_avatar_guest';
  const [studentAvatarUri, setStudentAvatarUri] = useState<string | null>(
    profile?.avatarUrl ?? null,
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    SecureStore.getItemAsync(avatarKey)
      .then((savedUri) => {
        if (active && savedUri) {
          setStudentAvatarUri(savedUri);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [avatarKey]);

  const foundCourse = params.courseId
    ? courses.find((c) => c.id === params.courseId)
    : courses[0];
  const course = foundCourse ?? EMPTY_COURSE;
  const isLiveMode = params.mode === 'live' && Boolean(course.liveSession?.isLive);
  const liveVideo: CourseVideo | null = course.liveSession
    ? {
      id: course.liveSession.id,
      title: course.liveSession.title,
      chapter: course.liveSession.chapter,
      duration: 'LIVE',
      videoUrl: course.liveSession.videoUrl,
    }
    : null;
  const initialVideo =
    (isLiveMode && liveVideo) ||
    course.videos.find((v) => v.id === params.videoId) ||
    course.videos[0] ||
    EMPTY_VIDEO;

  const miniSessionAtMount = useRef(useMiniPlayerStore.getState().session).current;
  const [playerState, setPlayerState] = useState<{
    id: number;
    player: VideoPlayer;
    resumed: boolean;
    startedSync: boolean;
  }>(() => {
    const claimed = initialVideo.id ? peekParkedMiniPlayer(initialVideo.id) : null;
    if (claimed) {
      if ((miniSessionAtMount?.isPlaying ?? claimed.playing) && !claimed.playing) {
        try {
          claimed.play();
        } catch {
          // Ignore if player cannot resume immediately
        }
      }
      return { id: 1, player: claimed, resumed: true, startedSync: true };
    }
    const syncRaw = !initialVideo.hasProtectedMedia
      ? initialVideo.videoUrl
      : getCachedLessonMedia(course.id, initialVideo.id)?.videoUrl;
    const playable = buildPlayableSource(syncRaw);
    const created = createIndependentVideoPlayer(playable);
    if (playable) {
      created.play();
    }
    return {
      id: 1,
      player: created,
      resumed: false,
      startedSync: Boolean(playable),
    };
  });

  const player = playerState.player;
  const playerInstanceId = playerState.id;
  const playerRef = useRef<VideoPlayer>(player);
  playerRef.current = player;
  const playerInstanceCounterRef = useRef(1);
  const handedOffToMiniRef = useRef(false);
  const handleMinimizeRef = useRef<() => void>(() => {});
  const resumingFromMini = useRef(playerState.resumed).current;
  const startedSyncAtMountRef = useRef(playerState.startedSync);

  const initialTime = resumingFromMini
    ? player.currentTime || miniSessionAtMount?.currentTime || 0
    : 0;
  const initialDur = resumingFromMini
    ? player.duration > 0
      ? player.duration
      : miniSessionAtMount?.duration ?? 0
    : 0;
  const initialRateIdx = resumingFromMini
    ? Math.max(0, PLAYBACK_RATES.indexOf(player.playbackRate as (typeof PLAYBACK_RATES)[number]))
    : 0;

  const [activeVideo, setActiveVideo] = useState<CourseVideo>(initialVideo);
  const [activeTab, setActiveTab] = useState<'overview' | 'contents' | 'chat'>(
    isLiveMode ? 'chat' : 'overview',
  );
  const [chatDraft, setChatDraft] = useState('');
  const [isDoubtMode, setIsDoubtMode] = useState(false);
  const handRaised = Boolean(handRaisedByCourse[course.id]);

  // Real-time Socket.IO live room state
  const [rtViewerCount, setRtViewerCount] = useState<number>(
    course.liveSession?.viewerCount ?? 1,
  );
  const [rtMessages, setRtMessages] = useState<LiveChatMessage[] | null>(null);
  const [rtPinned, setRtPinned] = useState<{ sender: string; text: string } | null>(null);
  const [rtChatEnabled, setRtChatEnabled] = useState(true);
  const [rtIsMuted, setRtIsMuted] = useState(false);
  const socketConnectedRef = useRef(false);

  useEffect(() => {
    if (!isLiveMode || !course.id) return;
    const socket = getMobileSocket();
    const myUserId = user?.id ?? '';

    const joinRoom = () => {
      socketConnectedRef.current = true;
      socket.emit('live:join', {
        courseId: course.id,
        profile: {
          name: studentName,
          phone: user?.phone,
          avatarUrl: studentAvatarUri ?? undefined,
          educationLevel: profile?.educationLevel,
          state: profile?.state,
        },
      });
    };

    const handleState = (state: {
      courseId: string;
      viewerCount: number;
      messages: Array<LiveChatMessage & { userId?: string }>;
      pinnedMessage: { sender: string; text: string } | null;
      chatEnabled: boolean;
      mutedUserIds: string[];
    }) => {
      if (state.courseId !== course.id) return;
      setRtViewerCount(Math.max(1, state.viewerCount ?? 1));
      setRtMessages(
        (state.messages ?? []).map((m) => ({
          ...m,
          isSelf: Boolean(myUserId && m.userId === myUserId),
        })),
      );
      setRtPinned(state.pinnedMessage ?? null);
      setRtChatEnabled(state.chatEnabled ?? true);
      setRtIsMuted(Boolean(myUserId && state.mutedUserIds?.includes(myUserId)));
    };

    const handleViewers = (payload: { courseId: string; viewerCount: number }) => {
      if (payload.courseId !== course.id) return;
      setRtViewerCount(Math.max(1, payload.viewerCount ?? 1));
    };

    const handleMessage = (payload: {
      courseId: string;
      message: LiveChatMessage & { userId?: string };
    }) => {
      if (payload.courseId !== course.id) return;
      const incoming: LiveChatMessage = {
        ...payload.message,
        isSelf: Boolean(myUserId && payload.message.userId === myUserId),
      };
      setRtMessages((prev) => [...(prev ?? []), incoming]);
    };

    const handleDeleted = (payload: { courseId: string; messageId: string }) => {
      if (payload.courseId !== course.id) return;
      setRtMessages((prev) => (prev ?? []).filter((m) => m.id !== payload.messageId));
    };

    const handlePinned = (payload: {
      courseId: string;
      pinnedMessage: { sender: string; text: string } | null;
    }) => {
      if (payload.courseId !== course.id) return;
      setRtPinned(payload.pinnedMessage ?? null);
    };

    const handleModeration = (payload: {
      courseId: string;
      chatEnabled: boolean;
      mutedUserIds: string[];
    }) => {
      if (payload.courseId !== course.id) return;
      setRtChatEnabled(payload.chatEnabled ?? true);
      setRtIsMuted(Boolean(myUserId && payload.mutedUserIds?.includes(myUserId)));
    };

    const handleBlocked = (payload: { courseId: string; reason?: string }) => {
      if (payload.courseId !== course.id) return;
      player.pause();
      Alert.alert(
        'Removed from Live Class',
        payload.reason || 'You have been blocked from this live class.',
        [{ text: 'OK', onPress: () => router.back() }],
      );
    };

    const handleEnded = (payload: { courseId: string }) => {
      if (payload.courseId !== course.id) return;
      void useCoursesStore.getState().syncCoursesFromBackend();
      Alert.alert(
        'Live Class Ended',
        'This live session has ended and has been saved as a recorded video.',
        [{ text: 'OK', onPress: () => router.back() }],
      );
    };

    socket.on('connect', joinRoom);
    socket.on('live:state', handleState);
    socket.on('live:viewers', handleViewers);
    socket.on('live:message', handleMessage);
    socket.on('live:message-deleted', handleDeleted);
    socket.on('live:pinned', handlePinned);
    socket.on('live:moderation', handleModeration);
    socket.on('live:blocked', handleBlocked);
    socket.on('live:ended', handleEnded);

    if (socket.connected) {
      joinRoom();
    }

    return () => {
      socket.emit('live:leave', { courseId: course.id });
      socket.off('connect', joinRoom);
      socket.off('live:state', handleState);
      socket.off('live:viewers', handleViewers);
      socket.off('live:message', handleMessage);
      socket.off('live:message-deleted', handleDeleted);
      socket.off('live:pinned', handlePinned);
      socket.off('live:moderation', handleModeration);
      socket.off('live:blocked', handleBlocked);
      socket.off('live:ended', handleEnded);
    };
  }, [
    course.id,
    isLiveMode,
    player,
    profile?.educationLevel,
    profile?.state,
    router,
    studentAvatarUri,
    studentName,
    user?.id,
    user?.phone,
  ]);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsInteractionTick, setControlsInteractionTick] = useState(0);
  const [seekRipple, setSeekRipple] = useState<{
    side: 'left' | 'right';
    seconds: number;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(
    resumingFromMini ? player.loop : false,
  );
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionLang, setCaptionLang] = useState<'en' | 'hi'>('en');
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);
  const [audioOnly, setAudioOnly] = useState(false);
  const [qualityIndex, setQualityIndex] = useState(1);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);
  const [rateIndex, setRateIndex] = useState(initialRateIdx);
  const [displaySeconds, setDisplaySeconds] = useState(Math.floor(initialTime));
  const [duration, setDuration] = useState(initialDur);
  const [barWidth, setBarWidth] = useState(Math.max(1, width - 28));
  const [optimisticPlaying, setOptimisticPlaying] = useState(
    resumingFromMini ? player.playing || Boolean(miniSessionAtMount?.isPlaying) : true,
  );
  const [isPlaying, setIsPlaying] = useState(player.playing);
  const [playerStatus, setPlayerStatus] = useState<VideoPlayerStatus>(player.status);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isLoadingSource, setIsLoadingSource] = useState(
    !playerState.resumed && !playerState.startedSync,
  );
  const [hasFirstFrame, setHasFirstFrame] = useState(playerState.resumed);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isLoadingSourceRef = useRef(
    !playerState.resumed && !playerState.startedSync,
  );
  const loadRequestIdRef = useRef(0);
  const activeVideoRef = useRef(initialVideo);
  const loadedRouteKeyRef = useRef<string | null>(
    playerState.resumed || playerState.startedSync
      ? `${course.id}:${initialVideo.id}:${isLiveMode ? 'live' : 'vod'}`
      : null,
  );
  const loopEnabledRef = useRef(loopEnabled);
  const courseVideosRef = useRef(course.videos);
  const isLiveModeRef = useRef(isLiveMode);
  const loadVideoRef = useRef<
    ((video: CourseVideo, autoPlay?: boolean) => Promise<void>) | null
  >(null);
  const hadCourseRef = useRef(Boolean(foundCourse));
  const hadActiveVideoRef = useRef(
    !isLiveMode &&
      Boolean(
        initialVideo.id && foundCourse?.videos.some((v) => v.id === initialVideo.id),
      ),
  );
  const handledRemovalRef = useRef(false);
  const [fsContainer, setFsContainer] = useState({ width, height });

  // Immediately stop playback and navigate away if active course or video is deleted
  useEffect(() => {
    if (foundCourse) {
      hadCourseRef.current = true;
      if (
        !isLiveMode &&
        activeVideo.id &&
        foundCourse.videos.some((v) => v.id === activeVideo.id)
      ) {
        hadActiveVideoRef.current = true;
      }
    }

    const courseDeleted = Boolean(
      params.courseId && hadCourseRef.current && !foundCourse,
    );
    const videoDeleted = Boolean(
      !isLiveMode &&
        foundCourse &&
        hadActiveVideoRef.current &&
        activeVideo.id &&
        !foundCourse.videos.some((v) => v.id === activeVideo.id),
    );

    if ((!courseDeleted && !videoDeleted) || handledRemovalRef.current) return;
    handledRemovalRef.current = true;
    loadRequestIdRef.current += 1;
    handedOffToMiniRef.current = false;
    releaseVideoPlayer(playerRef.current);
    destroyParkedMiniPlayer();
    useMiniPlayerStore.getState().closeMiniPlayer();

    Alert.alert(
      courseDeleted ? 'Course Removed' : 'Video Removed',
      courseDeleted
        ? 'This course is no longer available.'
        : 'This video lesson is no longer available.',
    );

    if (courseDeleted || !foundCourse) {
      router.replace('/courses');
    } else {
      router.replace({ pathname: '/course/[id]', params: { id: foundCourse.id } });
    }
  }, [foundCourse, courses, activeVideo.id, isLiveMode, params.courseId, router]);

  loopEnabledRef.current = loopEnabled;
  courseVideosRef.current = course.videos;
  isLiveModeRef.current = isLiveMode;

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isSeeking, setIsSeeking] = useState(false);
  const progressBarRef = useRef<ComponentRef<typeof View> | null>(null);
  const barWidthRef = useRef(Math.max(1, width - 28));
  const barBoundsRef = useRef({
    x: 0,
    y: 0,
    width: Math.max(1, width - 28),
    height: 32,
  });
  const wasPlayingBeforeScrubRef = useRef(false);
  const lastTapAtRef = useRef(0);
  const lastTapSideRef = useRef<'left' | 'right' | 'center' | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekRippleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekSpinnerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubStartLocXRef = useRef(0);
  const scrubStartPageXRef = useRef(0);
  const scrubStartPageYRef = useRef(0);
  const scrubRotatedRef = useRef(false);
  const isScrubbingRef = useRef(false);
  const isSeekingRef = useRef(false);
  const shouldResumeAfterSeekRef = useRef(false);
  const lastScrubTimeRef = useRef<number | null>(null);
  const seekLockUntilRef = useRef(0);
  const pendingSeekTargetRef = useRef<number | null>(null);

  const clearSeekState = () => {
    if (seekSpinnerTimerRef.current) {
      clearTimeout(seekSpinnerTimerRef.current);
      seekSpinnerTimerRef.current = null;
    }
    isSeekingRef.current = false;
    setIsSeeking(false);
    pendingSeekTargetRef.current = null;
    seekLockUntilRef.current = 0;
    shouldResumeAfterSeekRef.current = false;
  };
  const lastFrameRef = useRef<number>(Date.now());
  const displayTimeRef = useRef<number>(initialTime);
  const durationRef = useRef<number>(initialDur);
  const progressAnim = useRef(
    new Animated.Value(
      initialDur > 0 ? Math.max(0, Math.min(1, initialTime / initialDur)) : 0,
    ),
  ).current;
  const bufferedAnim = useRef(new Animated.Value(0)).current;
  const sheetAnim = useRef(new Animated.Value(0)).current;

  const openMoreMenu = () => {
    sheetAnim.setValue(0);
    setMoreMenuVisible(true);
    Animated.timing(sheetAnim, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
  };

  const closeMoreMenu = (afterClose?: () => void) => {
    Animated.timing(sheetAnim, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setMoreMenuVisible(false);
      afterClose?.();
    });
  };

  const updateTimeline = (nextTime: number, dur = durationRef.current) => {
    displayTimeRef.current = nextTime;
    const sec = Math.floor(nextTime);
    setDisplaySeconds((prev) => (prev === sec ? prev : sec));
    if (dur > 0) {
      progressAnim.setValue(Math.max(0, Math.min(1, nextTime / dur)));
    } else {
      progressAnim.setValue(0);
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        handleMinimizeRef.current();
      }
      return true;
    });
    return () => sub.remove();
  }, [isFullscreen]);

  useEffect(() => {
    if (!initialVideo.id) return;
    const routeKey = `${course.id}:${initialVideo.id}:${isLiveMode ? 'live' : 'vod'}`;

    if (startedSyncAtMountRef.current) {
      startedSyncAtMountRef.current = false;
      loadedRouteKeyRef.current = routeKey;
      isLoadingSourceRef.current = false;
      setIsLoadingSource(false);
      setLoadError(null);
      if (resumingFromMini && miniSessionAtMount?.isPlaying && !playerRef.current.playing) {
        playerRef.current.play();
      }
      return;
    }

    if (loadedRouteKeyRef.current === routeKey) return;
    loadedRouteKeyRef.current = routeKey;
    void loadVideoRef.current?.(initialVideo, true);
    // Intentionally keyed only by primitive route identifiers so background
    // catalog syncs never reload the currently playing video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.id, params.videoId, isLiveMode, initialVideo.id]);

  useEffect(() => {
    return () => {
      loadRequestIdRef.current += 1;
      if (!handedOffToMiniRef.current) {
        releaseVideoPlayer(playerRef.current);
      }
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (seekRippleTimerRef.current) {
        clearTimeout(seekRippleTimerRef.current);
        seekRippleTimerRef.current = null;
      }
      if (seekSpinnerTimerRef.current) {
        clearTimeout(seekSpinnerTimerRef.current);
        seekSpinnerTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (
      !controlsVisible ||
      !optimisticPlaying ||
      isScrubbing ||
      isSeeking ||
      moreMenuVisible
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, [
    controlsInteractionTick,
    controlsVisible,
    isScrubbing,
    isSeeking,
    moreMenuVisible,
    optimisticPlaying,
  ]);

  const effectiveLoadError =
    loadError ||
    (playerStatus === 'error' && !isLoadingSource
      ? playerError || 'Video failed to load. Tap to retry.'
      : null);
  const isBuffering =
    !effectiveLoadError && (isLoadingSource || isSeeking || playerStatus === 'loading');

  useEffect(() => {
    setIsPlaying(player.playing);
    setPlayerStatus(player.status);
    setPlayerError(null);

    const syncDuration = () => {
      if (isLoadingSourceRef.current) return;
      if (player.duration > 0) {
        durationRef.current = player.duration;
        setDuration(player.duration);
      }
      if (!isScrubbingRef.current && Date.now() > seekLockUntilRef.current) {
        pendingSeekTargetRef.current = null;
        updateTimeline(player.currentTime || 0, player.duration);
      }
    };

    const playingSub = player.addListener('playingChange', (payload) => {
      setIsPlaying(payload.isPlaying);
      if (
        payload.isPlaying ||
        !(isSeekingRef.current && shouldResumeAfterSeekRef.current)
      ) {
        setOptimisticPlaying(payload.isPlaying);
      }
      if (payload.isPlaying) {
        setHasFirstFrame(true);
      }
    });

    const statusSub = player.addListener('statusChange', (payload) => {
      setPlayerStatus(payload.status);
      if (payload.status === 'error') {
        clearSeekState();
        setPlayerError(payload.error?.message || 'Video failed to play. Tap to retry.');
      } else if (payload.status === 'readyToPlay') {
        setPlayerError(null);
        setHasFirstFrame(true);
        const target = pendingSeekTargetRef.current;
        if (isSeekingRef.current && target !== null) {
          if (shouldResumeAfterSeekRef.current && !player.playing) {
            try {
              player.play();
            } catch {
              // Ignore if player cannot play yet
            }
          }
          if (Math.abs((player.currentTime || 0) - target) < 2.5) {
            clearSeekState();
            lastFrameRef.current = Date.now();
            updateTimeline(player.currentTime || target, player.duration);
          }
        }
        const list = courseVideosRef.current;
        const idx = list.findIndex((v) => v.id === activeVideoRef.current.id);
        const nextVid = idx >= 0 ? list[idx + 1] : undefined;
        if (nextVid?.id && (!nextVid.videoUrl || nextVid.hasProtectedMedia)) {
          prefetchLessonMedia(course.id, nextVid.id);
        }
      }
      syncDuration();
    });

    const timeSub = player.addListener('timeUpdate', (payload) => {
      if (isLoadingSourceRef.current) return;
      if (player.duration > 0) {
        durationRef.current = player.duration;
        setDuration(player.duration);
        if (typeof payload.bufferedPosition === 'number' && payload.bufferedPosition >= 0) {
          bufferedAnim.setValue(
            Math.max(0, Math.min(1, payload.bufferedPosition / player.duration)),
          );
        }
      }
      if (typeof payload.currentTime === 'number' && payload.currentTime > 0.05) {
        setHasFirstFrame(true);
      }
      if (isScrubbingRef.current) return;

      const target = pendingSeekTargetRef.current;
      if (target !== null) {
        if (
          Math.abs(payload.currentTime - target) < 2.0 ||
          Date.now() > seekLockUntilRef.current
        ) {
          const shouldResume = shouldResumeAfterSeekRef.current;
          clearSeekState();
          lastFrameRef.current = Date.now();
          updateTimeline(payload.currentTime, player.duration);
          if (shouldResume && !player.playing) {
            try {
              player.play();
            } catch {
              // Ignore if player cannot resume immediately
            }
          }
        }
        return;
      }

      const diff = Math.abs(payload.currentTime - displayTimeRef.current);
      if (diff > 0.35) {
        lastFrameRef.current = Date.now();
        updateTimeline(payload.currentTime, player.duration);
      }
    });
    const loadSub = player.addListener('sourceLoad', syncDuration);
    const endSub = player.addListener('playToEnd', () => {
      if (isLiveModeRef.current || loopEnabledRef.current) return;
      const list = courseVideosRef.current;
      const idx = list.findIndex((v) => v.id === activeVideoRef.current.id);
      if (idx >= 0 && idx + 1 < list.length) {
        const nextVid = list[idx + 1];
        if (nextVid) {
          void loadVideoRef.current?.(nextVid, true);
        }
      } else {
        setOptimisticPlaying(false);
      }
    });

    return () => {
      playingSub.remove();
      statusSub.remove();
      timeSub.remove();
      loadSub.remove();
      endSub.remove();
    };
  }, [course.id, player]);

  // Smooth 60fps native-animated timeline interpolation while playing
  useEffect(() => {
    if (
      !isPlaying ||
      playerStatus !== 'readyToPlay' ||
      isLoadingSource ||
      isScrubbing ||
      isSeeking
    ) {
      return;
    }
    let rafId = 0;
    lastFrameRef.current = Date.now();

    const tick = () => {
      const now = Date.now();
      const dt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;

      if (!isScrubbingRef.current && pendingSeekTargetRef.current === null) {
        const rate = PLAYBACK_RATES[rateIndex]!;
        const dur = durationRef.current;
        const maxT = dur > 0 ? dur : 999999;
        const next = Math.min(maxT, displayTimeRef.current + dt * rate);
        updateTimeline(next, dur);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLoadingSource, isPlaying, isScrubbing, isSeeking, playerStatus, rateIndex]);

  const playerHeight = Math.round((width * 9) / 16);
  const currentIndex = course.videos.findIndex((v) => v.id === activeVideo.id);
  const remainingVideos = [
    ...course.videos.slice(currentIndex + 1),
    ...course.videos.slice(0, Math.max(0, currentIndex)),
  ];

  const activeCaption = (() => {
    const t = displaySeconds;
    if (captionLang === 'hi') {
      if (t < 6) return `Swagat hai ${activeVideo.title} mein`;
      if (t < 14) return `${activeVideo.chapter} — Mukhya concepts aur formulas samjhein`;
      if (t < 24) return 'Har step ko dhyan se dekhein aur apne notes banayein';
      return 'Practice ke liye neeche diye gaye Class 01 PDF ko download karein';
    }
    if (t < 6) return `Welcome to ${activeVideo.title}`;
    if (t < 14) return `${activeVideo.chapter} — Core concepts and key formulas`;
    if (t < 24) return 'Follow each step carefully and take quick revision notes';
    return 'Download the Class 01 PDF below for daily practice problems';
  })();

  const loadVideoIntoPlayer = async (video: CourseVideo, autoPlay = true) => {
    const reqId = ++loadRequestIdRef.current;
    loadedRouteKeyRef.current = `${course.id}:${video.id}:${isLiveMode ? 'live' : 'vod'}`;
    handedOffToMiniRef.current = false;

    // Completely destroy the previous independent player so audio/decoders never bleed.
    releaseVideoPlayer(playerRef.current);
    destroyParkedMiniPlayer();

    const syncRaw = !video.hasProtectedMedia
      ? video.videoUrl
      : getCachedLessonMedia(course.id, video.id)?.videoUrl;
    const syncPlayable = buildPlayableSource(syncRaw);

    const freshPlayer = createIndependentVideoPlayer(syncPlayable);
    freshPlayer.playbackRate = PLAYBACK_RATES[rateIndex] ?? 1.0;
    freshPlayer.loop = loopEnabled;
    freshPlayer.preservesPitch = true;

    const nextId = ++playerInstanceCounterRef.current;
    playerRef.current = freshPlayer;
    setPlayerState({
      id: nextId,
      player: freshPlayer,
      resumed: false,
      startedSync: Boolean(syncPlayable),
    });

    activeVideoRef.current = video;
    setActiveVideo(video);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
    lastScrubTimeRef.current = null;
    durationRef.current = 0;
    setDuration(0);
    clearSeekState();
    bufferedAnim.setValue(0);
    updateTimeline(0, 0);
    setHasFirstFrame(false);
    setLoadError(null);
    setPlayerError(null);
    setOptimisticPlaying(autoPlay);

    if (syncPlayable) {
      isLoadingSourceRef.current = false;
      setIsLoadingSource(false);
      if (autoPlay) {
        freshPlayer.play();
      }
      return;
    }

    isLoadingSourceRef.current = true;
    setIsLoadingSource(true);

    try {
      const signed = await resolveProtectedLessonMedia(course.id, video.id);
      if (loadRequestIdRef.current !== reqId) return;

      const playable = buildPlayableSource(signed?.videoUrl);
      if (!playable) {
        isLoadingSourceRef.current = false;
        setIsLoadingSource(false);
        setHasFirstFrame(false);
        setOptimisticPlaying(false);
        setLoadError('Unable to load this video. Check your connection and retry.');
        return;
      }

      await freshPlayer.replaceAsync(playable);
      if (loadRequestIdRef.current !== reqId) return;

      isLoadingSourceRef.current = false;
      setIsLoadingSource(false);
      if (autoPlay) {
        freshPlayer.play();
      } else {
        freshPlayer.pause();
      }
    } catch {
      if (loadRequestIdRef.current !== reqId) return;
      isLoadingSourceRef.current = false;
      setIsLoadingSource(false);
      setHasFirstFrame(false);
      setOptimisticPlaying(false);
      setLoadError('Video failed to load. Tap to retry.');
    }
  };

  loadVideoRef.current = loadVideoIntoPlayer;

  const bumpControlsInteraction = () => {
    setControlsInteractionTick((t) => t + 1);
  };

  const handleSelectVideo = (video: CourseVideo) => {
    void loadVideoIntoPlayer(video, true);
  };

  const handleTogglePlay = () => {
    bumpControlsInteraction();
    if (optimisticPlaying) {
      setOptimisticPlaying(false);
      player.pause();
    } else {
      setOptimisticPlaying(true);
      player.play();
    }
  };

  const commitSeek = (target: number, resumePlay = true) => {
    const dur = durationRef.current;
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, target)) : Math.max(0, target);
    if (seekSpinnerTimerRef.current) {
      clearTimeout(seekSpinnerTimerRef.current);
      seekSpinnerTimerRef.current = null;
    }
    pendingSeekTargetRef.current = clamped;
    seekLockUntilRef.current = Date.now() + 8000;
    shouldResumeAfterSeekRef.current = resumePlay;
    isSeekingRef.current = true;
    setIsSeeking(true);
    lastFrameRef.current = Date.now();
    updateTimeline(clamped, dur);

    try {
      player.scrubbingModeOptions = { scrubbingModeEnabled: false };
      player.seekTolerance = { toleranceBefore: 1, toleranceAfter: 1 };
      player.pause();
      player.currentTime = clamped;
      if (resumePlay) {
        setOptimisticPlaying(true);
        player.play();
      }
    } catch {
      // Ignore if player source is still loading
    }

    seekSpinnerTimerRef.current = setTimeout(() => {
      const shouldResume = shouldResumeAfterSeekRef.current;
      clearSeekState();
      if (shouldResume) {
        try {
          if (!playerRef.current.playing) {
            playerRef.current.play();
          }
        } catch {
          // Ignore if player cannot resume
        }
      }
    }, 6000);
  };

  const handleSeekBy = (delta: number) => {
    const dur = durationRef.current;
    const base = pendingSeekTargetRef.current ?? displayTimeRef.current;
    const maxTime = dur > 0 ? dur : Math.max(0, base + Math.max(0, delta));
    const next = Math.max(0, Math.min(maxTime, base + delta));
    commitSeek(next, true);
    bumpControlsInteraction();
  };

  const handlePlayerSurfacePress = (
    pageX: number,
    pageY: number,
    fullscreenMode: boolean,
  ) => {
    const now = Date.now();
    const rotated = fullscreenMode && isPortrait;
    const total = rotated ? height : width;
    const coord = rotated ? pageY : pageX;
    const ratio = total > 0 ? coord / total : 0.5;
    const side: 'left' | 'right' | 'center' =
      ratio < 0.35 ? 'left' : ratio > 0.65 ? 'right' : 'center';

    if (
      side !== 'center' &&
      lastTapSideRef.current === side &&
      now - lastTapAtRef.current <= 280
    ) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapAtRef.current = now;
      lastTapSideRef.current = side;
      handleSeekBy(side === 'left' ? -10 : 10);
      setSeekRipple((prev) => ({
        side,
        seconds: prev && prev.side === side ? prev.seconds + 10 : 10,
      }));
      if (seekRippleTimerRef.current) {
        clearTimeout(seekRippleTimerRef.current);
      }
      seekRippleTimerRef.current = setTimeout(() => {
        setSeekRipple(null);
      }, 700);
      return;
    }

    lastTapAtRef.current = now;
    lastTapSideRef.current = side;

    if (side === 'center') {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      setControlsVisible((prev) => !prev);
      bumpControlsInteraction();
      return;
    }

    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      setControlsVisible((prev) => !prev);
      bumpControlsInteraction();
    }, 220);
  };

  const handlePrevNext = (offset: number) => {
    bumpControlsInteraction();
    const nextIdx =
      (currentIndex + offset + course.videos.length) % course.videos.length;
    const nextVid = course.videos[nextIdx];
    if (nextVid) handleSelectVideo(nextVid);
  };

  const handleCycleSpeed = () => {
    bumpControlsInteraction();
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    const nextRate = PLAYBACK_RATES[nextIdx]!;
    setRateIndex(nextIdx);
    player.preservesPitch = true;
    player.playbackRate = nextRate;
  };

  const handleToggleLoop = () => {
    bumpControlsInteraction();
    const next = !loopEnabled;
    setLoopEnabled(next);
    player.loop = next;
  };

  const getScrubTimeFromCoords = (
    pageX: number,
    pageY: number,
    locationX: number,
  ) => {
    const dur = durationRef.current;
    if (dur <= 0) return 0;
    const bounds = barBoundsRef.current;
    let ratio: number;
    if (scrubRotatedRef.current) {
      if (bounds.height > 1 && Number.isFinite(pageY)) {
        ratio = (pageY - bounds.y) / bounds.height;
      } else {
        const axisDelta = pageY - scrubStartPageYRef.current;
        ratio =
          barWidthRef.current > 0
            ? (scrubStartLocXRef.current + axisDelta) / barWidthRef.current
            : 0;
      }
    } else if (bounds.width > 1 && Number.isFinite(pageX)) {
      ratio = (pageX - bounds.x) / bounds.width;
    } else {
      ratio = barWidthRef.current > 0 ? locationX / barWidthRef.current : 0;
    }
    return Math.max(0, Math.min(1, ratio)) * dur;
  };

  const measureProgressBar = () => {
    progressBarRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        barBoundsRef.current = { x, y, width: w, height: h };
        barWidthRef.current = scrubRotatedRef.current ? h : w;
      }
    });
  };

  const handleScrubStart = (
    pageX: number,
    pageY: number,
    locationX: number,
    rotated: boolean,
  ) => {
    scrubRotatedRef.current = rotated;
    scrubStartLocXRef.current = Math.max(0, Math.min(barWidthRef.current, locationX));
    scrubStartPageXRef.current = pageX;
    scrubStartPageYRef.current = pageY;
    wasPlayingBeforeScrubRef.current = optimisticPlaying;
    measureProgressBar();
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    try {
      player.pause();
    } catch {
      // Ignore while player prepares
    }
    const t = getScrubTimeFromCoords(pageX, pageY, locationX);
    lastScrubTimeRef.current = t;
    pendingSeekTargetRef.current = t;
    seekLockUntilRef.current = Date.now() + 8000;
    lastFrameRef.current = Date.now();
    updateTimeline(t);
  };

  const handleScrubMove = (pageX: number, pageY: number, locationX: number) => {
    if (!isScrubbingRef.current) return;
    const t = getScrubTimeFromCoords(pageX, pageY, locationX);
    lastScrubTimeRef.current = t;
    pendingSeekTargetRef.current = t;
    seekLockUntilRef.current = Date.now() + 8000;
    lastFrameRef.current = Date.now();
    updateTimeline(t);
  };

  const handleScrubEnd = (
    pageX: number,
    pageY: number,
    locationX: number,
    isTerminate = false,
  ) => {
    const t =
      !isTerminate && Number.isFinite(pageX)
        ? getScrubTimeFromCoords(pageX, pageY, locationX)
        : (lastScrubTimeRef.current ?? displayTimeRef.current);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
    lastScrubTimeRef.current = null;
    commitSeek(t, true);
    bumpControlsInteraction();
  };

  const openMiniPlayer = useMiniPlayerStore((s) => s.openMiniPlayer);
  const clearMiniPlayerSession = useMiniPlayerStore((s) => s.clearMiniPlayerSession);

  useEffect(() => {
    clearMiniPlayerSession(playerRef.current);
  }, [clearMiniPlayerSession]);

  const handleMinimizeToMiniPlayer = () => {
    if (handedOffToMiniRef.current) return;
    if (isFullscreen) {
      setIsFullscreen(false);
    }
    const capturedTime = playerRef.current.currentTime || displayTimeRef.current;
    const capturedDuration =
      playerRef.current.duration > 0
        ? playerRef.current.duration
        : durationRef.current;
    const capturedPlaying = optimisticPlaying || playerRef.current.playing;
    const capturedThumb = activeVideo.thumbnailUrl || course.thumbnailUrl;

    handedOffToMiniRef.current = true;
    openMiniPlayer(
      {
        courseId: course.id,
        videoId: activeVideo.id,
        title: activeVideo.title,
        courseTitle: course.title,
        thumbnailUrl: capturedThumb,
        videoUrl: activeVideo.videoUrl,
        currentTime: capturedTime,
        duration: capturedDuration,
        isPlaying: capturedPlaying,
        isLive: isLiveMode,
      },
      playerRef.current,
    );
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({
        pathname: '/course/[id]',
        params: { id: course.id },
      });
    }
  };
  handleMinimizeRef.current = handleMinimizeToMiniPlayer;

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Watch "${activeVideo.title}" from ${course.title} on Pranavone!`,
      });
    } catch {
      // Ignore share cancellation
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web') {
      setPdfDownloaded(false);
      return;
    }
    try {
      const destFile = new File(Paths.document, `${activeVideo.id}-notes.pdf`);
      setPdfDownloaded(destFile.exists);
    } catch {
      setPdfDownloaded(false);
    }
  }, [activeVideo.id]);

  const openSavedPdf = async (destFile: File) => {
    if (await destFile.canPreview({ mimeType: 'application/pdf' })) {
      await destFile.preview({
        mimeType: 'application/pdf',
        title: `${activeVideo.title} - Notes`,
      });
    } else {
      Alert.alert('PDF Ready', `Saved to ${destFile.name}`);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    if (Platform.OS === 'web') {
      Alert.alert('PDF Ready', 'Class 01 PDF is ready for download.');
      return;
    }

    const fileName = `${activeVideo.id}-notes.pdf`;
    const destFile = new File(Paths.document, fileName);

    if (pdfDownloaded && destFile.exists) {
      try {
        await openSavedPdf(destFile);
      } catch {
        Alert.alert('Preview Failed', 'Could not open the downloaded PDF.');
      }
      return;
    }

    setDownloadingPdf(true);
    try {
      let sourceUri = activeVideo.pdfUrl ?? '';
      if (!sourceUri && activeVideo.hasProtectedMedia) {
        const signed = await resolveProtectedLessonMedia(course.id, activeVideo.id);
        if (signed?.pdfUrl) sourceUri = signed.pdfUrl;
      }
      if (!sourceUri) {
        if (activeVideo.pdfAsset) {
          const asset = Asset.fromModule(activeVideo.pdfAsset);
          await asset.downloadAsync();
          sourceUri = asset.localUri ?? asset.uri;
        } else {
          Alert.alert('No PDF Available', 'No lecture notes PDF has been attached to this lesson yet.');
          return;
        }
      }

      if (sourceUri.startsWith('http')) {
        await File.downloadFileAsync(sourceUri, destFile, { idempotent: true });
      } else {
        const localSource = new File(sourceUri);
        if (destFile.exists) {
          destFile.delete();
        }
        localSource.copy(destFile);
      }

      setPdfDownloaded(true);
      await openSavedPdf(destFile);
    } catch {
      Alert.alert('Download Failed', 'Could not download lecture PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const progressWidthInterpolated = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const bufferedWidthInterpolated = bufferedAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const thumbLeftInterpolated = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const isPortrait = fsContainer.height >= fsContainer.width;
  const fsWidth = isPortrait ? fsContainer.height : fsContainer.width;
  const fsHeight = isPortrait ? fsContainer.width : fsContainer.height;
  const fsPadX = Math.max(insets.top, insets.bottom, 28);
  const fsPadY = Math.max(insets.left, insets.right, 16);

  const renderPlayerSurface = (fullscreenMode: boolean) => (
    <Pressable
      style={
        fullscreenMode
          ? [
            styles.fullscreenVideoFrame,
            {
              width: fsWidth,
              height: fsHeight,
              transform: isPortrait ? [{ rotate: '90deg' }] : [],
            },
          ]
          : [styles.playerWrap, { height: playerHeight }]
      }
      onPress={(e) =>
        handlePlayerSurfacePress(
          e.nativeEvent.pageX,
          e.nativeEvent.pageY,
          fullscreenMode,
        )
      }>
      <VideoView
        key={playerInstanceId}
        style={styles.video}
        player={player}
        nativeControls={false}
        allowsPictureInPicture
        useExoShutter
        onFirstFrameRender={() => setHasFirstFrame(true)}
      />

      {!hasFirstFrame &&
      playerStatus !== 'readyToPlay' &&
      !isPlaying &&
      !effectiveLoadError &&
      (activeVideo.thumbnailUrl || course.thumbnailUrl) ? (
        <View style={styles.posterCover} pointerEvents="none">
          <Image
            source={{ uri: activeVideo.thumbnailUrl || course.thumbnailUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <View style={styles.posterCoverScrim} />
        </View>
      ) : null}

      {audioOnly ? (
        <View style={styles.audioOnlyCover}>
          <VoiceWaveform
            active={optimisticPlaying && !isBuffering}
            playbackRate={PLAYBACK_RATES[rateIndex]!}
          />
          <Text style={styles.audioOnlyText}>
            {optimisticPlaying && !isBuffering
              ? `Audio Only · ${PLAYBACK_RATES[rateIndex]!}x`
              : 'Audio Only · Paused'}
          </Text>
        </View>
      ) : null}

      {captionsEnabled ? (
        <View style={styles.captionBox}>
          <Text style={styles.captionText}>{activeCaption}</Text>
        </View>
      ) : null}

      {seekRipple ? (
        <View
          pointerEvents="none"
          style={[
            styles.seekRippleOverlay,
            seekRipple.side === 'left'
              ? styles.seekRippleLeft
              : styles.seekRippleRight,
          ]}>
          <View style={styles.seekRipplePill}>
            <Text style={styles.seekRippleText}>
              {seekRipple.side === 'left'
                ? `« ${seekRipple.seconds}s`
                : `${seekRipple.seconds}s »`}
            </Text>
          </View>
        </View>
      ) : null}

      {isBuffering && !controlsVisible ? (
        <View style={styles.bufferingCenter}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
      {effectiveLoadError ? (
        <View style={styles.loadErrorOverlay}>
          <Text style={styles.loadErrorText}>{effectiveLoadError}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading video"
            style={styles.loadRetryBtn}
            onPress={() => {
              void loadVideoIntoPlayer(activeVideoRef.current, true);
            }}>
            <Text style={styles.loadRetryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Always-visible slim YouTube bottom progress line when controls are hidden */}
      {!controlsVisible ? (
        <View style={styles.miniScrubTrack} pointerEvents="none">
          <Animated.View
            style={[
              styles.miniScrubBuffered,
              { width: bufferedWidthInterpolated },
            ]}
          />
          <Animated.View
            style={[
              styles.miniScrubFill,
              { width: progressWidthInterpolated },
            ]}
          />
        </View>
      ) : null}

      {controlsVisible ? (
        <View
          style={[
            styles.controlsOverlay,
            fullscreenMode && {
              paddingHorizontal: fsPadX,
              paddingVertical: fsPadY,
            },
          ]}>
          {/* Top Row: Minimize + Live Badge + Cast + More */}
          <View style={styles.playerTopRow}>
            <View style={styles.playerTopLeft}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  fullscreenMode ? 'Exit fullscreen' : 'Minimize to mini player'
                }
                hitSlop={10}
                onPress={() =>
                  fullscreenMode ? setIsFullscreen(false) : handleMinimizeToMiniPlayer()
                }>
                <ChevronDown size={24} color="#FFFFFF" />
              </Pressable>
              {isLiveMode && course.liveSession ? (
                <View style={styles.playerLiveBadge}>
                  <View style={styles.playerLiveDot} />
                  <Text style={styles.playerLiveText}>
                    {t.liveNow} · {course.liveSession.viewerCount}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.playerTopRight}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Minimize to mini player"
                hitSlop={8}
                onPress={handleMinimizeToMiniPlayer}>
                <PictureInPicture2 size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More options"
                hitSlop={8}
                style={styles.moreCircle}
                onPress={openMoreMenu}>
                <MoreHorizontal size={20} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* Center Transport Row */}
          <View style={styles.transportRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous video"
              hitSlop={10}
              onPress={() => handlePrevNext(-1)}>
              <SkipBack size={22} color="#FFFFFF" fill="#FFFFFF" />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Rewind 10 seconds"
              hitSlop={10}
              style={styles.seekBtn}
              onPress={() => handleSeekBy(-10)}>
              <RotateCcw size={24} color="#FFFFFF" />
              <Text style={styles.seekNum}>10</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={optimisticPlaying ? 'Pause' : 'Play'}
              style={styles.centerPlayCircle}
              onPress={handleTogglePlay}>
              {isBuffering ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : optimisticPlaying ? (
                <Pause size={28} color="#FFFFFF" fill="#FFFFFF" />
              ) : (
                <Play size={28} color="#FFFFFF" fill="#FFFFFF" />
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Forward 10 seconds"
              hitSlop={10}
              style={styles.seekBtn}
              onPress={() => handleSeekBy(10)}>
              <RotateCw size={24} color="#FFFFFF" />
              <Text style={styles.seekNum}>10</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next video"
              hitSlop={10}
              onPress={() => handlePrevNext(1)}>
              <SkipForward size={22} color="#FFFFFF" fill="#FFFFFF" />
            </Pressable>
          </View>

          {/* Bottom Progress + Loop / Speed / CC / Fullscreen */}
          <View style={styles.playerBottomWrap}>
            <View
              ref={progressBarRef}
              style={styles.progressTouch}
              onLayout={(e) => {
                const w = Math.max(1, e.nativeEvent.layout.width);
                barWidthRef.current = w;
                setBarWidth(w);
                measureProgressBar();
              }}
              onStartShouldSetResponder={() => true}
              onStartShouldSetResponderCapture={() => true}
              onMoveShouldSetResponder={() => true}
              onMoveShouldSetResponderCapture={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) =>
                handleScrubStart(
                  e.nativeEvent.pageX,
                  e.nativeEvent.pageY,
                  e.nativeEvent.locationX,
                  fullscreenMode && isPortrait,
                )
              }
              onResponderMove={(e) =>
                handleScrubMove(
                  e.nativeEvent.pageX,
                  e.nativeEvent.pageY,
                  e.nativeEvent.locationX,
                )
              }
              onResponderRelease={(e) =>
                handleScrubEnd(
                  e.nativeEvent.pageX,
                  e.nativeEvent.pageY,
                  e.nativeEvent.locationX,
                )
              }
              onResponderTerminate={(e) =>
                handleScrubEnd(
                  e.nativeEvent.pageX,
                  e.nativeEvent.pageY,
                  e.nativeEvent.locationX,
                  true,
                )
              }>
              {isScrubbing ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.scrubTooltip,
                    { left: thumbLeftInterpolated },
                  ]}>
                  <Text style={styles.scrubTooltipText}>
                    {formatSeconds(displaySeconds)}
                  </Text>
                </Animated.View>
              ) : null}
              <View
                style={[
                  styles.progressTrack,
                  isScrubbing && styles.progressTrackActive,
                ]}
                pointerEvents="none">
                <Animated.View
                  style={[
                    styles.progressBuffered,
                    isScrubbing && styles.progressFillActive,
                    { width: bufferedWidthInterpolated },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.progressFill,
                    isScrubbing && styles.progressFillActive,
                    { width: progressWidthInterpolated },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.progressThumb,
                    isScrubbing && styles.progressThumbActive,
                    { left: thumbLeftInterpolated },
                  ]}
                />
              </View>
            </View>

            <View style={styles.playerBottomRow}>
              <View style={styles.bottomLeftControls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle loop"
                  hitSlop={8}
                  onPress={handleToggleLoop}>
                  <Repeat
                    size={18}
                    color={loopEnabled ? '#60A5FA' : '#FFFFFF'}
                  />
                </Pressable>
                <Text style={styles.timeText}>
                  {formatSeconds(displaySeconds)} / {formatSeconds(duration)}
                </Text>
              </View>

              <View style={styles.bottomRightControls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Playback speed"
                  hitSlop={8}
                  onPress={handleCycleSpeed}>
                  <Text style={styles.speedText}>
                    {PLAYBACK_RATES[rateIndex]!.toFixed(
                      PLAYBACK_RATES[rateIndex]! % 1 === 0 ? 1 : 2,
                    )}
                    x
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle captions"
                  hitSlop={8}
                  style={[
                    styles.ccBadge,
                    captionsEnabled && styles.ccBadgeActive,
                  ]}
                  onPress={() => setCaptionsEnabled((prev) => !prev)}>
                  <Text
                    style={[
                      styles.ccText,
                      captionsEnabled && styles.ccTextActive,
                    ]}>
                    {captionsEnabled
                      ? `CC · ${captionLang === 'en' ? 'EN' : 'HI'}`
                      : 'CC'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    fullscreenMode ? 'Exit fullscreen' : 'Fullscreen'
                  }
                  hitSlop={8}
                  onPress={() => setIsFullscreen((prev) => !prev)}>
                  {fullscreenMode ? (
                    <Minimize2 size={18} color="#FFFFFF" />
                  ) : (
                    <Maximize2 size={18} color="#FFFFFF" />
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      ) : null}
      {fullscreenMode ? renderMoreSheet(true) : null}
    </Pressable>
  );

  const sheetTranslateY = sheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [340, 0],
  });
  const sheetTranslateX = sheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [340, 0],
  });

  const renderMoreSheet = (isSidebar = false) =>
    moreMenuVisible ? (
      <Animated.View
        style={[
          isSidebar ? styles.sidebarBackdrop : styles.sheetBackdrop,
          { opacity: sheetAnim },
        ]}>
        <Pressable
          style={styles.sheetDismissArea}
          onPress={() => closeMoreMenu()}
        />
        <Animated.View
          style={[
            isSidebar
              ? [
                styles.sidebarContainer,
                {
                  backgroundColor: colors.surface,
                  width: Math.min(310, Math.round(fsWidth * 0.48)),
                  paddingRight: Math.max(insets.top, insets.bottom, 12),
                  transform: [{ translateX: sheetTranslateX }],
                },
              ]
              : [
                styles.sheetContainer,
                {
                  backgroundColor: colors.surface,
                  transform: [{ translateY: sheetTranslateY }],
                },
              ],
          ]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={isSidebar ? styles.sidebarContent : undefined}>
            <SafeAreaView edges={isSidebar ? [] : ['bottom']}>
              {!isSidebar ? (
                <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
              ) : null}

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() =>
                  closeMoreMenu(() => setAudioOnly((prev) => !prev))
                }>
                {audioOnly ? (
                  <Volume2 size={21} color={colors.textSecondary} />
                ) : (
                  <VolumeX size={21} color={colors.textSecondary} />
                )}
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.audioOnly} ({audioOnly ? t.on : t.off})
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() => {
                  setCaptionsEnabled(true);
                  setCaptionLang((prev) => (prev === 'en' ? 'hi' : 'en'));
                }}>
                <Languages size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  Captions: {captionLang === 'en' ? 'English' : 'Hinglish'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() =>
                  closeMoreMenu(() =>
                    Alert.alert(
                      'Certificates',
                      'Complete all lectures in this course to unlock your Pranavone certificate.',
                    ),
                  )
                }>
                <Award size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.getCertificates}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() =>
                  closeMoreMenu(() =>
                    Alert.alert(
                      'Added to Profile',
                      `${course.title} has been added to your learning profile.`,
                    ),
                  )
                }>
                <Plus size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.addToProfile}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() =>
                  closeMoreMenu(() =>
                    Alert.alert(
                      t.getHelp,
                      'For video playback or course questions, contact support@pranavone.com.',
                    ),
                  )
                }>
                <HelpCircle size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.getHelp}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() =>
                  setQualityIndex((prev) => (prev + 1) % QUALITY_OPTIONS.length)
                }>
                <Download size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.downloadQuality}: {QUALITY_OPTIONS[qualityIndex]}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.chip },
                ]}
                onPress={() => closeMoreMenu()}>
                <X size={21} color={colors.textSecondary} />
                <Text style={[styles.sheetRowText, { color: colors.text }]}>
                  {t.cancel}
                </Text>
              </Pressable>
            </SafeAreaView>
          </ScrollView>
        </Animated.View>
      </Animated.View>
    ) : null;

  const liveMessages =
    rtMessages ?? chatByCourse[course.id] ?? getInitialLiveChat();
  const chatKeyboardShift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isLiveMode || activeTab !== 'chat') {
      chatKeyboardShift.setValue(0);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const targetOffset = Math.max(0, e.endCoordinates.height - insets.bottom);
      Animated.timing(chatKeyboardShift, {
        toValue: targetOffset,
        duration: Platform.OS === 'ios' ? e.duration || 250 : 120,
        easing:
          Platform.OS === 'ios'
            ? Easing.bezier(0.38, 0.7, 0.125, 1.0)
            : Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    });

    const hideSub = Keyboard.addListener(hideEvent, (e) => {
      Animated.timing(chatKeyboardShift, {
        toValue: 0,
        duration: Platform.OS === 'ios' ? e.duration || 250 : 120,
        easing:
          Platform.OS === 'ios'
            ? Easing.bezier(0.38, 0.7, 0.125, 1.0)
            : Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [activeTab, chatKeyboardShift, insets.bottom, isLiveMode]);

  const handleSendChat = () => {
    if (!chatDraft.trim() || !rtChatEnabled || rtIsMuted) return;
    const text = chatDraft.trim();
    const msgType = isDoubtMode ? 'doubt' : 'chat';
    if (socketConnectedRef.current) {
      getMobileSocket().emit('live:send-message', {
        courseId: course.id,
        sender: studentName,
        text,
        type: msgType,
        avatarUrl: studentAvatarUri ?? undefined,
      });
    } else {
      sendLiveChatMessage(
        course.id,
        studentName,
        text,
        msgType,
        false,
        true,
        studentAvatarUri ?? undefined,
      );
    }
    setChatDraft('');
    setIsDoubtMode(false);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: isDark ? '#0F0F0F' : '#FFFFFF' }]}
      edges={['top', 'bottom']}
      onTouchStart={() => Keyboard.dismiss()}>
      <StatusBar
        hidden={isFullscreen}
        barStyle={isDark || isFullscreen ? 'light-content' : 'dark-content'}
      />
      {!isFullscreen ? renderPlayerSurface(false) : (
        <View style={[styles.playerWrap, { height: playerHeight }]} />
      )}

      {/* Landscape Fullscreen Modal (YouTube-style rotation with all controls) */}
      <Modal
        visible={isFullscreen}
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={() => setIsFullscreen(false)}>
        <View
          style={styles.fullscreenBackdrop}
          onLayout={(e) => {
            const { width: cw, height: ch } = e.nativeEvent.layout;
            if (cw > 0 && ch > 0) {
              setFsContainer({ width: cw, height: ch });
            }
          }}>
          {isFullscreen ? renderPlayerSurface(true) : null}
        </View>
      </Modal>

      {isLiveMode && activeTab === 'chat' ? (
        <Animated.View
          style={{
            flex: 1,
            backgroundColor: colors.bg,
            paddingBottom: chatKeyboardShift,
          }}>
          {/* Compact Live Header + Tabs */}
          <View
            style={[
              styles.tabsRow,
              {
                paddingHorizontal: 16,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
                backgroundColor: colors.bg,
              },
            ]}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: true }}
              style={[styles.tabBtn, { borderBottomColor: colors.text }]}
              onPress={() => setActiveTab('chat')}>
              <Text style={[styles.tabText, { color: colors.text }]}>
                {t.liveChat}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: false }}
              style={styles.tabBtn}
              onPress={() => setActiveTab('overview')}>
              <Text style={[styles.tabText, { color: colors.textMuted }]}>
                {t.overview}
              </Text>
            </Pressable>
          </View>

          <YouTubeLiveChat
            instructorName={course.liveSession?.instructor ?? course.instructor}
            liveTitle={course.liveSession?.title ?? course.title}
            viewerCount={rtViewerCount}
            studentName={studentName}
            studentAvatarUri={studentAvatarUri}
            messages={liveMessages}
            pinnedMessage={rtPinned}
            chatEnabled={rtChatEnabled}
            isMuted={rtIsMuted}
            handRaised={handRaised}
            isDoubtMode={isDoubtMode}
            chatDraft={chatDraft}
            watchingLabel={t.watching}
            placeholderLabel="Chat..."
            onChangeDraft={setChatDraft}
            onToggleDoubt={() => setIsDoubtMode((prev) => !prev)}
            onToggleRaiseHand={() => {
              const nextRaised = toggleRaiseHand(
                course.id,
                studentName,
                studentAvatarUri ?? undefined,
              );
              if (socketConnectedRef.current) {
                getMobileSocket().emit('live:raise-hand', {
                  courseId: course.id,
                  raised: nextRaised,
                  sender: studentName,
                  avatarUrl: studentAvatarUri ?? undefined,
                });
              }
            }}
            onSend={handleSendChat}
            onSendReaction={(emoji) => {
              if (socketConnectedRef.current) {
                getMobileSocket().emit('live:reaction', {
                  courseId: course.id,
                  emoji,
                });
              }
            }}
          />
        </Animated.View>
      ) : (
      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Title + Action Icons Bar */}
        <View style={[styles.headerCard, { backgroundColor: colors.bg, borderBottomColor: colors.border }]}>
          <Text style={[styles.videoTitle, { color: colors.text }]}>{activeVideo.title}</Text>
          <Text style={[styles.courseSubtitle, { color: colors.textSecondary }]}>{course.title}</Text>

          <View style={styles.actionsRow}>
            <View style={styles.leftActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Like video"
                hitSlop={8}
                style={styles.iconAction}
                onPress={() => setLiked((prev) => !prev)}>
                <ThumbsUp
                  size={21}
                  color={liked ? colors.accent : colors.textSecondary}
                  fill={liked ? colors.accentSoft : 'none'}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save video"
                hitSlop={8}
                style={styles.iconAction}
                onPress={() => setSaved((prev) => !prev)}>
                <Bookmark
                  size={21}
                  color={saved ? colors.accent : colors.textSecondary}
                  fill={saved ? colors.accentSoft : 'none'}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share video"
                hitSlop={8}
                style={styles.iconAction}
                onPress={() => void handleShare()}>
                <Share2 size={21} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                pdfDownloaded ? 'View downloaded PDF' : 'Download lecture PDF'
              }
              hitSlop={8}
              disabled={downloadingPdf}
              style={({ pressed }) => [
                styles.downloadBtn,
                pressed && styles.pressed,
              ]}
              onPress={() => void handleDownloadPdf()}>
              <Text
                style={[
                  styles.downloadText,
                  { color: colors.textSecondary },
                  pdfDownloaded && { color: colors.accent },
                ]}>
                {downloadingPdf
                  ? t.downloading
                  : pdfDownloaded
                    ? t.pdfDownloaded
                    : t.downloadPdf}
              </Text>
              {downloadingPdf ? (
                <ActivityIndicator size="small" color={colors.textSecondary} />
              ) : pdfDownloaded ? (
                <FileText size={19} color={colors.accent} />
              ) : (
                <Download size={19} color={colors.textSecondary} />
              )}
            </Pressable>
          </View>

          {/* Live Chat | Overview (Live) or Overview | Contents (Recorded) */}
          <View style={styles.tabsRow}>
            {isLiveMode ? (
              <>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'chat' }}
                  style={[
                    styles.tabBtn,
                    activeTab === 'chat' && { borderBottomColor: colors.text },
                  ]}
                  onPress={() => setActiveTab('chat')}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: colors.textMuted },
                      activeTab === 'chat' && { color: colors.text },
                    ]}>
                    {t.liveChat}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'overview' }}
                  style={[
                    styles.tabBtn,
                    activeTab === 'overview' && { borderBottomColor: colors.text },
                  ]}
                  onPress={() => setActiveTab('overview')}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: colors.textMuted },
                      activeTab === 'overview' && { color: colors.text },
                    ]}>
                    {t.overview}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'overview' }}
                  style={[
                    styles.tabBtn,
                    activeTab === 'overview' && { borderBottomColor: colors.text },
                  ]}
                  onPress={() => setActiveTab('overview')}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: colors.textMuted },
                      activeTab === 'overview' && { color: colors.text },
                    ]}>
                    {t.overview}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'contents' }}
                  style={[
                    styles.tabBtn,
                    activeTab === 'contents' && { borderBottomColor: colors.text },
                  ]}
                  onPress={() => setActiveTab('contents')}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: colors.textMuted },
                      activeTab === 'contents' && { color: colors.text },
                    ]}>
                    {t.contents}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>

        {activeTab === 'overview' ? (
          <>
            <View style={styles.overviewBody}>
              <Text style={[styles.metaDate, { color: colors.text }]}>
                {isLiveMode && course.liveSession
                  ? `${t.liveNow} · ${course.liveSession.instructor} · ${course.liveSession.viewerCount} ${t.watching}`
                  : [
                      activeVideo.teacherName || course.instructor,
                      activeVideo.duration || course.duration,
                      activeVideo.chapter || course.startedOn,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </Text>
              <Text
                numberOfLines={expanded ? undefined : 3}
                style={[styles.description, { color: colors.textSecondary }]}>
                {activeVideo.description?.trim() ||
                  course.description?.trim() ||
                  'No overview added for this lesson yet.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toggle description"
                hitSlop={8}
                style={styles.expandBtn}
                onPress={() => setExpanded((prev) => !prev)}>
                {expanded ? (
                  <ChevronUp size={20} color={colors.textSecondary} />
                ) : (
                  <ChevronDown size={20} color={colors.textSecondary} />
                )}
              </Pressable>
            </View>

            {!isLiveMode ? (
              <>
                <View style={[styles.dividerBand, { backgroundColor: colors.surfaceAlt }]} />

                {/* Related to this content (Remaining Lectures Step by Step) */}
                <View style={styles.relatedSection}>
                  <Text style={[styles.relatedHeading, { color: colors.text }]}>
                    {t.relatedContent}
                  </Text>
                  {remainingVideos.map((nextVideo, idx) => (
                <Pressable
                  key={nextVideo.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${nextVideo.title}`}
                  style={({ pressed }) => [
                    styles.relatedCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handleSelectVideo(nextVideo)}>
                  <View
                    style={[
                      styles.relatedThumb,
                      { backgroundColor: nextVideo.thumbnailUrl ? '#111827' : '#18181B' },
                    ]}>
                    {nextVideo.thumbnailUrl ? (
                      <Image
                        source={{ uri: nextVideo.thumbnailUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <View style={styles.videoFramePlaceholder}>
                        <Play size={20} color="#FFFFFF" fill="#FFFFFF" />
                      </View>
                    )}
                    {nextVideo.duration ? (
                      <View style={styles.relatedDurationBadge}>
                        <Text style={styles.relatedDurationText}>
                          {nextVideo.duration}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.relatedInfo}>
                    <Text style={[styles.relatedMeta, { color: colors.textMuted }]}>
                      Video · Step {idx + 1}
                    </Text>
                    <Text numberOfLines={2} style={[styles.relatedTitle, { color: colors.text }]}>
                      {nextVideo.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.relatedMeta, { color: colors.textSecondary }]}>
                      {[nextVideo.teacherName || course.instructor, nextVideo.chapter]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Bookmark size={18} color={colors.textMuted} strokeWidth={1.8} />
                </Pressable>
              ))}
                </View>
              </>
            ) : null}
          </>
        ) : (
          <View style={styles.contentsList}>
            {course.videos.map((video, index) => {
              const isPlaying = video.id === activeVideo.id;
              return (
                <Pressable
                  key={video.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${video.title}`}
                  style={({ pressed }) => [
                    styles.videoRow,
                    { borderBottomColor: colors.divider },
                    isPlaying && { backgroundColor: colors.accentSoft },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handleSelectVideo(video)}>
                  <View
                    style={[
                      styles.relatedThumb,
                      { backgroundColor: video.thumbnailUrl ? '#111827' : '#18181B' },
                    ]}>
                    {video.thumbnailUrl ? (
                      <Image
                        source={{ uri: video.thumbnailUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <View style={styles.videoFramePlaceholder}>
                        <Play size={20} color="#FFFFFF" fill="#FFFFFF" />
                      </View>
                    )}
                    {isPlaying ? (
                      <View style={styles.playingPill}>
                        <Text style={styles.playingPillText}>Playing</Text>
                      </View>
                    ) : null}
                    {video.duration ? (
                      <View style={styles.relatedDurationBadge}>
                        <Text style={styles.relatedDurationText}>
                          {video.duration}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.videoInfo}>
                    <Text
                      numberOfLines={1}
                      style={[styles.videoChapter, { color: colors.textMuted }]}>
                      Video {index + 1}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.rowTitle,
                        { color: colors.text },
                        isPlaying && { color: colors.accent },
                      ]}>
                      {video.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.videoChapter, { color: colors.textSecondary }]}>
                      {[video.teacherName || course.instructor, video.chapter]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Bookmark size={18} color={colors.textMuted} strokeWidth={1.8} />
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
      )}
      {!isFullscreen ? renderMoreSheet() : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  playerWrap: {
    position: 'relative',
    width: '100%',
    backgroundColor: '#000000',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  controlsOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  playerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playerTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  moreCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 10,
  },
  seekBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekNum: {
    position: 'absolute',
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    top: 8,
  },
  loadErrorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
    zIndex: 30,
  },
  loadErrorText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  loadRetryBtn: {
    minHeight: 44,
    minWidth: 112,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: '#0A66C2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadRetryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  centerPlayCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerBottomWrap: {
    gap: 6,
  },
  miniScrubTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  miniScrubBuffered: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  miniScrubFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#0A66C2',
  },
  progressTouch: {
    position: 'relative',
    paddingVertical: 14,
  },
  scrubTooltip: {
    position: 'absolute',
    top: -22,
    marginLeft: -22,
    minWidth: 44,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: 'rgba(0, 0, 0, 0.86)',
    alignItems: 'center',
  },
  scrubTooltipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    position: 'relative',
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
  },
  progressTrackActive: {
    height: 5.5,
    borderRadius: 3,
  },
  progressBuffered: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#0A66C2',
  },
  progressFillActive: {
    height: 5.5,
    borderRadius: 3,
  },
  progressThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0A66C2',
    marginLeft: -7,
  },
  progressThumbActive: {
    width: 18,
    height: 18,
    borderRadius: 9,
    marginLeft: -9,
  },
  playerBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomLeftControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  bottomRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  speedText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  ccBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: '#E5E7EB',
  },
  ccBadgeActive: {
    backgroundColor: BLUE,
  },
  ccText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#111827',
  },
  ccTextActive: {
    color: '#FFFFFF',
  },
  captionBox: {
    position: 'absolute',
    bottom: 42,
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  captionText: {
    fontSize: 12.5,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  headerCard: {
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: '#FFFFFF',
  },
  videoTitle: {
    fontSize: 18.5,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 24,
  },
  courseSubtitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 12,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  iconAction: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  downloadText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#374151',
  },
  viewPdfText: {
    color: BLUE,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    marginTop: 4,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: '#111827',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6B7280',
  },
  tabTextActive: {
    color: '#111827',
  },
  overviewBody: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 10,
    gap: 8,
  },
  metaDate: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111827',
  },
  description: {
    fontSize: 14.5,
    color: '#374151',
    lineHeight: 21,
  },
  expandBtn: {
    alignSelf: 'center',
    padding: 6,
  },
  dividerBand: {
    height: 8,
    backgroundColor: '#F3F6F8',
  },
  relatedSection: {
    padding: 16,
    gap: 12,
  },
  relatedHeading: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#111827',
  },
  relatedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  relatedThumb: {
    position: 'relative',
    width: 128,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  relatedDurationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.85)',
  },
  relatedDurationText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  videoFramePlaceholder: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playingPill: {
    position: 'absolute',
    left: 6,
    top: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  playingPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#111827',
  },
  relatedInfo: {
    flex: 1,
    gap: 2,
  },
  relatedMeta: {
    fontSize: 12,
    color: '#6B7280',
  },
  relatedTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#1F2937',
  },
  contentsList: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    borderRadius: 8,
  },
  videoRowActive: {
    backgroundColor: BLUE_LIGHT,
  },
  videoInfo: {
    flex: 1,
    gap: 2,
  },
  videoChapter: {
    fontSize: 12,
    color: '#6B7280',
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#1F2937',
  },
  rowTitleActive: {
    color: BLUE,
  },
  videoDuration: {
    fontSize: 12.5,
    color: '#6B7280',
  },
  pressed: {
    opacity: 0.85,
  },
  fullscreenBackdrop: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenVideoFrame: {
    position: 'relative',
    backgroundColor: '#000000',
  },
  bufferingCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekRippleOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '36%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  seekRippleLeft: {
    left: 0,
  },
  seekRippleRight: {
    right: 0,
  },
  seekRipplePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  seekRippleText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  posterCover: {
    ...StyleSheet.absoluteFill,
  },
  posterCoverScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  audioOnlyCover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  audioOnlyText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#E5E7EB',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  sidebarBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  sheetDismissArea: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  sidebarContainer: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
    paddingTop: 14,
    paddingBottom: 14,
  },
  sidebarContent: {
    paddingVertical: 6,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#6B7280',
    marginBottom: 10,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  sheetRowPressed: {
    backgroundColor: '#F3F4F6',
  },
  sheetRowText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1F2937',
  },
  playerTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playerLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  playerLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  playerLiveText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  chatSection: {
    padding: 14,
    gap: 12,
  },
  chatPinnedBanner: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  chatPinnedText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  chatList: {
    gap: 8,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  chatAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarText: {
    fontSize: 13,
    fontWeight: '700',
  },
  chatBody: {
    flex: 1,
    gap: 3,
  },
  chatMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatSender: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  teacherPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  teacherPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  chatTime: {
    fontSize: 11,
  },
  chatMessageText: {
    fontSize: 14,
    lineHeight: 19,
  },
  chatInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  chatInput: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  chatSendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  liveWatchingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveWatchingText: {
    fontSize: 13,
    fontWeight: '700',
  },
  raiseHandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  raiseHandText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  doubtToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    paddingHorizontal: 11,
    borderRadius: 22,
    borderWidth: 1,
  },
  doubtToggleText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  studentsToggleLink: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  studentsCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  studentsCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  studentInfo: {
    flex: 1,
    gap: 1,
  },
  studentNameText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  studentSubText: {
    fontSize: 11.5,
  },
  studentsMoreText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    paddingTop: 4,
  },
});
