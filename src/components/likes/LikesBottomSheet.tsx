import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ActivityIndicator,
  RefreshControl
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../theme/ThemeContext";
import { spacing, radius } from "../../theme/spacing";
import { useLikesList, type LikesTarget } from "../../hooks/useLikesList";
import { LikerRow } from "./LikerRow";
import type { PostLiker } from "../../api/posts.api";
import Animated from "react-native-reanimated";
import { AnimatedPopup, PopupAction, useAnimatedPopup } from "../ui/AnimatedPopup";

type LikesBottomSheetProps = {
  visible: boolean;
  target: LikesTarget | null;
  title?: string;
  onClose: () => void;
  onUserPress: (liker: PostLiker) => void;
};

function SkeletonRows() {
  const { colors, mode } = useTheme();
  const placeholder = { backgroundColor: mode === "dark" ? colors.border : "#E8ECF0" };
  return (
    <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md }}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={[placeholder, { width: 48, height: 48, borderRadius: 24 }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[placeholder, { height: 14, borderRadius: 6, width: "55%" }]} />
            <View style={[placeholder, { height: 12, borderRadius: 6, width: "35%" }]} />
          </View>
        </View>
      ))}
      <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 8 }}>
        Loading likes…
      </Text>
    </View>
  );
}

function LikesBottomSheetInner({
  visible,
  target,
  title = "Likes",
  onClose,
  onUserPress
}: LikesBottomSheetProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const popup = useAnimatedPopup(visible, "bottom");
  const { dismiss } = popup;
  const close = useCallback(() => dismiss(onClose), [dismiss, onClose]);
  const openUser = useCallback((liker: PostLiker) => dismiss(() => onUserPress(liker)), [dismiss, onUserPress]);
  const scrolledRef = useRef(false);
  useEffect(() => {
    scrolledRef.current = false;
  }, [visible, target?.id, target?.type]);
  const {
    items,
    total,
    loading,
    loadingMore,
    refreshing,
    error,
    hasMore,
    reload,
    loadMore
  } = useLikesList(target, popup.entered && target != null);

  const s = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          flex: 1,
          justifyContent: "flex-end"
        },
        sheet: {
          backgroundColor: colors.surface,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          height: "78%",
          paddingBottom: Math.max(insets.bottom, spacing.md)
        },
        handleWrap: { alignItems: "center", paddingTop: spacing.sm, paddingBottom: spacing.xs },
        handle: {
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: mode === "dark" ? "#334155" : "#CBD5E1"
        },
        header: {
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border
        },
        headerText: { flex: 1 },
        title: { fontSize: 17, fontWeight: "700", color: colors.text },
        subtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
        closeBtn: {
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mode === "dark" ? "#1E293B" : "#F1F5F9"
        },
        empty: {
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: spacing.xxxl,
          paddingHorizontal: spacing.xl,
          gap: spacing.md
        },
        emptyIcon: {
          width: 72,
          height: 72,
          borderRadius: 36,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mode === "dark" ? "#1E293B" : "#FEE2E2"
        },
        emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
        emptyBody: {
          fontSize: 13,
          color: colors.textSecondary,
          textAlign: "center",
          lineHeight: 19
        },
        errorWrap: { padding: spacing.lg, alignItems: "center", gap: spacing.sm },
        errorText: { color: colors.error, textAlign: "center", fontSize: 13 },
        retry: {
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
          borderRadius: radius.full,
          backgroundColor: colors.primary
        },
        retryText: { color: "#fff", fontWeight: "700", fontSize: 13 },
        footer: { paddingVertical: spacing.md, alignItems: "center" },
        list: { flex: 1, minHeight: 0 },
        listContent: { paddingBottom: spacing.lg, flexGrow: 1 }
      }),
    [colors, mode, insets.bottom]
  );

  const keyExtractor = useCallback((item: PostLiker) => String(item.userId), []);

  const renderItem = useCallback(
    ({ item }: { item: PostLiker }) => <LikerRow liker={item} onPress={openUser} />,
    [openUser]
  );

  const onEndReached = useCallback(() => {
    if (!scrolledRef.current || !hasMore || loadingMore || loading || refreshing || error) return;
    scrolledRef.current = false;
    void loadMore();
  }, [hasMore, loadingMore, loading, refreshing, error, loadMore]);

  const listEmpty = useMemo(() => {
    if (!popup.entered || loading) return <SkeletonRows />;
    if (error) {
      return (
        <View style={s.errorWrap}>
          <Text style={s.errorText}>{error}</Text>
          <Pressable style={s.retry} onPress={() => void reload()}>
            <Text style={s.retryText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={s.empty}>
        <View style={s.emptyIcon}>
          <Ionicons name="heart-outline" size={34} color="#E91E63" />
        </View>
        <Text style={s.emptyTitle}>No likes yet</Text>
        <Text style={s.emptyBody}>Be the first to like this post.</Text>
      </View>
    );
  }, [popup.entered, loading, error, s, reload]);

  const subtitle =
    total > 0 ? `${total} ${total === 1 ? "like" : "likes"}` : "People who liked this";

  return (
    <AnimatedPopup
      popup={popup}
      visible={visible}
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
        <Animated.View style={[s.sheet, popup.surfaceStyle]}>
          <View style={s.handleWrap}>
            <View style={s.handle} />
          </View>
          <View style={s.header}>
            <View style={s.headerText}>
              <Text style={s.title}>{title}</Text>
              <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text>
            </View>
            <PopupAction style={s.closeBtn} onPress={close} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.text} />
            </PopupAction>
          </View>

          <FlatList
            style={s.list}
            data={loading && items.length === 0 ? [] : items}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListEmptyComponent={listEmpty}
            contentContainerStyle={s.listContent}
            onEndReached={onEndReached}
            onScrollBeginDrag={() => { scrolledRef.current = true; }}
            onEndReachedThreshold={0.35}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void reload()} />
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={s.footer}>
                  <ActivityIndicator color={colors.primary} />
                </View>
              ) : error && items.length > 0 ? (
                <View style={s.footer}>
                  <Pressable style={s.retry} onPress={() => void loadMore()}>
                    <Text style={s.retryText}>Retry loading likes</Text>
                  </Pressable>
                </View>
              ) : null
            }
            initialNumToRender={12}
            windowSize={7}
            maxToRenderPerBatch={10}
            removeClippedSubviews
            showsVerticalScrollIndicator={false}
          />
        </Animated.View>
      </View>
    </AnimatedPopup>
  );
}

export const LikesBottomSheet = memo(LikesBottomSheetInner);
