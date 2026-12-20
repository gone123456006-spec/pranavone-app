import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

const BAR_CONFIG = [
  { min: 10, max: 30, duration: 420, delay: 0 },
  { min: 14, max: 48, duration: 350, delay: 60 },
  { min: 12, max: 62, duration: 300, delay: 120 },
  { min: 16, max: 42, duration: 380, delay: 35 },
  { min: 12, max: 66, duration: 330, delay: 95 },
  { min: 14, max: 50, duration: 360, delay: 155 },
  { min: 10, max: 34, duration: 410, delay: 80 },
  { min: 14, max: 56, duration: 340, delay: 140 },
  { min: 10, max: 28, duration: 400, delay: 45 },
] as const;

function VoiceBar({
  min,
  max,
  duration,
  delay,
  active,
  playbackRate,
}: {
  min: number;
  max: number;
  duration: number;
  delay: number;
  active: boolean;
  playbackRate: number;
}) {
  const height = useSharedValue(min);

  useEffect(() => {
    cancelAnimation(height);
    const safeRate = Math.max(0.5, playbackRate);
    const scaledDuration = Math.round(duration / safeRate);
    const scaledDelay = Math.round(delay / safeRate);

    if (active) {
      height.value = withDelay(
        scaledDelay,
        withRepeat(
          withTiming(max, {
            duration: scaledDuration,
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true,
        ),
      );
    } else {
      height.value = withTiming(8, {
        duration: 240,
        easing: Easing.out(Easing.quad),
      });
    }
  }, [active, delay, duration, height, max, playbackRate]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return <Animated.View style={[styles.bar, animatedStyle]} />;
}

export function VoiceWaveform({
  active,
  playbackRate = 1,
}: {
  active: boolean;
  playbackRate?: number;
}) {
  return (
    <View style={styles.row}>
      {BAR_CONFIG.map((cfg, index) => (
        <VoiceBar
          key={index}
          min={cfg.min}
          max={cfg.max}
          duration={cfg.duration}
          delay={cfg.delay}
          active={active}
          playbackRate={playbackRate}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 72,
    gap: 6,
  },
  bar: {
    width: 5,
    borderRadius: 999,
    backgroundColor: '#60A5FA',
  },
});
