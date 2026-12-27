import { useEvent } from 'expo';
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { VideoView } from 'expo-video';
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
import { useEffect, useRef, useState } from 'react';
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
import { type CourseVideo } from '@/data/courses';
import { getMobileSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth.store';
import {
  getInitialLiveChat,
  type LiveChatMessage,
  resolveProtectedLessonMedia,
  useCoursesStore,
} from '@/store/courses.store';
import {
  getLoadedVideoId,
  getSharedVideoPlayer,
  setLoadedVideoId,
  useMiniPlayerStore,
} from '@/store/mini-player.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#000000';
const BLUE_LIGHT = '#F3F4F6';
const PLAYBACK_RATES = [1.0, 1.25, 1.5, 2.0, 0.75] as const;
const QUALITY_OPTIONS = ['Low', 'Medium', 'High'] as const;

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

  const EMPTY_VIDEO: CourseVideo = {
    id: '',
    title: '',
    chapter: '',
    duration: '0:00',
    videoUrl: '',
  };
  const EMPTY_COURSE = {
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

  const foundCourse = courses.find((c) => c.id === params.courseId) ?? courses[0];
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

  const player = getSharedVideoPlayer();
  const miniSessionAtMount = useRef(useMiniPlayerStore.getState().session).current;
  const resumingFromMini = useRef(
    miniSessionAtMount?.videoId === initialVideo.id &&
    getLoadedVideoId() === initialVideo.id,
  ).current;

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
  const [fsContainer, setFsContainer] = useState({ width, height });

  const isScrubbingRef = useRef(false);
  const seekLockUntilRef = useRef(0);
  const lastFrameRef = useRef<number>(Date.now());
  const displayTimeRef = useRef<number>(initialTime);
  const durationRef = useRef<number>(initialDur);
  const progressAnim = useRef(
    new Animated.Value(
      initialDur > 0 ? Math.max(0, Math.min(1, initialTime / initialDur)) : 0,
    ),
  ).current;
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
      }
      return true;
    });
    return () => sub.remove();
  }, [isFullscreen]);

  useEffect(() => {
    if (resumingFromMini) {
      if (miniSessionAtMount?.isPlaying && !player.playing) {
        player.play();
      }
      return;
    }

    let cancelled = false;
    setLoadedVideoId(initialVideo.id);

    const loadInitial = async () => {
      let source = initialVideo.videoUrl;
      if (!source || initialVideo.hasProtectedMedia) {
        const signed = await resolveProtectedLessonMedia(course.id, initialVideo.id);
        if (signed?.videoUrl) source = signed.videoUrl;
      }
      if (cancelled || !source) return;
      await player.replaceAsync(source);
      if (cancelled) return;
      player.loop = false;
      player.preservesPitch = true;
      player.playbackRate = 1.0;
      player.play();
    };

    void loadInitial().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [course.id, initialVideo.hasProtectedMedia, initialVideo.id, initialVideo.videoUrl, miniSessionAtMount, player, resumingFromMini]);

  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  });
  const { status } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  const isBuffering = status === 'loading';

  useEffect(() => {
    setOptimisticPlaying(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    const syncDuration = () => {
      if (player.duration > 0) {
        durationRef.current = player.duration;
        setDuration(player.duration);
      }
      if (!isScrubbingRef.current && Date.now() > seekLockUntilRef.current) {
        updateTimeline(player.currentTime || 0, player.duration);
      }
    };

    const timeSub = player.addListener('timeUpdate', (payload) => {
      if (player.duration > 0) {
        durationRef.current = player.duration;
        setDuration(player.duration);
      }
      if (!isScrubbingRef.current && Date.now() > seekLockUntilRef.current) {
        const diff = Math.abs(payload.currentTime - displayTimeRef.current);
        if (diff > 0.6) {
          updateTimeline(payload.currentTime, player.duration);
        }
      }
    });
    const loadSub = player.addListener('sourceLoad', syncDuration);
    const statusSub = player.addListener('statusChange', syncDuration);

    return () => {
      timeSub.remove();
      loadSub.remove();
      statusSub.remove();
    };
  }, [player]);

  // Smooth 60fps native-animated timeline interpolation while playing
  useEffect(() => {
    if (!optimisticPlaying || isBuffering) return;
    let rafId = 0;
    lastFrameRef.current = Date.now();

    const tick = () => {
      const now = Date.now();
      const dt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;

      if (!isScrubbingRef.current) {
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
  }, [optimisticPlaying, isBuffering, rateIndex]);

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

  const handleSelectVideo = (video: CourseVideo) => {
    setActiveVideo(video);
    setLoadedVideoId(video.id);
    durationRef.current = 0;
    setDuration(0);
    updateTimeline(0, 0);
    setOptimisticPlaying(true);
    player
      .replaceAsync(video.videoUrl)
      .then(() => {
        player.playbackRate = PLAYBACK_RATES[rateIndex]!;
        player.loop = loopEnabled;
        player.preservesPitch = true;
        player.play();
      })
      .catch(() => { });
  };

  const handleTogglePlay = () => {
    if (optimisticPlaying) {
      setOptimisticPlaying(false);
      player.pause();
    } else {
      setOptimisticPlaying(true);
      player.play();
    }
  };

  const handleSeekBy = (delta: number) => {
    const dur = durationRef.current;
    const maxTime = dur > 0 ? dur : Math.max(0, displayTimeRef.current + 10);
    const next = Math.max(0, Math.min(maxTime, displayTimeRef.current + delta));
    seekLockUntilRef.current = Date.now() + 1800;
    updateTimeline(next, dur);
    player.currentTime = next;
  };

  const handlePrevNext = (offset: number) => {
    const nextIdx =
      (currentIndex + offset + course.videos.length) % course.videos.length;
    const nextVid = course.videos[nextIdx];
    if (nextVid) handleSelectVideo(nextVid);
  };

  const handleCycleSpeed = () => {
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    const nextRate = PLAYBACK_RATES[nextIdx]!;
    setRateIndex(nextIdx);
    player.preservesPitch = true;
    player.playbackRate = nextRate;
  };

  const handleToggleLoop = () => {
    const next = !loopEnabled;
    setLoopEnabled(next);
    player.loop = next;
  };

  const getScrubTime = (locationX: number) => {
    const dur = durationRef.current;
    if (dur <= 0 || barWidth <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, locationX / barWidth));
    return ratio * dur;
  };

  const handleScrubStart = (locationX: number) => {
    isScrubbingRef.current = true;
    seekLockUntilRef.current = Date.now() + 1800;
    updateTimeline(getScrubTime(locationX));
  };

  const handleScrubMove = (locationX: number) => {
    seekLockUntilRef.current = Date.now() + 1800;
    updateTimeline(getScrubTime(locationX));
  };

  const handleScrubEnd = (locationX: number) => {
    const t = getScrubTime(locationX);
    seekLockUntilRef.current = Date.now() + 1800;
    updateTimeline(t);
    player.currentTime = t;
    isScrubbingRef.current = false;
  };

  const openMiniPlayer = useMiniPlayerStore((s) => s.openMiniPlayer);
  const closeMiniPlayer = useMiniPlayerStore((s) => s.closeMiniPlayer);

  useEffect(() => {
    closeMiniPlayer();
  }, [closeMiniPlayer]);

  const handleMinimizeToMiniPlayer = () => {
    if (isFullscreen) {
      setIsFullscreen(false);
    }
    openMiniPlayer({
      courseId: course.id,
      videoId: activeVideo.id,
      title: activeVideo.title,
      courseTitle: course.title,
      videoUrl: activeVideo.videoUrl,
      currentTime: player.currentTime || displayTimeRef.current,
      duration: player.duration > 0 ? player.duration : durationRef.current,
      isPlaying: optimisticPlaying,
      isLive: isLiveMode,
    });
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({
        pathname: '/course/[id]',
        params: { id: course.id },
      });
    }
  };

  const handleBackFromWatch = () => {
    player.pause();
    closeMiniPlayer();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({
        pathname: '/course/[id]',
        params: { id: course.id },
      });
    }
  };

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
  const thumbLeftInterpolated = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '97%'],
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
      onPress={() => setControlsVisible((prev) => !prev)}>
      <VideoView
        style={styles.video}
        player={player}
        nativeControls={false}
        allowsPictureInPicture
      />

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

      {isBuffering && !controlsVisible ? (
        <View style={styles.bufferingCenter}>
          <ActivityIndicator size="large" color="#FFFFFF" />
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
                accessibilityLabel={fullscreenMode ? 'Exit fullscreen' : 'Back'}
                hitSlop={10}
                onPress={() =>
                  fullscreenMode ? setIsFullscreen(false) : handleBackFromWatch()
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
              style={styles.progressTouch}
              onLayout={(e) => setBarWidth(Math.max(1, e.nativeEvent.layout.width))}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => handleScrubStart(e.nativeEvent.locationX)}
              onResponderMove={(e) => handleScrubMove(e.nativeEvent.locationX)}
              onResponderRelease={(e) => handleScrubEnd(e.nativeEvent.locationX)}>
              <View style={styles.progressTrack} pointerEvents="none">
                <Animated.View
                  style={[
                    styles.progressFill,
                    { width: progressWidthInterpolated },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.progressThumb,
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
                  : `${course.duration} · ${course.startedOn}`}
              </Text>
              <Text
                numberOfLines={expanded ? undefined : 3}
                style={[styles.description, { color: colors.textSecondary }]}>
                {course.description}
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
                      { backgroundColor: isDark ? '#272727' : course.bannerBg },
                    ]}>
                    <PlayCircle size={22} color={colors.accent} />
                  </View>
                  <View style={styles.relatedInfo}>
                    <Text style={[styles.relatedMeta, { color: colors.textMuted }]}>
                      Step {idx + 1} · {nextVideo.chapter} · {nextVideo.duration}
                    </Text>
                    <Text numberOfLines={2} style={[styles.relatedTitle, { color: colors.text }]}>
                      {nextVideo.title}
                    </Text>
                  </View>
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
                  <PlayCircle
                    size={21}
                    color={isPlaying ? colors.accent : colors.textMuted}
                    strokeWidth={isPlaying ? 2.3 : 1.8}
                  />
                  <View style={styles.videoInfo}>
                    <Text style={[styles.videoChapter, { color: colors.textMuted }]}>
                      {index + 1}. {video.chapter}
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
                  </View>
                  <Text style={[styles.videoDuration, { color: colors.textMuted }]}>
                    {video.duration}
                  </Text>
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
  progressTouch: {
    paddingVertical: 6,
  },
  progressTrack: {
    position: 'relative',
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    justifyContent: 'center',
  },
  progressFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  progressThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    marginLeft: -4,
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
    width: 96,
    height: 54,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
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
