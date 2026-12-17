import React, { useCallback, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

export const FEED_PROGRESS_INTERVAL_MS = 250;

export function useFeedVideoProgress() {
  const progress = useSharedValue(-1);
  const lastPosition = useRef<number | null>(null);

  const updateProgress = useCallback((position: number, duration: number) => {
    if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return;
    const next = Math.max(0, Math.min(1, position / duration));
    const previous = lastPosition.current;
    lastPosition.current = position;
    if (previous == null || position < previous - 0.1) {
      // A new source or loop begins immediately at its actual position.
      progress.value = next;
    } else if (position > previous) {
      progress.value = withTiming(next, {
        duration: 200,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.System
      });
    }
  }, [progress]);

  const resetProgress = useCallback(() => {
    lastPosition.current = null;
    progress.value = -1;
  }, [progress]);

  return { progress, updateProgress, resetProgress };
}

export function FeedVideoProgress({ progress }: { progress: SharedValue<number> }) {
  const visibility = useAnimatedStyle(() => ({ opacity: progress.value < 0 ? 0 : 1 }));
  const fill = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(0, progress.value) }]
  }));

  return (
    <Animated.View
      style={[styles.track, visibility]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.trackBackground} />
      <Animated.View style={[styles.fill, fill]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    zIndex: 6
  },
  trackBackground: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(255,255,255,0.28)" },
  fill: { ...StyleSheet.absoluteFill, backgroundColor: "#FFFFFF", transformOrigin: "left center" }
});
