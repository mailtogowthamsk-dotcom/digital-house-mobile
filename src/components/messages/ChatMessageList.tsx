import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  forwardRef,
  useImperativeHandle,
  useState
} from "react";
import {
  FlatList,
  StyleSheet,
  View,
  ActivityIndicator,
  type ListRenderItem,
  type NativeSyntheticEvent,
  type NativeScrollEvent
} from "react-native";
import type { MessageItem } from "../../api/messages.api";
import { buildChatListRows, type ChatListRow } from "../../utils/messageDateGroups";
import { ChatMessageBubble } from "./ChatMessageBubble";
import { ChatDateSeparator } from "./ChatDateSeparator";
import { ChatScrollFab } from "./ChatScrollFab";
import { ChatTypingIndicator } from "./ChatTypingIndicator";
import { chatLayoutDebugEnabled, isolateChatListAnchor, logChatLayout } from "../../utils/chatLayoutDiagnostics";

const MAINTAIN_VISIBLE_POSITION = { minIndexForVisible: 1, autoscrollToTopThreshold: 96 };
const GROUP_WINDOW_MS = 3 * 60 * 1000;

function sameSenderCluster(a: MessageItem | null, b: MessageItem | null): boolean {
  if (!a || !b || a.senderId !== b.senderId) return false;
  const ta = new Date(a.createdAt).getTime();
  const tb = new Date(b.createdAt).getTime();
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.abs(tb - ta) < GROUP_WINDOW_MS;
}

function messageFromRow(row: ChatListRow | undefined): MessageItem | null {
  return row?.kind === "message" ? row.message : null;
}

export type ChatMessageListHandle = {
  scrollToBottom: (animated?: boolean) => void;
  shouldAutoScroll: () => boolean;
};

type Props = {
  messages: MessageItem[];
  meId: number | null;
  bubbleMaxWidth: number;
  fontSize: number;
  horizontalPadding: number;
  otherAvatarUri?: string | null;
  colors: {
    primary: string;
    text: string;
    surfaceElevated: string;
    border: string;
    textMuted: string;
    white: string;
  };
  peerTyping?: boolean;
  loadingOlder?: boolean;
  /** Fired when the user scrolls near the top (older history). */
  onLoadOlder?: () => void;
  onAutoScrollChange?: (enabled: boolean) => void;
  onSharedPostPress?: (postId: number) => void;
  onSharedStoryPress?: (storyId: number) => void;
  onDeleteMessage?: (item: MessageItem) => void;
};

