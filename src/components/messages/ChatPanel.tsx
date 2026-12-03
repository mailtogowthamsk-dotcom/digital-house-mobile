import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, View, Text, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ChatHeader } from "./ChatHeader";
import { ChatMessageList, type ChatMessageListHandle } from "./ChatMessageList";
import { ChatComposer } from "./ChatComposer";
import { ChatShareDraftCard } from "./ChatShareDraftCard";
import { ChatMessagesSkeleton } from "./ChatSkeleton";
import type { MessageItem } from "../../api/messages.api";
import type { ChatShareDraft } from "../../navigation/chatShare";
import { logChatLayout } from "../../utils/chatLayoutDiagnostics";

type Props = {
  title: string;
  subtitle: string;
  messages: MessageItem[];
  meId: number | null;
  loading?: boolean;
  error?: string | null;
  sendError?: string | null;
  input: string;
  sending: boolean;
  onChangeText: (t: string) => void;
  onSend: () => void;
  listRef?: React.RefObject<ChatMessageListHandle | null>;
  bubbleMaxWidth: number;
  fontSize: number;
  horizontalPadding: number;
  composerPaddingBottom: number;
  chatKeyboardInset?: number;
  nativePhoneResize?: boolean;
  peerTyping?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  otherAvatarUri?: string | null;
  headerAvatarUri?: string | null;
  /** Opens the peer's profile from the chat header avatar. */
  onAvatarPress?: () => void;
  colors: {
    background: string;
    surface: string;
    border: string;
    surfaceElevated: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    primary: string;
    white: string;
    error: string;
  };
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  /** Renders inside the header, below the status bar (e.g. matrimony lock notice). */
  headerBanner?: React.ReactNode;
  /** Set to 0 when a parent SafeAreaView already applied the top inset (split inbox). */
  headerTopInset?: number;
  onSharedPostPress?: (postId: number) => void;
  onSharedStoryPress?: (storyId: number) => void;
  onDeleteMessage?: (item: MessageItem) => void;
  shareDraft?: ChatShareDraft | null;
  onDismissShareDraft?: () => void;
};

function NativeResizeComposer(props: React.ComponentProps<typeof ChatComposer>) {
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", ({ endCoordinates }) => {
      logChatLayout("keyboard shown", { height: endCoordinates.height });
      setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      logChatLayout("keyboard hidden");
      setKeyboardVisible(false);
    });
    setKeyboardVisible(Keyboard.isVisible());
    return () => { show.remove(); hide.remove(); };
  }, []);

  // The resized window meets the IME. Only the navigation-bar safe area
  // changes at the composer; the chat list receives no keyboard props.
  return <ChatComposer {...props} paddingBottom={keyboardVisible ? 4 : props.paddingBottom} />;
}

