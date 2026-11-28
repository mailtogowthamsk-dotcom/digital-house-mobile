import { useCallback, useState } from "react";
import { Platform, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardWindowOverlap } from "./useKeyboardHeight";

/** Phone < 768 | Tablet split 768–1023 | Desktop split 1024+ */
const TABLET_MIN = 768;
const DESKTOP_MIN = 1024;

export function useChatLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [viewportHeight, setViewportHeight] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportHeight(event.nativeEvent.layout.height);
  }, []);
  const { keyboardVisible, overlap: chatKeyboardInset } = useKeyboardWindowOverlap(
    width,
    viewportHeight || height
  );

  const isPhone = width < TABLET_MIN;
  const isTablet = width >= TABLET_MIN && width < DESKTOP_MIN;
  const isDesktop = width >= DESKTOP_MIN;
  const isSplit = width >= TABLET_MIN;

  const sidebarWidth = Math.round(Math.min(Math.max(width * 0.34, 280), isDesktop ? 420 : 380));
  const bubbleMaxWidth = Math.min(width * (isPhone ? 0.78 : 0.68), 440);
  const horizontalPadding = isPhone ? 10 : 14;
  const fontSize = width < 360 ? 12 : 13;
  const titleSize = isPhone ? 16 : 17;

  const composerPaddingBottom = keyboardVisible
    ? 8
    : Math.max(insets.bottom, Platform.OS === "ios" ? 8 : 6);

  return {
    width,
    height,
    onLayout: Platform.OS === "android" ? onLayout : undefined,
    insets,
    keyboardVisible,
    isPhone,
    isTablet,
    isDesktop,
    isSplit,
    sidebarWidth,
    bubbleMaxWidth,
    horizontalPadding,
    fontSize,
    titleSize,
    chatKeyboardInset,
    composerPaddingBottom
  };
}
