import { useCallback, useState, useSyncExternalStore } from "react";
import { Dimensions, Platform, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardWindowOverlap } from "./useKeyboardHeight";
import { chatLayoutDebugEnabled, logChatLayout } from "../utils/chatLayoutDiagnostics";

/** Phone < 768 | Tablet split 768–1023 | Desktop split 1024+ */
const TABLET_MIN = 768;
const DESKTOP_MIN = 1024;

function subscribeToWindow(listener: () => void) {
  const subscription = Dimensions.addEventListener("change", listener);
  return () => subscription.remove();
}

function getChatWindow() {
  const { width, height } = Dimensions.get("window");
  // Height changes in Android phone chat are already handled by adjustResize.
  return `${width}:${Platform.OS === "android" && width < TABLET_MIN ? 0 : height}`;
}

export function useChatLayout() {
  const [width, height] = useSyncExternalStore(subscribeToWindow, getChatWindow, getChatWindow).split(":").map(Number);
  const nativePhoneResize = Platform.OS === "android" && width < TABLET_MIN;
  const insets = useSafeAreaInsets();
  const [viewportHeight, setViewportHeight] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout;
    if (chatLayoutDebugEnabled) logChatLayout("chat viewport", { height, nativePhoneResize });
    if (!nativePhoneResize) setViewportHeight(height);
  }, [nativePhoneResize]);
  const { keyboardVisible, overlap: chatKeyboardInset } = useKeyboardWindowOverlap(
    width,
    viewportHeight || height,
    { stabilizeResize: true, enabled: !nativePhoneResize }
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
    ? 4
    : Math.max(insets.bottom, Platform.OS === "ios" ? 8 : 6);

  return {
    width,
    height,
    onLayout: Platform.OS === "android" && (!nativePhoneResize || chatLayoutDebugEnabled) ? onLayout : undefined,
    nativePhoneResize,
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
