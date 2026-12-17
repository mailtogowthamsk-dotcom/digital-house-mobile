import React, { useLayoutEffect, useState } from "react";
import { StyleSheet, type ColorValue } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from "react-native-reanimated";

export function useTabCrossfade(activeKey: string, enabled = true) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(1);
  const [transition, setTransition] = useState({
    activeKey,
    previousKey: null as string | null,
    enabled
  });

  if (transition.activeKey !== activeKey || transition.enabled !== enabled) {
    setTransition({
      activeKey,
      previousKey: enabled && transition.enabled && transition.activeKey !== activeKey
        ? transition.activeKey
        : null,
      enabled
    });
  }

  useLayoutEffect(() => {
    cancelAnimation(progress);
    if (reduceMotion || transition.previousKey == null) {
      progress.value = 1;
    } else {
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: 210,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System
      });
    }
    return () => cancelAnimation(progress);
  }, [progress, reduceMotion, transition]);

  return { activeKey, previousKey: transition.previousKey, progress };
}

type Props = React.PropsWithChildren<{
  paneKey: string;
  transition: ReturnType<typeof useTabCrossfade>;
  backgroundColor: ColorValue;
}>;

export function TabCrossfadePane({ paneKey, transition, backgroundColor, children }: Props) {
  const focused = paneKey === transition.activeKey;
  const backing = paneKey === transition.previousKey;
  const { progress } = transition;
  const animation = useAnimatedStyle(() => ({
    // Keep the outgoing screen opaque under the incoming screen. Fading both
    // against the window at once exposes the window through both layers.
    opacity: focused ? progress.value : backing && progress.value < 1 ? 1 : 0
  }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor, zIndex: focused ? 2 : backing ? 1 : 0 }, animation]}
      pointerEvents={focused ? "auto" : "none"}
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? "auto" : "no-hide-descendants"}
    >
      {children}
    </Animated.View>
  );
}
