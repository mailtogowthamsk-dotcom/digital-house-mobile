import { useCallback, useEffect, useRef } from "react";
import type { GestureResponderEvent } from "react-native";

export type MediaDoubleTap = (x: number, y: number) => void;

const DOUBLE_TAP_MS = 280;

export function useMediaTap(onSingleTap?: () => void, onDoubleTap?: MediaDoubleTap) {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelTap = useCallback(() => {
    if (pending.current != null) clearTimeout(pending.current);
    pending.current = null;
  }, []);

  useEffect(() => cancelTap, [cancelTap]);

  const onTap = useCallback((event: GestureResponderEvent) => {
    if (!onDoubleTap) {
      onSingleTap?.();
      return;
    }
    if (pending.current != null) {
      cancelTap();
      onDoubleTap(event.nativeEvent.locationX, event.nativeEvent.locationY);
      return;
    }
    pending.current = setTimeout(() => {
      pending.current = null;
      onSingleTap?.();
    }, DOUBLE_TAP_MS);
  }, [cancelTap, onDoubleTap, onSingleTap]);

  return { onTap, cancelTap };
}
