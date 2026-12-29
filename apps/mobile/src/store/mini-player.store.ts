import { createVideoPlayer, type VideoPlayer, type VideoSource } from 'expo-video';
import { create } from 'zustand';

/**
 * Creates a brand-new, completely independent VideoPlayer instance configured
 * for fast YouTube-style startup and keyframe seeking.
 */
export function createIndependentVideoPlayer(
  initialSource: VideoSource = null,
): VideoPlayer {
  const player = createVideoPlayer(initialSource);
  player.loop = false;
  player.preservesPitch = true;
  player.timeUpdateEventInterval = 0.2;
  player.seekTolerance = { toleranceBefore: 3, toleranceAfter: 3 };
  // IMPORTANT: Keep scrubbingModeEnabled=false during normal playback;
  // ExoPlayer suppresses playback whenever scrubbingModeEnabled is true.
  player.scrubbingModeOptions = { scrubbingModeEnabled: false };
  player.bufferOptions = {
    minBufferForPlayback: 0.25,
    preferredForwardBufferDuration: 15,
    prioritizeTimeOverSizeThreshold: true,
    waitsToMinimizeStalling: false,
  };
  return player;
}

/**
 * Safely stops and releases an independent VideoPlayer instance so audio,
 * hardware decoders, and network streams never bleed across videos.
 */
export function releaseVideoPlayer(player: VideoPlayer | null | undefined): void {
  if (!player) return;
  try {
    player.scrubbingModeOptions = { scrubbingModeEnabled: false };
    player.pause();
  } catch {
    // Ignore if already released
  }
  try {
    player.release();
  } catch {
    // Ignore if already released
  }
}

/**
 * Pauses immediately and releases on the next animation frame so mounted
 * VideoView / useEvent listeners always unmount before native release().
 */
export function releasePlayerSafely(player: VideoPlayer | null | undefined): void {
  if (!player) return;
  try {
    player.scrubbingModeOptions = { scrubbingModeEnabled: false };
    player.pause();
  } catch {
    // Ignore if already released
  }
  requestAnimationFrame(() => {
    releaseVideoPlayer(player);
  });
}

export interface MiniPlayerSession {
  courseId: string;
  videoId: string;
  title: string;
  courseTitle: string;
  thumbnailUrl?: string;
  videoUrl: VideoSource;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isLive?: boolean;
}

interface MiniPlayerState {
  session: MiniPlayerSession | null;
  miniPlayer: VideoPlayer | null;
  openMiniPlayer: (session: MiniPlayerSession, player: VideoPlayer) => void;
  clearMiniPlayerSession: (keepPlayer?: VideoPlayer) => void;
  setPlaying: (isPlaying: boolean) => void;
  setProgress: (currentTime: number, duration: number) => void;
  closeMiniPlayer: () => void;
}

export const useMiniPlayerStore = create<MiniPlayerState>((set, get) => ({
  session: null,
  miniPlayer: null,
  openMiniPlayer: (session, player) => {
    const prev = get().miniPlayer;
    if (prev && prev !== player) {
      releasePlayerSafely(prev);
    }
    set({ session, miniPlayer: player });
  },
  clearMiniPlayerSession: (keepPlayer) => {
    const prev = get().miniPlayer;
    set({ session: null, miniPlayer: null });
    if (prev && prev !== keepPlayer) {
      releasePlayerSafely(prev);
    }
  },
  setPlaying: (isPlaying) =>
    set((state) =>
      state.session ? { session: { ...state.session, isPlaying } } : state,
    ),
  setProgress: (currentTime, duration) =>
    set((state) =>
      state.session
        ? { session: { ...state.session, currentTime, duration } }
        : state,
    ),
  closeMiniPlayer: () => {
    const prev = get().miniPlayer;
    set({ session: null, miniPlayer: null });
    if (prev) {
      releasePlayerSafely(prev);
    }
  },
}));

/** Read-only peek safe inside React 19 StrictMode useState initializers. */
export function peekParkedMiniPlayer(videoId: string): VideoPlayer | null {
  const { session, miniPlayer } = useMiniPlayerStore.getState();
  if (!session || !miniPlayer || session.videoId !== videoId) {
    return null;
  }
  return miniPlayer;
}

export function getParkedMiniVideoId(): string | null {
  return useMiniPlayerStore.getState().session?.videoId ?? null;
}

export function destroyParkedMiniPlayer(): void {
  useMiniPlayerStore.getState().closeMiniPlayer();
}
