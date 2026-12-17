import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View, type ModalProps, type PressableProps } from "react-native";
import { BlurView } from "expo-blur";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const SPRING = { damping: 22, stiffness: 260, mass: 1, overshootClamping: true, reduceMotion: ReduceMotion.System };
const EXIT_TIMING = { duration: 170, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.System };
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export const PopupSurfacePressable = AnimatedPressable;

export function PopupWindow({ statusBarTranslucent, navigationBarTranslucent, ...props }: ModalProps) {
  const drawUnderNavigationBar = navigationBarTranslucent ?? Platform.OS === "android";
  return (
    <Modal
      {...props}
      transparent
      navigationBarTranslucent={drawUnderNavigationBar}
      statusBarTranslucent={drawUnderNavigationBar || statusBarTranslucent}
    />
  );
}

export function useAnimatedPopup(visible: boolean, anchor: "center" | "bottom" = "center") {
  const reduceMotion = useReducedMotion();
  const motion = useSharedValue(0);
  const opacity = useSharedValue(0);
  const dim = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const phase = useRef<"closed" | "open" | "closing">("closed");
  const token = useRef(0);
  const closeAction = useRef<(() => void) | undefined>(undefined);

  const complete = useCallback((sequence: number, opening: boolean) => {
    if (token.current !== sequence) return;
    if (opening) {
      setEntered(true);
      return;
    }
    phase.current = "closed";
    setMounted(false);
    setClosing(false);
    const action = closeAction.current;
    closeAction.current = undefined;
    action?.();
  }, []);

  const dismiss = useCallback((action?: () => void) => {
    if (phase.current !== "open") return;
    phase.current = "closing";
    closeAction.current = action;
    const sequence = ++token.current;
    setClosing(true);
    motion.value = withTiming(0, EXIT_TIMING);
    dim.value = withTiming(0, EXIT_TIMING);
    opacity.value = withTiming(0, EXIT_TIMING, (finished) => {
      if (finished) scheduleOnRN(complete, sequence, false);
    });
  }, [complete, dim, motion, opacity]);

  useLayoutEffect(() => {
    if (!visible) {
      closeAction.current = undefined;
      dismiss();
      return;
    }
    phase.current = "open";
    closeAction.current = undefined;
    const sequence = ++token.current;
    setMounted(true);
    setClosing(false);
    setEntered(false);
    opacity.value = withTiming(1, { duration: 190, reduceMotion: ReduceMotion.System }, (finished) => {
      if (finished) scheduleOnRN(complete, sequence, true);
    });
    dim.value = withTiming(1, { duration: 220, reduceMotion: ReduceMotion.System });
    motion.value = withSpring(1, SPRING);
  }, [complete, dim, dismiss, motion, opacity, visible]);

  useLayoutEffect(() => () => {
    token.current += 1;
    phase.current = "closed";
    closeAction.current = undefined;
    cancelAnimation(motion);
    cancelAnimation(opacity);
    cancelAnimation(dim);
  }, [dim, motion, opacity]);

  const surfaceStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transformOrigin: anchor === "bottom" ? "center bottom" : "center",
    transform: [
      { translateY: reduceMotion ? 0 : 18 * (1 - motion.value) },
      { scale: reduceMotion ? 1 : 0.92 + 0.08 * motion.value }
    ]
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  return { mounted, closing, entered: visible && entered, dismiss, surfaceStyle, backdropStyle };
}

type PopupProps = Omit<ModalProps, "animationType" | "transparent"> & {
  popup: ReturnType<typeof useAnimatedPopup>;
  backdropColor?: string;
  blur?: boolean;
};

export function AnimatedPopup({ popup, visible, children, backdropColor = "rgba(16,27,24,0.36)", blur, ...props }: PopupProps) {
  const previousContent = useRef<React.ReactNode>(null);
  useLayoutEffect(() => {
    if (visible) previousContent.current = children;
    else if (!popup.mounted) previousContent.current = null;
  }, [children, popup.mounted, visible]);

  if (!popup.mounted && !visible) return null;

  return (
    <PopupWindow {...props} visible animationType="none">
      <View style={styles.container} pointerEvents={popup.closing || !visible ? "none" : "auto"}>
        <Animated.View style={[StyleSheet.absoluteFill, popup.backdropStyle]} pointerEvents="none">
          {blur && Platform.OS === "ios" ? (
            <BlurView intensity={12} style={StyleSheet.absoluteFill} />
          ) : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }]} />
        </Animated.View>
        {visible ? children : previousContent.current}
      </View>
    </PopupWindow>
  );
}

export function PopupAction({ style, onPressIn, onPressOut, disabled, ...props }: PressableProps) {
  const pressed = useSharedValue(0);
  const [pressedForStyle, setPressedForStyle] = useState(false);
  const reduceMotion = useReducedMotion();
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion || disabled ? 1 : 1 - 0.025 * pressed.value }]
  }));
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      style={[typeof style === "function" ? style({ pressed: pressedForStyle }) : style, pressStyle]}
      onPressIn={(event) => {
        if (typeof style === "function") setPressedForStyle(true);
        pressed.value = withTiming(1, { duration: 90, reduceMotion: ReduceMotion.System });
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (typeof style === "function") setPressedForStyle(false);
        pressed.value = withTiming(0, { duration: 125, reduceMotion: ReduceMotion.System });
        onPressOut?.(event);
      }}
    />
  );
}

const styles = StyleSheet.create({ container: { flex: 1 } });
