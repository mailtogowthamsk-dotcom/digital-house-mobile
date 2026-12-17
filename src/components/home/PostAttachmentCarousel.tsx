import React, { useCallback, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useReducedMotion } from "react-native-reanimated";
import type { PostAttachment } from "../../api/posts.api";
import { PostMedia } from "./PostMedia";
import { useTheme } from "../../theme/ThemeContext";
import { useMediaTap, type MediaDoubleTap } from "../media/useMediaTap";

export function PostAttachmentCarousel({ items, active, onRequestPlay, onDoubleTapLike, onMediaLayout }: {
  items: PostAttachment[];
  active: boolean;
  onRequestPlay?: () => void;
  onDoubleTapLike?: MediaDoubleTap;
  onMediaLayout?: (event: LayoutChangeEvent) => void;
}) {
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [scrolling, setScrolling] = useState(false);
  const [initialOffset, setInitialOffset] = useState({ x: 0, y: 0 });
  const scrollX = useRef(new Animated.Value(0)).current;
  const selected = Math.max(0, Math.min(index, items.length - 1));
  const height = Math.round(Math.min(420, width));
  const hasVideo = items.some((item) => item.mediaType === "video");
  const { onTap: onPhotoTap, cancelTap: cancelPhotoTap } = useMediaTap(undefined, onDoubleTapLike);
  const onScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
    { useNativeDriver: true }
  ), [scrollX]);
  const settle = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / width))));
    setScrolling(false);
  }, [items.length, width]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    onMediaLayout?.(event);
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth <= 0 || nextWidth === width) return;
    const x = selected * nextWidth;
    setInitialOffset({ x, y: 0 });
    scrollX.setValue(x);
    setScrolling(false);
    setWidth(nextWidth);
  }, [onMediaLayout, scrollX, selected, width]);

  const pauseForScroll = useCallback(() => {
    cancelPhotoTap();
    if (hasVideo) setScrolling(true);
  }, [cancelPhotoTap, hasVideo]);

  const onScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // iOS skips momentum events when a drag ends already aligned with a page.
    if (Platform.OS !== "ios") return;
    const { contentOffset, targetContentOffset, velocity } = event.nativeEvent;
    const target = targetContentOffset?.x ?? Math.round(contentOffset.x / width) * width;
    if (Math.abs(contentOffset.x - target) < 1 && Math.abs(velocity?.x ?? 0) < 0.05) {
      settle(event);
    }
  }, [settle, width]);

  return (
    <View style={styles.wrap}>
      <View onLayout={onLayout} style={styles.stage}>
        {width > 0 ? (
          <Animated.ScrollView
            key={width}
            horizontal
            nestedScrollEnabled
            directionalLockEnabled
            showsHorizontalScrollIndicator={false}
            removeClippedSubviews={false}
            snapToInterval={width}
            disableIntervalMomentum
            decelerationRate="fast"
            contentOffset={initialOffset}
            scrollEventThrottle={16}
            onScroll={onScroll}
            onScrollBeginDrag={pauseForScroll}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollBegin={pauseForScroll}
            onMomentumScrollEnd={settle}
          >
            {items.map((item, position) => {
              const photoScale = !reduceMotion && item.mediaType === "image"
                ? scrollX.interpolate({
                    inputRange: [(position - 1) * width, position * width, (position + 1) * width],
                    outputRange: [1.045, 1, 1.045],
                    extrapolate: "clamp"
                  })
                : undefined;
              return (
                <View key={`${position}:${item.url}`} style={[styles.page, { width, height }]}>
                  <Animated.View style={photoScale ? { transform: [{ scale: photoScale }] } : undefined}>
                    <PostMedia
                      mediaUrl={item.url}
                      mediaType={item.mediaType}
                      thumbnailUrl={item.thumbnailUrl}
                      videoDuration={item.videoDuration}
                      height={height}
                      fullWidthImage
                      cornerRadius={0}
                      isActive={item.mediaType === "video" && active && focused && position === selected && !scrolling}
                      onRequestPlay={onRequestPlay}
                      onDoubleTapLike={item.mediaType === "video" ? onDoubleTapLike : undefined}
                    />
                  </Animated.View>
                  {item.mediaType === "image" && onDoubleTapLike ? (
                    <Pressable style={StyleSheet.absoluteFill} onPress={onPhotoTap} accessible={false} />
                  ) : null}
                </View>
              );
            })}
          </Animated.ScrollView>
        ) : null}
        <View style={styles.counter} pointerEvents="none">
          <Text style={styles.counterText} accessibilityLabel={`Attachment ${selected + 1} of ${items.length}`}>
            {selected + 1}/{items.length}
          </Text>
        </View>
      </View>
      <View style={styles.pagination} pointerEvents="none" accessible={false}>
        {items.map((item, position) => {
          const progress = width > 0 && !reduceMotion
            ? scrollX.interpolate({
                inputRange: [(position - 1) * width, position * width, (position + 1) * width],
                outputRange: [0, 1, 0],
                extrapolate: "clamp"
              })
            : Number(position === selected);
          return (
            <View key={`${position}:${item.url}`} style={[styles.dot, { backgroundColor: colors.border }]}>
              <Animated.View style={[styles.activeDot, { backgroundColor: colors.primary, opacity: progress }]} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  stage: { width: "100%", overflow: "hidden" },
  page: { overflow: "hidden" },
  pagination: { flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  activeDot: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 3 },
  counter: { position: "absolute", right: 10, top: 10, backgroundColor: "rgba(0,0,0,0.66)", borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 },
  counterText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" }
});
