import React, { useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle
} from "react-native";
import { useKeyboardWindowOverlap } from "../../hooks/useKeyboardHeight";

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  keyboardVerticalOffset?: number;
  /**
   * When true (default), Android pads only by leftover after adjustResize.
   * Uses the wrapper's measured height to account for any resize.
   */
  androidPad?: boolean;
};

/**
 * Screen-level keyboard avoidance for forms / composers.
 * Prefer this over raw KeyboardAvoidingView with Android behavior=undefined.
 *
 * IMPORTANT: Always keep a stable child View. Conditionally swapping
 * `children` ↔ `<View>{children}</View>` remounts TextInputs on Android
 * when the keyboard opens and immediately dismisses the keyboard.
 */
export function AppKeyboardAvoidingView({
  children,
  style,
  keyboardVerticalOffset = 0,
  androidPad = true
}: Props) {
  const { width, height } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(0);
  const { overlap } = useKeyboardWindowOverlap(width, viewportHeight || height);
  const shouldPadAndroid = androidPad && Platform.OS === "android";

  return (
    <KeyboardAvoidingView
      style={style}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
      onLayout={shouldPadAndroid
        ? (event) => setViewportHeight(event.nativeEvent.layout.height)
        : undefined}
    >
      <View style={{ flex: 1, paddingBottom: shouldPadAndroid ? overlap : 0 }}>{children}</View>
    </KeyboardAvoidingView>
  );
}
