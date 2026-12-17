import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef, memo } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  FlatList,
  ActivityIndicator,
  Dimensions,
  Keyboard,
  Platform,
  type LayoutChangeEvent,
  useWindowDimensions
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  getComments,
  addComment,
  updateComment,
  deleteComment,
  type CommentItem
} from "../../api/posts.api";
import { timeAgo } from "../../utils/timeAgo";
import { hapticComment } from "../../utils/feedHaptics";
import { trackFeedAction } from "../../utils/feedAnalytics";
import { useTheme } from "../../theme/ThemeContext";
import { spacing, radius } from "../../theme/spacing";
import { textFieldCompact } from "../../theme/textField";
import { useKeyboardScreenHeight } from "../../hooks/useKeyboardHeight";
import { AppKeyboardAvoidingView } from "../ui/AppKeyboardAvoidingView";
import Animated from "react-native-reanimated";
import { AnimatedPopup, PopupAction, useAnimatedPopup } from "../ui/AnimatedPopup";

const COMMENT_PAGE_SIZE = 20;

type Props = {
  visible: boolean;
  postId: number;
  postTitle: string;
  onClose: () => void;
  onCommentCountChange?: (count: number) => void;
};

function MentionText({
  body,
  color,
  textColor
}: {
  body: string;
  color: string;
  textColor: string;
}) {
  const parts = body.split(/(@\w[\w\s]*\w|@\w+)/g);
  return (
    <Text style={{ fontSize: 14, lineHeight: 21, color: textColor }}>
      {parts.map((part, i) =>
        part.startsWith("@") ? (
          <Text key={`m-${i}-a`} style={{ color, fontWeight: "600" }}>
            {part}
          </Text>
        ) : (
          <Text key={`m-${i}-t`}>{part}</Text>
        )
      )}
    </Text>
  );
}

const CommentRow = memo(function CommentRow({
  item,
  onReply,
  onEdit,
  onDelete,
  depth = 0
}: {
  item: CommentItem;
  onReply: (c: CommentItem) => void;
  onEdit: (c: CommentItem) => void;
  onDelete: (c: CommentItem) => void;
  depth?: number;
}) {
  const { colors, mode } = useTheme();
  const s = useMemo(
    () =>
      StyleSheet.create({
        row: {
          paddingVertical: spacing.md,
          marginLeft: depth > 0 ? spacing.lg : 0,
          paddingLeft: depth > 0 ? spacing.md : 0,
          borderLeftWidth: depth > 0 ? 2 : 0,
          borderLeftColor: depth > 0 ? colors.border : "transparent"
        },
        metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
        avatar: {
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: colors.primary + (mode === "dark" ? "33" : "18"),
          alignItems: "center",
          justifyContent: "center"
        },
        avatarText: { fontSize: 12, fontWeight: "700", color: colors.primary },
        meta: { fontSize: 12, color: colors.textSecondary, flex: 1 },
        bodyWrap: { paddingLeft: 34 },
        actions: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.sm, paddingLeft: 34 },
        actionBtn: {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: spacing.sm,
          paddingVertical: 6,
          borderRadius: radius.sm
        },
        actionLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary }
      }),
    [colors, mode, depth]
  );

  const initial = (item.author.name?.trim()?.[0] ?? "?").toUpperCase();

  return (
    <View style={s.row}>
      <View style={s.metaRow}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initial}</Text>
        </View>
        <Text style={s.meta} numberOfLines={1}>
          <Text style={{ fontWeight: "600", color: colors.text }}>{item.author.name}</Text>
          {" · "}
          {timeAgo(item.created_at)}
          {item.updated_at !== item.created_at ? " · edited" : ""}
        </Text>
      </View>
      <View style={s.bodyWrap}>
        <MentionText body={item.body} color={colors.primary} textColor={colors.text} />
      </View>
      <View style={s.actions}>
        {depth === 0 && (
          <Pressable
            style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.6 }]}
            onPress={() => onReply(item)}
            hitSlop={6}
          >
            <Ionicons name="arrow-undo-outline" size={16} color={colors.textSecondary} />
            <Text style={s.actionLabel}>Reply</Text>
          </Pressable>
        )}
        {item.is_mine && (
          <>
            <Pressable
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.6 }]}
              onPress={() => onEdit(item)}
              hitSlop={6}
            >
              <Ionicons name="create-outline" size={16} color={colors.primary} />
              <Text style={[s.actionLabel, { color: colors.primary }]}>Edit</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.6 }]}
              onPress={() => onDelete(item)}
              hitSlop={6}
            >
              <Ionicons name="trash-outline" size={16} color={colors.error} />
              <Text style={[s.actionLabel, { color: colors.error }]}>Delete</Text>
            </Pressable>
          </>
        )}
      </View>
      {item.replies?.map((r) => (
        <CommentRow
          key={r.id}
          item={r}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
          depth={1}
        />
      ))}
    </View>
  );
});