function ChatPanelComponent({
  title,
  subtitle,
  messages,
  meId,
  loading,
  error,
  sendError,
  input,
  sending,
  onChangeText,
  onSend,
  listRef: externalListRef,
  bubbleMaxWidth,
  fontSize,
  horizontalPadding,
  composerPaddingBottom,
  chatKeyboardInset = 0,
  nativePhoneResize = false,
  peerTyping = false,
  loadingOlder = false,
  onLoadOlder,
  otherAvatarUri,
  headerAvatarUri,
  onAvatarPress,
  colors,
  headerLeft,
  headerRight,
  headerBanner,
  headerTopInset,
  onSharedPostPress,
  onSharedStoryPress,
  onDeleteMessage,
  shareDraft,
  onDismissShareDraft
}: Props) {
  const internalRef = useRef<ChatMessageListHandle>(null);
  const listRef = externalListRef ?? internalRef;
  const composerMargin = nativePhoneResize ? 0 : chatKeyboardInset;
  const Composer = nativePhoneResize ? NativeResizeComposer : ChatComposer;
  useEffect(() => logChatLayout("composer margin", { bottom: composerMargin }), [composerMargin]);

  // A new object each render would invalidate renderItem and re-render every
  // bubble on each keystroke, defeating memo() on ChatMessageBubble.
  const bubbleColors = useMemo(
    () => ({
      primary: colors.primary,
      text: colors.text,
      surfaceElevated: colors.surfaceElevated,
      border: colors.border,
      textMuted: colors.textMuted,
      white: colors.white
    }),
    [colors.primary, colors.text, colors.surfaceElevated, colors.border, colors.textMuted, colors.white]
  );

  const composer = !loading && !error ? (
    <View
      style={[
        styles.composerDock,
        composerMargin > 0 && { marginBottom: composerMargin }
      ]}
    >
      {shareDraft ? (
        <View
          style={{
            paddingHorizontal: horizontalPadding,
            paddingTop: 8,
            backgroundColor: colors.surface
          }}
        >
          <ChatShareDraftCard
            draft={shareDraft}
            onDismiss={() => onDismissShareDraft?.()}
            colors={{
              surfaceElevated: colors.surfaceElevated,
              border: colors.border,
              text: colors.text,
              textMuted: colors.textMuted,
              primary: colors.primary
            }}
          />
        </View>
      ) : null}
      <Composer
        value={input}
        onChangeText={onChangeText}
        onSend={onSend}
        sending={sending}
        paddingBottom={composerPaddingBottom}
        horizontalPadding={horizontalPadding}
        hasAttachment={!!shareDraft}
        placeholder={shareDraft ? "Add a note (optional)" : "Message"}
        colors={{
          surface: colors.surface,
          border: colors.border,
          surfaceElevated: colors.surfaceElevated,
          text: colors.text,
          textMuted: colors.textMuted,
          primary: colors.primary,
          white: colors.white
        }}
      />
    </View>
  ) : null;

  const messageBody = loading ? (
    <ChatMessagesSkeleton />
  ) : error ? (
    <View style={styles.centered}>
      <Ionicons name="cloud-offline-outline" size={40} color={colors.textSecondary} />
      <Text style={[styles.errorTitle, { color: colors.text }]}>{error}</Text>
    </View>
  ) : (
    <ChatMessageList
      ref={listRef}
      messages={messages}
      meId={meId}
      bubbleMaxWidth={bubbleMaxWidth}
      fontSize={fontSize}
      horizontalPadding={horizontalPadding}
      otherAvatarUri={otherAvatarUri}
      colors={bubbleColors}
      peerTyping={peerTyping}
      loadingOlder={loadingOlder}
      onLoadOlder={onLoadOlder}
      onSharedPostPress={onSharedPostPress}
      onSharedStoryPress={onSharedStoryPress}
      onDeleteMessage={onDeleteMessage}
    />
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ChatHeader
        title={title}
        subtitle={subtitle}
        avatarUri={headerAvatarUri ?? otherAvatarUri}
        onAvatarPress={onAvatarPress}
        left={headerLeft}
        right={headerRight}
        banner={headerBanner}
        topInset={headerTopInset}
        backgroundColor={colors.surface}
        borderColor={colors.border}
        textColor={colors.text}
        textSecondary={colors.textSecondary}
        placeholderColor={colors.surfaceElevated}
        titleFontSize={fontSize + 2}
      />

      {sendError ? (
        <View style={[styles.banner, { backgroundColor: colors.surfaceElevated, borderBottomColor: colors.border }]}>
          <Text style={[styles.bannerText, { color: colors.error }]}>{sendError}</Text>
        </View>
      ) : null}

      <View style={styles.chatColumn}>
        <View style={styles.body}>{messageBody}</View>
        {composer}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    minWidth: 0
  },
  chatColumn: {
    flex: 1,
    minHeight: 0
  },
  composerDock: {
    flexGrow: 0,
    flexShrink: 0
  },
  banner: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexShrink: 0
  },
  bannerText: {
    fontSize: 12,
    textAlign: "center"
  },
  body: {
    flex: 1,
    minHeight: 0
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  errorTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center"
  }
});

export const ChatPanel = memo(ChatPanelComponent);
