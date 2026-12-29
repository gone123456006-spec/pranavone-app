import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { type VideoPlayer, VideoView } from 'expo-video';
import { Pause, Play, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type MiniPlayerSession,
  useMiniPlayerStore,
} from '@/store/mini-player.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#0A66C2';
const TEAL = '#1E6B7B';

const AUTH_ROUTES = new Set(['/', '/login', '/otp', '/create-profile']);

export function MiniPlayer() {
  const pathname = usePathname();
  const session = useMiniPlayerStore((s) => s.session);
  const player = useMiniPlayerStore((s) => s.miniPlayer);
  const isHiddenRoute = pathname === '/course/watch' || AUTH_ROUTES.has(pathname);

  if (!session || !player || isHiddenRoute) return null;

  return (
    <MiniPlayerInner
      session={session}
      player={player}
      pathname={pathname}
    />
  );
}

function MiniPlayerInner({
  session,
  player,
  pathname,
}: {
  session: MiniPlayerSession;
  player: VideoPlayer;
  pathname: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const setPlaying = useMiniPlayerStore((s) => s.setPlaying);
  const closeMiniPlayer = useMiniPlayerStore((s) => s.closeMiniPlayer);

  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  });
  const [optimisticPlaying, setOptimisticPlaying] = useState(player.playing);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const enterAnim = useRef(new Animated.Value(0)).current;
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const lastFrameRef = useRef(Date.now());

  useEffect(() => {
    setOptimisticPlaying(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    const initialSession = useMiniPlayerStore.getState().session;
    const initialDur =
      player.duration > 0 ? player.duration : initialSession?.duration ?? 0;
    const initialTime =
      player.currentTime > 0
        ? player.currentTime
        : initialSession?.currentTime ?? 0;
    durationRef.current = initialDur;
    currentTimeRef.current = initialTime;
    progressAnim.setValue(
      initialDur > 0 ? Math.max(0, Math.min(1, initialTime / initialDur)) : 0,
    );

    if (initialSession?.isPlaying && !player.playing) {
      try {
        player.play();
      } catch {
        // Ignore if player cannot resume immediately
      }
    }

    enterAnim.setValue(0);
    Animated.spring(enterAnim, {
      toValue: 1,
      useNativeDriver: true,
      damping: 22,
      stiffness: 260,
      mass: 0.8,
    }).start();

    const timeSub = player.addListener('timeUpdate', (payload) => {
      if (player.duration > 0) {
        durationRef.current = player.duration;
      }
      if (Math.abs(payload.currentTime - currentTimeRef.current) > 0.5) {
        currentTimeRef.current = payload.currentTime;
        if (durationRef.current > 0) {
          progressAnim.setValue(
            Math.max(0, Math.min(1, payload.currentTime / durationRef.current)),
          );
        }
      }
    });

    return () => timeSub.remove();
  }, [enterAnim, player, progressAnim, session.videoId]);

  useEffect(() => {
    if (!optimisticPlaying) return;
    let rafId = 0;
    lastFrameRef.current = Date.now();

    const tick = () => {
      const now = Date.now();
      const dt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;
      const dur = durationRef.current > 0 ? durationRef.current : player.duration;
      if (dur > 0) {
        durationRef.current = dur;
        const rate = player.playbackRate || 1;
        currentTimeRef.current = Math.min(dur, currentTimeRef.current + dt * rate);
        progressAnim.setValue(
          Math.max(0, Math.min(1, currentTimeRef.current / dur)),
        );
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [optimisticPlaying, player, progressAnim]);

  const handleTogglePlay = () => {
    if (optimisticPlaying) {
      setOptimisticPlaying(false);
      player.pause();
      setPlaying(false);
    } else {
      setOptimisticPlaying(true);
      player.play();
      setPlaying(true);
    }
  };

  const handleExpand = () => {
    router.push({
      pathname: '/course/watch',
      params: {
        courseId: session.courseId,
        videoId: session.videoId,
        ...(session.isLive ? { mode: 'live' } : {}),
      },
    });
  };

  const hasBottomNav =
    pathname === '/home' || pathname === '/courses' || pathname === '/profile';
  const bottomOffset = hasBottomNav
    ? Math.max(insets.bottom, 12) + 74
    : insets.bottom;

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const translateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });

  const controlColor = isDark ? '#F1F1F1' : TEAL;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          bottom: bottomOffset,
          backgroundColor: isDark ? '#212121' : '#FFFFFF',
          borderTopColor: colors.border,
          transform: [{ translateY }],
        },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Expand ${session.title}`}
        style={styles.row}
        onPress={handleExpand}>
        <View style={styles.thumbWrap}>
          {session.thumbnailUrl ? (
            <Image
              source={{ uri: session.thumbnailUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : null}
          <VideoView
            style={styles.thumbVideo}
            player={player}
            contentFit="cover"
            nativeControls={false}
          />
          {session.isLive ? (
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>LIVE</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.textWrap}>
          <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
            {session.title}
          </Text>
          <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textSecondary }]}>
            {session.courseTitle}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={optimisticPlaying ? 'Pause mini player' : 'Play mini player'}
          hitSlop={8}
          android_ripple={{ color: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)', borderless: true }}
          style={styles.iconBtn}
          onPress={handleTogglePlay}>
          {optimisticPlaying ? (
            <Pause size={22} color={controlColor} fill={controlColor} />
          ) : (
            <Play size={22} color={controlColor} fill={controlColor} />
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close mini player"
          hitSlop={8}
          android_ripple={{ color: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)', borderless: true }}
          style={styles.iconBtn}
          onPress={closeMiniPlayer}>
          <X size={22} color={controlColor} />
        </Pressable>
      </Pressable>

      <View style={[styles.progressTrack, { backgroundColor: colors.chip }]}>
        {session.isLive ? (
          <View style={[styles.progressFill, { backgroundColor: '#DC2626', width: '100%' }]} />
        ) : (
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: isDark ? '#3EA6FF' : BLUE, width: progressWidth },
            ]}
          />
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 16,
    zIndex: 50,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    paddingRight: 10,
    gap: 10,
  },
  thumbWrap: {
    width: 106,
    height: 60,
    backgroundColor: '#111827',
  },
  thumbVideo: {
    width: '100%',
    height: '100%',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },
  subtitle: {
    fontSize: 12.5,
    color: '#6B7280',
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3.5,
    backgroundColor: '#E5E7EB',
  },
  progressFill: {
    height: '100%',
    backgroundColor: BLUE,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  liveBadge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DC2626',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
  },
  liveBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