export function CommentSheet({ visible, postId, postTitle, onClose, onCommentCountChange }: Props) {
  const insets = useSafeAreaInsets();
  const popup = useAnimatedPopup(visible, "bottom");
  const { dismiss } = popup;
  const close = useCallback(() => dismiss(onClose), [dismiss, onClose]);
  const { colors, mode } = useTheme();
  const inputRef = useRef<TextInput>(null);
  const onCountChangeRef = useRef(onCommentCountChange);
  onCountChangeRef.current = onCommentCountChange;

  const [comments, setComments] = useState<CommentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<"first" | "more" | null>(null);
  const [sort, setSort] = useState<"newest" | "top">("newest");
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [editing, setEditing] = useState<CommentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CommentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadGenRef = useRef(0);
  const nextPageRef = useRef<number | null>(null);
  const loadingPageRef = useRef(false);
  const scrolledRef = useRef(false);
  const showInitialSpinnerRef = useRef(true);
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardScreenHeight({ androidHideDelay: 0 });
  const keyboardOpen = keyboardHeight > 0;
  const [viewport, setViewport] = useState({ height: 0, keyboardHeight: 0, smallestHeight: 0 });
  useLayoutEffect(() => {
    setViewport((previous) => previous.keyboardHeight === keyboardHeight
      ? previous
      : { ...previous, keyboardHeight, smallestHeight: previous.height });
  }, [keyboardHeight]);
  const onModalLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    const { height } = nativeEvent.layout;
    setViewport((previous) => {
      const smallestHeight = keyboardHeight > 0 && previous.keyboardHeight === keyboardHeight
        ? Math.min(previous.smallestHeight || height, height)
        : height;
      if (previous.height === height && previous.keyboardHeight === keyboardHeight &&
          previous.smallestHeight === smallestHeight) return previous;
      return { height, keyboardHeight, smallestHeight };
    });
  }, [keyboardHeight]);
  // This translucent Android dialog starts at the top of the screen. Its
  // viewport can resize independently of the underlying activity window.
  const screenHeight = Dimensions.get("screen").height;
  const keyboardTop = screenHeight - keyboardHeight;
  // Android may expand the dialog before delivering keyboardDidHide. Do not
  // add padding back as that native resize is being undone.
  const keyboardViewportHeight = viewport.keyboardHeight === keyboardHeight
    ? viewport.smallestHeight
    : viewport.height;
  const modalOverlap = Platform.OS === "android" && keyboardOpen
    ? Math.max(0, keyboardViewportHeight - keyboardTop)
    : 0;

  const fetchComments = useCallback(
    async (sortMode: "newest" | "top", options?: { silent?: boolean; more?: boolean }) => {
      const more = options?.more === true;
      const page = more ? nextPageRef.current : 1;
      if (page == null || (more && loadingPageRef.current)) return;
      const gen = ++loadGenRef.current;
      loadingPageRef.current = true;
      setLoadError(null);
      if (more) {
        setLoadingMore(true);
      } else if (!options?.silent) {
        if (showInitialSpinnerRef.current) setInitialLoading(true);
        setRefreshing(true);
      }
      try {
        const res = await getComments(postId, page, COMMENT_PAGE_SIZE, sortMode);
        if (gen !== loadGenRef.current) return;
        nextPageRef.current = res.items.length > 0 && res.page * res.limit < res.total
          ? res.page + 1
          : null;
        if (more) {
          setComments((previous) => {
            const seen = new Set(previous.map((comment) => comment.id));
            return [...previous, ...res.items.filter((comment) => !seen.has(comment.id))];
          });
        } else {
          setComments(res.items);
          setTotal(res.total);
        }
        showInitialSpinnerRef.current = false;
      } catch {
        if (gen !== loadGenRef.current) return;
        setLoadError(more ? "more" : "first");
      } finally {
        if (gen === loadGenRef.current) {
          loadingPageRef.current = false;
          setInitialLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [postId]
  );

  useEffect(() => {
    nextPageRef.current = null;
    scrolledRef.current = false;
    loadingPageRef.current = false;
    setLoadingMore(false);
    setLoadError(null);
    if (!visible) {
      loadGenRef.current += 1;
      showInitialSpinnerRef.current = true;
      setComments([]);
      setTotal(0);
      setReplyTo(null);
      setEditing(null);
      setText("");
      setInitialLoading(true);
      setRefreshing(false);
      setPendingDelete(null);
      setDeleting(false);
      setActionError(null);
      return;
    }

    if (!popup.entered) return;
    trackFeedAction("comment_sheet_open", postId);
    void fetchComments(sort);
    return () => { loadGenRef.current += 1; };
  }, [visible, popup.entered, postId, sort, fetchComments]);

  const onEndReached = useCallback(() => {
    if (!scrolledRef.current || loadingPageRef.current || nextPageRef.current == null || loadError) return;
    scrolledRef.current = false;
    void fetchComments(sort, { more: true });
  }, [fetchComments, loadError, sort]);

  useEffect(() => {
    if (!visible || initialLoading || showInitialSpinnerRef.current) return;
    onCountChangeRef.current?.(total);
  }, [visible, total, initialLoading]);

  const submit = useCallback(async () => {
    const body = text.trim();
    if (!body || submitting) return;
    setSubmitting(true);
    setActionError(null);
    void hapticComment();
    try {
      if (editing) {
        await updateComment(postId, editing.id, body);
        setEditing(null);
      } else {
        const created = await addComment(postId, body, replyTo?.id ?? null);
        setReplyTo(null);
        trackFeedAction("comment", postId, { parentId: replyTo?.id ?? null });
        setComments((prev) => {
          if (created.parent_id) {
            return prev.map((c) =>
              c.id === created.parent_id
                ? { ...c, replies: [...(c.replies ?? []), created], reply_count: (c.reply_count ?? 0) + 1 }
                : c
            );
          }
          return [created, ...prev];
        });
        setTotal((t) => t + 1);
      }
      setText("");
      Keyboard.dismiss();
      if (editing) {
        await fetchComments(sort, { silent: true });
      }
    } catch {
      // Reported inline: appAlert renders a Modal from the app root, which iOS
      // cannot present above this sheet's Modal — it lands behind it as an
      // invisible touch blocker and the app appears frozen.
      setActionError(
        editing ? "Could not save your edit. Please try again." : "Could not post your comment. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }, [text, submitting, postId, replyTo, editing, sort, fetchComments]);

  const handleEdit = useCallback((c: CommentItem) => {
    setEditing(c);
    setReplyTo(null);
    setText(c.body);
    inputRef.current?.focus();
  }, []);

  const handleReply = useCallback((c: CommentItem) => {
    setReplyTo(c);
    setEditing(null);
    inputRef.current?.focus();
  }, []);

  /**
   * Confirmation is rendered inside this sheet instead of via appAlert: a second
   * Modal presented from the app root cannot appear above this one on iOS, and
   * blocks the sheet from being dismissed.
   */
  const handleDelete = useCallback((c: CommentItem) => {
    Keyboard.dismiss();
    setActionError(null);
    setPendingDelete(c);
  }, []);

  const cancelDelete = useCallback(() => {
    if (deleting) return;
    setPendingDelete(null);
  }, [deleting]);

  const confirmDelete = useCallback(async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteComment(postId, pendingDelete.id);
      setPendingDelete(null);
      await fetchComments(sort, { silent: true });
    } catch {
      setPendingDelete(null);
      setActionError("Could not delete that comment. Please try again.");
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, deleting, postId, sort, fetchComments]);

  const renderItem = useCallback(
    ({ item }: { item: CommentItem }) => (
      <CommentRow item={item} onReply={handleReply} onEdit={handleEdit} onDelete={handleDelete} />
    ),
    [handleReply, handleEdit, handleDelete]
  );

  // Keep the target height stable. The dock already constrains it to the
  // available space via flexShrink while the keyboard is on screen.
  const sheetHeight = Math.min((Platform.OS === "android" ? screenHeight : windowHeight) * 0.78, 620);
  const composerBottomPad = keyboardOpen ? 0 : Math.max(insets.bottom, spacing.md);

  const s = useMemo(
    () =>
      StyleSheet.create({
        overlay: { flex: 1 },
        dock: { flex: 1, justifyContent: "flex-end" },
        sheet: {
          flexShrink: 1,
          backgroundColor: colors.surface,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          overflow: "hidden",
          shadowColor: "#000",
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: mode === "dark" ? 0.35 : 0.12,
          shadowRadius: 16,
          elevation: 24
        },
        handleWrap: { alignItems: "center", paddingTop: spacing.sm, paddingBottom: 4 },
        handle: {
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: colors.border
        },
        header: {
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.md
        },
        headerText: { flex: 1, marginRight: spacing.md },
        title: { fontSize: 17, fontWeight: "700", color: colors.text },
        subtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
        closeBtn: {
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: colors.surfaceElevated,
          alignItems: "center",
          justifyContent: "center"
        },
        sortRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.md
        },
        sortChip: {
          paddingHorizontal: spacing.md,
          paddingVertical: 7,
          borderRadius: radius.full,
          backgroundColor: colors.surfaceElevated,
          borderWidth: 1,
          borderColor: "transparent"
        },
        sortChipActive: {
          backgroundColor: mode === "dark" ? colors.primary + "33" : "#EFF6FF",
          borderColor: colors.primary + "55"
        },
        sortText: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
        sortTextActive: { color: colors.primary },
        countBadge: {
          marginLeft: "auto",
          paddingHorizontal: spacing.sm,
          paddingVertical: 4,
          borderRadius: radius.full,
          backgroundColor: colors.surfaceElevated
        },
        countText: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
        list: { flex: 1 },
        listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
        separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
        listEmpty: {
          textAlign: "center",
          color: colors.textSecondary,
          paddingVertical: spacing.xxxl,
          paddingHorizontal: spacing.lg,
          lineHeight: 22
        },
        refreshOverlay: {
          ...StyleSheet.absoluteFill,
          alignItems: "center",
          paddingTop: spacing.sm,
          pointerEvents: "none"
        },
        composer: {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          backgroundColor: colors.surfaceElevated,
          paddingTop: spacing.sm,
          paddingHorizontal: spacing.lg
        },
        contextBanner: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderRadius: radius.md,
          backgroundColor: mode === "dark" ? colors.background : "#EFF6FF",
          borderLeftWidth: 3,
          borderLeftColor: colors.primary
        },
        contextText: { fontSize: 12, color: colors.text, flex: 1, fontWeight: "500" },
        inputRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
        input: {
          flex: 1,
          minHeight: 48,
          maxHeight: 120,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 22,
          paddingHorizontal: spacing.lg,
          ...textFieldCompact,
          color: colors.text,
          backgroundColor: colors.surface
        },
        sendBtn: {
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surfaceElevated
        },
        sendBtnActive: { backgroundColor: colors.primary },
        sendBtnDisabled: { opacity: 0.45 },
        errorBanner: {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: spacing.sm,
          marginBottom: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderRadius: radius.md,
          backgroundColor: mode === "dark" ? "#3F1D1D" : "#FEF2F2"
        },
        errorText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "600", color: colors.error },
        confirmOverlay: {
          ...StyleSheet.absoluteFill,
          backgroundColor: "rgba(0,0,0,0.45)",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: spacing.xl
        },
        confirmCard: {
          width: "100%",
          maxWidth: 340,
          borderRadius: radius.lg,
          backgroundColor: colors.surface,
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.xl,
          paddingBottom: spacing.lg,
          alignItems: "center"
        },
        confirmIcon: {
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.error + "18",
          marginBottom: spacing.md
        },
        confirmTitle: { fontSize: 16, fontWeight: "800", color: colors.text, textAlign: "center" },
        confirmMessage: {
          marginTop: spacing.sm,
          fontSize: 13,
          lineHeight: 19,
          color: colors.textSecondary,
          textAlign: "center"
        },
        confirmActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, width: "100%" },
        confirmBtn: {
          flex: 1,
          minHeight: 46,
          borderRadius: radius.md,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: spacing.md
        },
        confirmCancel: {
          backgroundColor: colors.surfaceElevated,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border
        },
        confirmDestructive: { backgroundColor: colors.error },
        confirmCancelText: { fontSize: 14, fontWeight: "700", color: colors.text },
        confirmDestructiveText: { fontSize: 14, fontWeight: "700", color: colors.white }
      }),
    [colors, mode]
  );

  const CommentSeparator = useCallback(() => <View style={s.separator} />, [s.separator]);
  const keyComment = useCallback((c: { id: number | string }) => String(c.id), []);

  const listEmpty = useMemo(
    () => {
      if (!popup.entered) return null;
      return initialLoading ? (
        <ActivityIndicator style={{ marginVertical: spacing.xxxl }} color={colors.primary} />
      ) : (
        <View style={{ alignItems: "center", paddingVertical: spacing.sm }}>
          <Ionicons name="chatbubble-outline" size={32} color={colors.textSecondary} style={{ opacity: 0.5 }} />
          <Text style={[s.listEmpty, { paddingTop: spacing.xs, paddingBottom: 0 }]}>
            No comments yet
          </Text>
          <Text style={[s.listEmpty, { paddingTop: 4, paddingBottom: spacing.sm, fontSize: 12 }]}>
            Be the first to share your thoughts
          </Text>
        </View>
      );
    },
    [popup.entered, initialLoading, colors.primary, colors.textSecondary, s.listEmpty]
  );

  const canSend = !!text.trim() && !submitting;

  // Android back dismisses the confirmation first, not the whole sheet.
  const handleRequestClose = useCallback(() => {
    if (pendingDelete) {
      cancelDelete();
      return;
    }
    close();
  }, [pendingDelete, cancelDelete, close]);

  return (
    <AnimatedPopup
      popup={popup}
      visible={visible}
      onRequestClose={handleRequestClose}
      statusBarTranslucent
    >
      <AppKeyboardAvoidingView style={s.overlay} androidPad={false}>
        <View
          style={[s.dock, { paddingTop: insets.top, paddingBottom: modalOverlap }]}
          onLayout={Platform.OS === "android" ? onModalLayout : undefined}
          pointerEvents="box-none"
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close comments" />
          <Animated.View style={[s.sheet, { height: sheetHeight }, popup.surfaceStyle]}>
            <View style={s.handleWrap}>
              <View style={s.handle} />
            </View>

            <View style={s.header}>
              <View style={s.headerText}>
                <Text style={s.title}>Comments</Text>
                <Text style={s.subtitle} numberOfLines={1}>
                  {postTitle}
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.7 }]}
                onPress={close}
                hitSlop={8}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>

            <View style={s.sortRow}>
              {(["newest", "top"] as const).map((mode) => (
                <Pressable
                  key={mode}
                  style={[s.sortChip, sort === mode && s.sortChipActive]}
                  onPress={() => setSort(mode)}
                >
                  <Text style={[s.sortText, sort === mode && s.sortTextActive]}>
                    {mode === "newest" ? "Newest" : "Top"}
                  </Text>
                </Pressable>
              ))}
              <View style={s.countBadge}>
                <Text style={s.countText}>{total}</Text>
              </View>
            </View>

            <View style={{ flex: 1 }}>
              <FlatList
                style={s.list}
                contentContainerStyle={s.listContent}
                data={comments}
                keyExtractor={keyComment}
                renderItem={renderItem}
                ItemSeparatorComponent={CommentSeparator}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                ListEmptyComponent={listEmpty}
                onScrollBeginDrag={() => { scrolledRef.current = true; }}
                onEndReached={onEndReached}
                onEndReachedThreshold={0.35}
                ListFooterComponent={loadingMore ? (
                  <ActivityIndicator style={{ marginVertical: spacing.md }} color={colors.primary} />
                ) : loadError ? (
                  <Pressable onPress={() => void fetchComments(sort, { more: loadError === "more" })}>
                    <Text style={s.listEmpty}>Could not load comments. Tap to retry.</Text>
                  </Pressable>
                ) : null}
                removeClippedSubviews={false}
                maxToRenderPerBatch={10}
                windowSize={8}
                updateCellsBatchingPeriod={50}
                initialNumToRender={8}
              />
              {refreshing && comments.length > 0 ? (
                <View style={s.refreshOverlay}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : null}
            </View>

            <View style={[s.composer, { paddingBottom: composerBottomPad }]}>
              {actionError ? (
                <Pressable style={s.errorBanner} onPress={() => setActionError(null)}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.error} />
                  <Text style={s.errorText}>{actionError}</Text>
                  <Ionicons name="close" size={16} color={colors.error} />
                </Pressable>
              ) : null}
              {replyTo ? (
                <View style={s.contextBanner}>
                  <Text style={s.contextText} numberOfLines={1}>
                    Replying to {replyTo.author.name}
                  </Text>
                  <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                    <Ionicons name="close" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              ) : null}
              {editing ? (
                <View style={s.contextBanner}>
                  <Text style={s.contextText}>Editing your comment</Text>
                  <Pressable
                    onPress={() => {
                      setEditing(null);
                      setText("");
                    }}
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              ) : null}

              <View style={s.inputRow}>
                <TextInput
                  ref={inputRef}
                  style={s.input}
                  placeholder={
                    editing ? "Edit your comment…" : replyTo ? "Write a reply…" : "Add a comment…"
                  }
                  placeholderTextColor={colors.textSecondary}
                  value={text}
                  onChangeText={setText}
                  multiline
                  blurOnSubmit={false}
                />
                <PopupAction
                  style={[
                    s.sendBtn,
                    canSend && s.sendBtnActive,
                    !canSend && s.sendBtnDisabled
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={editing ? "Save comment" : replyTo ? "Send reply" : "Send comment"}
                  onPress={submit}
                  disabled={!canSend}
                  hitSlop={8}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons
                      name="send"
                      size={20}
                      color={canSend ? colors.white : colors.textSecondary}
                    />
                  )}
                </PopupAction>
              </View>
            </View>

            {pendingDelete ? (
              <Pressable style={s.confirmOverlay} onPress={cancelDelete}>
                <Pressable style={s.confirmCard} onPress={(e) => e.stopPropagation()}>
                  <View style={s.confirmIcon}>
                    <Ionicons name="trash-outline" size={26} color={colors.error} />
                  </View>
                  <Text style={s.confirmTitle}>Delete comment?</Text>
                  <Text style={s.confirmMessage}>This cannot be undone.</Text>
                  <View style={s.confirmActions}>
                    <Pressable
                      style={({ pressed }) => [
                        s.confirmBtn,
                        s.confirmCancel,
                        pressed && { opacity: 0.85 }
                      ]}
                      onPress={cancelDelete}
                      disabled={deleting}
                    >
                      <Text style={s.confirmCancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [
                        s.confirmBtn,
                        s.confirmDestructive,
                        (pressed || deleting) && { opacity: 0.85 }
                      ]}
                      onPress={() => void confirmDelete()}
                      disabled={deleting}
                    >
                      {deleting ? (
                        <ActivityIndicator size="small" color={colors.white} />
                      ) : (
                        <Text style={s.confirmDestructiveText}>Delete</Text>
                      )}
                    </Pressable>
                  </View>
                </Pressable>
              </Pressable>
            ) : null}
          </Animated.View>
        </View>
      </AppKeyboardAvoidingView>
    </AnimatedPopup>
  );
}
