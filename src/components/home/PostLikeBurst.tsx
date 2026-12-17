import React, { memo, useCallback, useRef } from "react";
import { StyleSheet, type LayoutChangeEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

const HEART_SIZE = 46;
const PEAK_SCALE = 1.06;
const HEART_PATH = "M23 39.5C20.6 37.6 4.5 27.6 4.5 16.7C4.5 10.9 8.6 7 14 7C17.8 7 21 9.4 23 12.4C25 9.4 28.2 7 32 7C37.4 7 41.5 10.9 41.5 16.7C41.5 27.6 25.4 37.6 23 39.5Z";
const POP = { duration: 145, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };
const SETTLE = { duration: 100, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System };
const EXIT_DELAY_MS = 420;
const EXIT = { duration: 380, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System };
const PRESS_SPRING = { duration: 175, dampingRatio: 1, reduceMotion: ReduceMotion.System };

export function usePostLikeBurst() {
  const reduced = useReducedMotion();
  const bounds = useRef({ width: 0, height: 0 });
  const point = useSharedValue({ x: 0, y: 0, width: 0, height: 0 });
  const scale = useSharedValue(0.4);
  const opacity = useSharedValue(0);
  const lift = useSharedValue(0);
  const likePulse = useSharedValue(1);

  const onMediaLayout = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    bounds.current = { width: layout.width, height: layout.height };
  }, []);

  const play = useCallback((x: number, y: number) => {
    const { width, height } = bounds.current;
    if (width <= 0 || height <= 0) return;
    scheduleOnUI(() => {
      "worklet";
      cancelAnimation(scale);
      cancelAnimation(opacity);
      cancelAnimation(lift);
      cancelAnimation(likePulse);
      point.value = { x, y, width, height };
      lift.value = 0;
      scale.value = reduced ? 1 : 0.4;
      opacity.value = 1;
      if (reduced) {
        likePulse.value = 1;
        opacity.value = withDelay(180, withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);
        return;
      }
      scale.value = withSequence(withTiming(PEAK_SCALE, POP), withTiming(1, SETTLE));
      opacity.value = withDelay(EXIT_DELAY_MS, withTiming(0, EXIT));
      lift.value = withDelay(EXIT_DELAY_MS, withTiming(20, EXIT));
      likePulse.value = 1;
      likePulse.value = withSequence(withSpring(1.08, PRESS_SPRING), withSpring(1, PRESS_SPRING));
    });
  }, [lift, likePulse, opacity, point, reduced, scale]);

  return { onMediaLayout, play, likePulse, point, scale, opacity, lift };
}

type BurstProps = Pick<ReturnType<typeof usePostLikeBurst>, "point" | "scale" | "opacity" | "lift">;

export const PostLikeBurst = memo(function PostLikeBurst({ point, scale, opacity, lift }: BurstProps) {
  const motion = useAnimatedStyle(() => {
    const { x, y, width, height } = point.value;
    const radius = HEART_SIZE / 2;
    const inset = radius * PEAK_SCALE;
    const centerX = width < inset * 2 ? width / 2 : Math.min(width - inset, Math.max(inset, x));
    const anchorY = Math.min(height - inset, Math.max(inset, y));
    const centerY = height < inset * 2 ? height / 2 : Math.max(inset, anchorY - lift.value);
    return {
      opacity: opacity.value,
      transform: [
        { translateX: centerX - radius },
        { translateY: centerY - radius },
        { scale: scale.value }
      ]
    };
  });

  return (
    <Animated.View
      style={[styles.heart, motion]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={HEART_SIZE} height={HEART_SIZE} viewBox="1 1 44 44">
        <Defs>
          <LinearGradient id="flagHeart" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#12A454" />
            <Stop offset="32%" stopColor="#12A454" />
            <Stop offset="32%" stopColor="#FFFFFF" />
            <Stop offset="59%" stopColor="#FFFFFF" />
            <Stop offset="59%" stopColor="#F13245" />
            <Stop offset="100%" stopColor="#F13245" />
          </LinearGradient>
          <RadialGradient id="heartSurface" cx="32%" cy="24%" rx="76%" ry="85%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.36} />
            <Stop offset="52%" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="76%" stopColor="#24131B" stopOpacity={0.08} />
            <Stop offset="100%" stopColor="#24131B" stopOpacity={0.36} />
          </RadialGradient>
        </Defs>
        <Path d={HEART_PATH} fill="url(#flagHeart)" />
        <Path
          d={HEART_PATH}
          fill="url(#heartSurface)"
          stroke="#FFFDF6"
          strokeWidth={1.5}
          strokeOpacity={0.95}
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
});

export function useLikeButtonPulse(pulse: SharedValue<number> | undefined) {
  return useAnimatedStyle(() => ({ transform: [{ scale: pulse?.value ?? 1 }] }));
}

const styles = StyleSheet.create({
  heart: { position: "absolute", top: 0, left: 0, width: HEART_SIZE, height: HEART_SIZE, zIndex: 10 }
});
