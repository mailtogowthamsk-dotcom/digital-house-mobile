import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import type { PostAttachment } from "../../api/posts.api";
import { PostMedia } from "./PostMedia";
import { useTheme } from "../../theme/ThemeContext";

export function PostAttachmentCarousel({ items, active, onRequestPlay }: {
  items: PostAttachment[];
  active: boolean;
  onRequestPlay?: () => void;
}) {
  const focused = useIsFocused();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [scrolling, setScrolling] = useState(false);
  const initialOffset = useRef(0);
  const selected = Math.min(index, items.length - 1);
  const height = Math.round(Math.min(420, width));
  const settled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / width))));
    setScrolling(false);
  };

  return (
    <View style={styles.wrap}>
      <View onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (nextWidth !== width) {
          initialOffset.current = selected * nextWidth;
          setWidth(nextWidth);
        }
      }} style={styles.stage}>
        {width > 0 ? (
          <ScrollView key={width} horizontal pagingEnabled nestedScrollEnabled directionalLockEnabled showsHorizontalScrollIndicator={false}
            contentOffset={{ x: initialOffset.current, y: 0 }}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => setScrolling(true)}
            onScrollEndDrag={settled}
            onMomentumScrollBegin={() => setScrolling(true)}
            onMomentumScrollEnd={settled}>
            {items.map((item, position) => (
              <View key={item.url} style={{ width, height }}>
                <PostMedia
                  mediaUrl={item.url}
                  mediaType={item.mediaType}
                  thumbnailUrl={item.thumbnailUrl}
                  videoDuration={item.videoDuration}
                  height={height}
                  fullWidthImage
                  cornerRadius={0}
                  isActive={active && focused && position === selected && !scrolling}
                  onRequestPlay={onRequestPlay}
                />
              </View>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.counter} pointerEvents="none">
          <Text style={styles.counterText} accessibilityLabel={`Attachment ${selected + 1} of ${items.length}`}>
            {selected + 1}/{items.length}
          </Text>
        </View>
      </View>
      <View style={styles.pagination} pointerEvents="none" accessible={false}>
        {items.map((item, position) => (
          <View key={item.url} style={[
            styles.dot,
            { backgroundColor: position === selected ? colors.primary : colors.textMuted },
            position !== selected && styles.inactiveDot
          ]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  stage: { width: "100%", overflow: "hidden" },
  pagination: { flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  inactiveDot: { opacity: 0.45 },
  counter: { position: "absolute", right: 10, top: 10, backgroundColor: "rgba(0,0,0,0.66)", borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 },
  counterText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" }
});
