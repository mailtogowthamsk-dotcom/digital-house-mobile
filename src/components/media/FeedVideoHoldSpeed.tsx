import React, { useCallback, useEffect, useRef, useState } from "react";
import { Text, StyleSheet, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";

const HOLD_DELAY_MS = 230;
const badgeIn = FadeIn.duration(120).reduceMotion(ReduceMotion.System);
const badgeOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);

export function useFeedVideoHoldSpeed(enabled: boolean, setRate: (rate: number) => void) {
  const [holding, setHolding] = useState(false);
  const width = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spedUp = useRef(false);
  const consumed = useRef(false);

  const release = useCallback(() => {
    if (timer.current != null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (spedUp.current) {
      spedUp.current = false;
      setRate(1);
      setHolding(false);
    }
  }, [setRate]);

  useEffect(() => {
    if (!enabled) release();
    return release;
  }, [enabled, release]);

  const onLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    width.current = nativeEvent.layout.width;
  }, []);

  const onPressIn = useCallback(({ nativeEvent }: GestureResponderEvent) => {
    release();
    consumed.current = false;
    if (!enabled || width.current <= 0 || nativeEvent.locationX < width.current / 2) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      spedUp.current = true;
      consumed.current = true;
      setRate(2);
      setHolding(true);
    }, HOLD_DELAY_MS);
  }, [enabled, release, setRate]);

  const consumeHold = useCallback(() => {
    if (!consumed.current) return false;
    consumed.current = false;
    return true;
  }, []);

  return { holding, onLayout, onPressIn, onPressOut: release, consumeHold };
}

export function FeedVideoSpeedBadge() {
  return (
    <Animated.View
      entering={badgeIn}
      exiting={badgeOut}
      style={styles.position}
      pointerEvents="none"
      accessible={false}
    >
      <Text style={styles.badge}>2× speed</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 12,
    alignItems: "center",
    zIndex: 7
  },
  badge: {
    color: "#FFFFFF",
    backgroundColor: "rgba(15,23,42,0.72)",
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
    fontSize: 12,
    fontWeight: "600",
    overflow: "hidden"
  }
});
