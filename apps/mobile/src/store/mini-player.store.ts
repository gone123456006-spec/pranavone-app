import { createVideoPlayer, type VideoPlayer, type VideoSource } from 'expo-video';
import { create } from 'zustand';

let sharedPlayer: VideoPlayer | null = null;
let loadedVideoId: string | null = null;

export function getSharedVideoPlayer(): VideoPlayer {
  if (!sharedPlayer) {
    sharedPlayer = createVideoPlayer(null);
    sharedPlayer.loop = false;
    sharedPlayer.preservesPitch = true;
    sharedPlayer.timeUpdateEventInterval = 0.25;
    sharedPlayer.seekTolerance = { toleranceBefore: 0.5, toleranceAfter: 0.5 };
    sharedPlayer.scrubbingModeOptions = { scrubbingModeEnabled: true };
    sharedPlayer.bufferOptions = {
      minBufferForPlayback: 0.5,
      preferredForwardBufferDuration: 6,
      waitsToMinimizeStalling: false,
    };
  }
  return sharedPlayer;
}

export function getLoadedVideoId(): string | null {
  return loadedVideoId;
}

export function setLoadedVideoId(videoId: string | null): void {
  loadedVideoId = videoId;
}

export interface MiniPlayerSession {
  courseId: string;
  videoId: string;
  title: string;
  courseTitle: string;
  videoUrl: VideoSource;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isLive?: boolean;
}

interface MiniPlayerState {
  session: MiniPlayerSession | null;
  openMiniPlayer: (session: MiniPlayerSession) => void;
  setPlaying: (isPlaying: boolean) => void;
  setProgress: (currentTime: number, duration: number) => void;
  closeMiniPlayer: () => void;
}

export const useMiniPlayerStore = create<MiniPlayerState>((set) => ({
  session: null,
  openMiniPlayer: (session) => set({ session }),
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
  closeMiniPlayer: () => set({ session: null }),
}));