const ChatMessageListInner = forwardRef<ChatMessageListHandle, Props>(function ChatMessageList(
  {
    messages,
    meId,
    bubbleMaxWidth,
    fontSize,
    horizontalPadding,
    otherAvatarUri,
    colors,
    peerTyping = false,
    loadingOlder = false,
    onLoadOlder,
    onAutoScrollChange,
    onSharedPostPress,
    onSharedStoryPress,
    onDeleteMessage
  },
  ref
) {
  const listRef = useRef<FlatList<ChatListRow>>(null);
  const autoScrollRef = useRef(true);
  const scrollFrame = useRef<number | null>(null);
  const gesture = useRef<"idle" | "dragging" | "released" | "momentum">("idle");
  const scrollMetrics = useRef({ offset: 0, viewportHeight: 0, contentHeight: 0 });
  const lastScrollLog = useRef(0);
  const [showScrollFab, setShowScrollFab] = useState(false);
  const loadOlderLockRef = useRef(false);
  const onLoadOlderRef = useRef(onLoadOlder);
  onLoadOlderRef.current = onLoadOlder;
  const loadingOlderRef = useRef(loadingOlder);
  loadingOlderRef.current = loadingOlder;

  const rows = useMemo(() => buildChatListRows(messages).reverse(), [messages]);

  const scrollToBottom = useCallback((animated = true) => {
    if (rows.length === 0) return;
    gesture.current = "idle";
    if (scrollFrame.current != null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      listRef.current?.scrollToOffset({ offset: 0, animated });
      autoScrollRef.current = true;
      setShowScrollFab(false);
      onAutoScrollChange?.(true);
    });
  }, [rows.length, onAutoScrollChange]);

  const cancelPendingScroll = useCallback(() => {
    if (scrollFrame.current != null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }, []);
  useEffect(() => cancelPendingScroll, [cancelPendingScroll]);
  useEffect(() => {
    logChatLayout("message list mounted");
    return () => logChatLayout("message list unmounted");
  }, []);

  const handleScrollBeginDrag = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    cancelPendingScroll();
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    scrollMetrics.current = {
      offset: contentOffset.y,
      viewportHeight: layoutMeasurement.height,
      contentHeight: contentSize.height
    };
    gesture.current = "dragging";
  }, [cancelPendingScroll]);
  const handleScrollEndDrag = useCallback(() => {
    if (gesture.current === "dragging") gesture.current = "released";
  }, []);
  const handleMomentumBegin = useCallback(() => {
    if (gesture.current === "released") gesture.current = "momentum";
  }, []);
  const handleMomentumEnd = useCallback(() => {
    if (gesture.current !== "dragging") gesture.current = "idle";
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      scrollToBottom,
      shouldAutoScroll: () => autoScrollRef.current
    }),
    [scrollToBottom]
  );

  const maybeLoadOlder = useCallback((offsetY: number) => {
    if (offsetY > 72) {
      loadOlderLockRef.current = false;
      return;
    }
    if (loadingOlderRef.current || loadOlderLockRef.current) return;
    if (!onLoadOlderRef.current) return;
    loadOlderLockRef.current = true;
    logChatLayout("older history requested", { distanceFromOlderEdge: offsetY });
    onLoadOlderRef.current();
  }, []);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const previous = scrollMetrics.current;
      const resized = previous.viewportHeight > 0 && previous.viewportHeight !== layoutMeasurement.height;
      const contentResized = previous.contentHeight !== contentSize.height;
      scrollMetrics.current = {
        offset: contentOffset.y,
        viewportHeight: layoutMeasurement.height,
        contentHeight: contentSize.height
      };
      if (chatLayoutDebugEnabled && (resized || Date.now() - lastScrollLog.current >= 150)) {
        lastScrollLog.current = Date.now();
        logChatLayout("list scroll", {
          offset: contentOffset.y,
          viewportHeight: layoutMeasurement.height,
          contentHeight: contentSize.height,
          gesture: gesture.current
        });
      }
      if (resized && gesture.current !== "dragging") gesture.current = "idle";
      const nearBottom = contentOffset.y < 96;
      if (autoScrollRef.current !== nearBottom) {
        autoScrollRef.current = nearBottom;
        onAutoScrollChange?.(nearBottom);
      }
      setShowScrollFab(!nearBottom && messages.length > 0);
      const distanceFromOlderEdge = contentSize.height - layoutMeasurement.height - contentOffset.y;
      if (distanceFromOlderEdge > 72) loadOlderLockRef.current = false;
      if (
        !resized &&
        !contentResized &&
        (gesture.current === "dragging" || gesture.current === "momentum") &&
        contentOffset.y > previous.offset
      ) {
        maybeLoadOlder(distanceFromOlderEdge);
      }
    },
    [messages.length, onAutoScrollChange, maybeLoadOlder]
  );

  useEffect(() => {
    if (!loadingOlder) {
      // Allow another top-edge trigger after the previous page finishes.
      loadOlderLockRef.current = false;
    }
  }, [loadingOlder]);

  const renderItem: ListRenderItem<ChatListRow> = useCallback(
    ({ item, index }) => {
      if (item.kind === "date") {
        return (
          <ChatDateSeparator
            label={item.label}
            textColor={colors.textMuted}
            pillColor={colors.surfaceElevated}
          />
        );
      }
      const msg = item.message;
      const mine = meId != null && msg.senderId === meId;
      const prev = messageFromRow(rows[index + 1]);
      const next = messageFromRow(rows[index - 1]);
      const groupedTop = sameSenderCluster(prev, msg);
      const groupedBottom = sameSenderCluster(msg, next);
      return (
        <ChatMessageBubble
          item={msg}
          mine={mine}
          maxWidth={bubbleMaxWidth}
          fontSize={fontSize}
          colors={colors}
          otherAvatarUri={otherAvatarUri}
          showAvatar={!mine && !groupedBottom}
          groupedTop={groupedTop}
          groupedBottom={groupedBottom}
          onSharedPostPress={onSharedPostPress}
          onSharedStoryPress={onSharedStoryPress}
          onDelete={onDeleteMessage}
        />
      );
    },
    [
      meId,
      bubbleMaxWidth,
      fontSize,
      colors,
      otherAvatarUri,
      onSharedPostPress,
      onSharedStoryPress,
      onDeleteMessage,
      rows
    ]
  );

  const keyExtractor = useCallback((item: ChatListRow) => item.id, []);

  const olderFooter = loadingOlder ? (
    <View style={styles.olderSpinner}>
      <ActivityIndicator color={colors.primary} />
    </View>
  ) : (
    <View style={styles.olderSpacer} />
  );

  const typingHeader = (
    <ChatTypingIndicator
      visible={peerTyping}
      avatarUri={otherAvatarUri}
      bubbleColor={colors.surfaceElevated}
      placeholderColor={colors.surfaceElevated}
      mutedColor={colors.textMuted}
    />
  );

  return (
    <View style={styles.wrap}>
      <FlatList
        ref={listRef}
        style={styles.list}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: 8
          },
          rows.length === 0 && styles.contentEmpty
        ]}
        data={rows}
        inverted
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={typingHeader}
        ListFooterComponent={olderFooter}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollBegin={handleMomentumBegin}
        onMomentumScrollEnd={handleMomentumEnd}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={false}
        initialNumToRender={20}
        maxToRenderPerBatch={14}
        windowSize={9}
        // Keep the current message anchored when history or new messages are inserted.
        maintainVisibleContentPosition={isolateChatListAnchor ? undefined : MAINTAIN_VISIBLE_POSITION}
      />
      <ChatScrollFab
        visible={showScrollFab}
        onPress={() => scrollToBottom(true)}
        primaryColor={colors.primary}
        iconColor={colors.white}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minHeight: 0
  },
  list: {
    flex: 1,
    minHeight: 0
  },
  content: {
    flexGrow: 1,
    paddingBottom: 8
  },
  contentEmpty: {
    flex: 1,
    justifyContent: "flex-end"
  },
  olderSpinner: {
    paddingVertical: 12,
    alignItems: "center"
  },
  olderSpacer: {
    height: 4
  }
});

export const ChatMessageList = memo(ChatMessageListInner);
