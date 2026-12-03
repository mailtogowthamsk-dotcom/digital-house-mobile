import { openMainTab } from "../../navigation/mainTabs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  Platform,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../theme/ThemeContext";
import { spacing } from "../../theme/spacing";
import { ExploreSearchBar } from "../../components/explore/ExploreSearchBar";
import { ExploreDiscoveryPane } from "../../components/explore/ExploreDiscoveryPane";
import { FeedPostCardRow, FeedPostSkeleton, type PostCardData } from "../../components/home";
import type { FeedPostCardActions } from "../../components/home/FeedPostCardRow";
import { CommentSheet } from "../../components/feed/CommentSheet";
import { LikesBottomSheet } from "../../components/likes/LikesBottomSheet";
import {
  PostActionsBottomSheet,
  postCardToSharePayload,
  type PostSharePayload
} from "../../components/share/PostActionsBottomSheet";
import { useExploreSearch } from "../../hooks/useExploreSearch";
import { useFeedInteractions } from "../../hooks/useFeedInteractions";
import { useNavigateToPostAuthor } from "../../hooks/useNavigateToPostAuthor";
import { trackFeedAction } from "../../utils/feedAnalytics";
import { emitPostUpdated } from "../../utils/postSync";
import { promptReportPost } from "../../utils/promptReportPost";
import { pauseAllFeedVideos } from "../../media/feedVideoPlayback";
import {
  buildMediaWindow,
  pickActiveAndPreloadPostIds,
  prefetchFeedVideosInWindow
} from "../../utils/feedVideoVisibility";
import { getFeedMediaFocus, setFeedMediaFocus } from "../../media/feedMediaFocus";
import { FEED_FLATLIST_PERF } from "../../utils/listPerf";
import type { PostLiker } from "../../api/posts.api";
import { useAuth } from "../../context/AuthContext";

type Props = {
  active: boolean;
  /** Extra bottom padding for floating tab bar */
  bottomInset?: number;
  /** Clearance under floating glass header */
  topInset?: number;
};

/**
 * Explore discovery panel — keyword + hashtag search over community posts.
 * Reuses PostCard / feed interactions. Designed to embed under Home tabs.
 */
export function ExploreScreen({ active, bottomInset = 72, topInset = 0 }: Props) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const { user: authUser } = useAuth();
  const explore = useExploreSearch();
  const { toggleLike, addLike, toggleSave } = useFeedInteractions(explore.updatePost);
  const navigateToPostAuthor = useNavigateToPostAuthor();

  const [commentPost, setCommentPost] = useState<{ id: string; title: string } | null>(null);
  const [likesPostId, setLikesPostId] = useState<string | null>(null);
  const [sharePost, setSharePost] = useState<PostSharePayload | null>(null);
  const resultsRef = useRef<PostCardData[]>([]);
  const activeRef = useRef(active);
  activeRef.current = active;
  const visiblePostId = useRef<string | null>(null);
  const commentPostIdRef = useRef<string | null>(null);
  const activeMediaSwitchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  commentPostIdRef.current = commentPost?.id ?? null;
  resultsRef.current = explore.results;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 40,
    minimumViewTime: 160
  }).current;
  const queueMediaWindow = useRef((id: string | null) => {
    if (!activeRef.current || !id) return;
    visiblePostId.current = id;
    const next = buildMediaWindow(id, resultsRef.current);
    const current = getFeedMediaFocus();
    if (
      current.activeId === next.activeId &&
      current.preloadId === next.preloadId &&
      current.retainId === next.retainId
    ) {
      return;
    }
    if (activeMediaSwitchTimer.current) clearTimeout(activeMediaSwitchTimer.current);
    if (!current.activeId) {
      activeMediaSwitchTimer.current = null;
      setFeedMediaFocus(next);
      prefetchFeedVideosInWindow(next, resultsRef.current);
      return;
    }
    activeMediaSwitchTimer.current = setTimeout(() => {
      activeMediaSwitchTimer.current = null;
      if (!activeRef.current) return;
      setFeedMediaFocus(next);
      prefetchFeedVideosInWindow(next, resultsRef.current);
    }, 180);
  }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item: PostCardData; isViewable: boolean }> }) => {
      const { activeId } = pickActiveAndPreloadPostIds(viewableItems, resultsRef.current);
      queueMediaWindow(activeId);
    }
  ).current;

  // The first card sits under the list header at offset 0, so it never reaches the
  // viewability threshold. Viewability alone would leave the old (off-screen) post active.
  const onExploreScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!active) return;
      if (e.nativeEvent.contentOffset.y > 24) {
        explore.noteUserScrolled();
      }
      if (e.nativeEvent.contentOffset.y <= 12) {
        queueMediaWindow(resultsRef.current[0]?.id ?? null);
      }
    },
    [active, explore.noteUserScrolled, queueMediaWindow]
  );

  useEffect(
    () => () => {
      if (activeMediaSwitchTimer.current) clearTimeout(activeMediaSwitchTimer.current);
    },
    []
  );

  useEffect(() => {
    const items = explore.results;
    if (!active || !items.length) return;
    const current = getFeedMediaFocus();
    if (current.activeId && items.some((p) => p.id === current.activeId)) return;
    const visiblePost = items.find((post) => post.id === visiblePostId.current);
    const next = buildMediaWindow((visiblePost ?? items[0]!).id, items);
    setFeedMediaFocus(next);
    prefetchFeedVideosInWindow(next, items);
  }, [active, explore.results]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        pauseAllFeedVideos();
      };
    }, [])
  );

  const showResults = explore.canSearch;

  const handleAuthorPress = useCallback(
    (item: PostCardData) => {
      if (!item.authorUserId && !item.authorUsername) return;
      trackFeedAction("author_profile_open", Number(item.id), { source: "explore" });
      navigateToPostAuthor(item.authorUserId, item.authorUsername);
    },
    [navigateToPostAuthor]
  );

  const feedActionsRef = useRef<FeedPostCardActions>({
    onAuthorPress: () => {},
    onDoubleTap: () => {},
    onLikePress: () => {},
    onLikeCountPress: () => {},
    onCommentPress: () => {},
    onSavePress: () => {},
    onSharePress: () => {}
  });
  feedActionsRef.current = {
    onAuthorPress: handleAuthorPress,
    shouldShowMenu: (item) =>
      !(authUser?.id != null && item.authorUserId === authUser.id),
    onMenuPress: (item) => {
      trackFeedAction("post_report", Number(item.id), { source: "explore" });
      promptReportPost(Number(item.id));
    },
    onActivateMedia: (postId) => {
      if (activeMediaSwitchTimer.current) {
        clearTimeout(activeMediaSwitchTimer.current);
        activeMediaSwitchTimer.current = null;
      }
      setFeedMediaFocus(buildMediaWindow(postId, resultsRef.current));
    },
    onDoubleTap: (item) => addLike(item.id, item),
    onLikePress: (item) => toggleLike(item.id, item),
    onLikeCountPress: (item) => {
      trackFeedAction("likes_sheet_open", Number(item.id), { source: "explore" });
      setLikesPostId(item.id);
    },
    onCommentPress: (item) => {
      trackFeedAction("comment_sheet_open", Number(item.id), { source: "explore" });
      setCommentPost({ id: item.id, title: item.title });
    },
    onSavePress: (item) => toggleSave(item.id, item),
    onSharePress: (item) => {
      trackFeedAction("share", Number(item.id), { source: "explore" });
      setSharePost(postCardToSharePayload(item));
    },
    onViewJob: (item) => {
      trackFeedAction("post_open", Number(item.id), { source: "explore_job_card" });
      navigation.navigate("PostDetail", { postId: Number(item.id) });
    },
    onViewMarketplace: (item) => {
      trackFeedAction("post_open", Number(item.id), { source: "explore_marketplace_card" });
      navigation.navigate("PostDetail", { postId: Number(item.id) });
    },
    onViewHelp: (item) => {
      trackFeedAction("post_open", Number(item.id), { source: "explore_help_card" });
      navigation.navigate("PostDetail", { postId: Number(item.id) });
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: PostCardData }) => (
      <FeedPostCardRow
        post={item}
        actionsRef={feedActionsRef}
        isMediaActive={active ? undefined : false}
        isMediaPreload={active ? undefined : false}
        isMediaRetain={active ? undefined : false}
      />
    ),
    [active]
  );

  const handleCommentCountChange = useCallback(
    (count: number) => {
      const id = commentPostIdRef.current;
      if (id) {
        explore.updatePost(id, { commentCount: count });
        emitPostUpdated(Number(id), { commentCount: count });
      }
    },
    [explore.updatePost]
  );

  const handleLikerPress = useCallback(
    (liker: PostLiker) => {
      setLikesPostId(null);
      if (liker.isCurrentUser) {
        openMainTab(navigation, { screen: "Profile" });
        return;
      }
      navigation.navigate("MemberProfile", { userId: liker.userId });
    },
    [navigation]
  );

  const ListEmpty = useMemo(() => {
    if (!showResults) return null;
    if (explore.loading) {
      return (
        <View>
          <FeedPostSkeleton />
          <FeedPostSkeleton />
        </View>
      );
    }
    if (explore.error) {
      return (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Search failed</Text>
          <Pressable
            style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            onPress={explore.retry}
          >
            <Text style={[styles.retryText, { color: colors.white }]}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.empty}>
        <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceElevated }]}>
          <Ionicons name="search-outline" size={36} color={colors.textSecondary} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>No matching posts found.</Text>
        <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
          Try another keyword, author name, or #hashtag.
        </Text>
      </View>
    );
  }, [colors, explore.error, explore.loading, explore.retry, showResults]);

  const ListHeader = useMemo(
    () => (
      <View style={styles.headerBlock}>
        <ExploreSearchBar
          value={explore.query}
          onChangeText={explore.setQuery}
          placeholder="Type at least 3 letters to search"
          autoFocus={false}
        />
        {explore.waitingForMinChars ? (
          <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>
            Type {explore.minCharsRemaining} more letter
            {explore.minCharsRemaining === 1 ? "" : "s"} to search.
          </Text>
        ) : null}
        {showResults && !explore.loading && explore.total > 0 ? (
          <Text style={[styles.resultMeta, { color: colors.textSecondary }]}>
            {explore.total} result{explore.total === 1 ? "" : "s"}
          </Text>
        ) : null}
        {!showResults ? (
          <View style={styles.discoveryPad}>
            <ExploreDiscoveryPane
              recent={explore.recent}
              trendingHashtags={explore.discovery?.trendingHashtags ?? []}
              suggestedTopics={explore.discovery?.suggestedTopics ?? []}
              onSelectQuery={explore.applyRecent}
              onClearRecent={() => void explore.clearHistory()}
              onRemoveRecent={(q) => void explore.removeRecent(q)}
            />
          </View>
        ) : null}
      </View>
    ),
    [
      colors.textSecondary,
      explore.query,
      explore.setQuery,
      explore.waitingForMinChars,
      explore.minCharsRemaining,
      explore.loading,
      explore.total,
      explore.recent,
      explore.discovery,
      explore.applyRecent,
      explore.clearHistory,
      explore.removeRecent,
      showResults
    ]
  );

  const listContentStyle = useMemo(
    () => ({
      paddingBottom: bottomInset,
      paddingTop: topInset + spacing.md
    }),
    [bottomInset, topInset]
  );

  const keyExtractor = useCallback((item: PostCardData) => item.id, []);

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <FlatList
        style={styles.fill}
        data={showResults ? explore.results : []}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={showResults ? ListEmpty : null}
        ListFooterComponent={
          explore.loadingMore ? (
            <View style={styles.footer}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : null
        }
        onEndReached={active ? explore.loadMore : undefined}
        scrollsToTop={active}
        onEndReachedThreshold={0.35}
        onScroll={onExploreScroll}
        scrollEventThrottle={FEED_FLATLIST_PERF.scrollEventThrottle}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        overScrollMode={Platform.OS === "android" ? "never" : undefined}
        contentContainerStyle={listContentStyle}
        removeClippedSubviews={FEED_FLATLIST_PERF.removeClippedSubviews}
        maxToRenderPerBatch={FEED_FLATLIST_PERF.maxToRenderPerBatch}
        windowSize={FEED_FLATLIST_PERF.windowSize}
        updateCellsBatchingPeriod={FEED_FLATLIST_PERF.updateCellsBatchingPeriod}
        initialNumToRender={FEED_FLATLIST_PERF.initialNumToRender}
      />

      {commentPost ? (
        <CommentSheet
          visible
          postId={Number(commentPost.id)}
          postTitle={commentPost.title}
          onClose={() => setCommentPost(null)}
          onCommentCountChange={handleCommentCountChange}
        />
      ) : null}

      <LikesBottomSheet
        visible={likesPostId != null}
        target={likesPostId ? { type: "post", id: Number(likesPostId) } : null}
        title="Likes"
        onClose={() => setLikesPostId(null)}
        onUserPress={handleLikerPress}
      />

      <PostActionsBottomSheet
        visible={sharePost != null}
        post={sharePost}
        onClose={() => setSharePost(null)}
        onReposted={() => {
          if (sharePost) explore.updatePost(String(sharePost.postId), { repostedByMe: true });
        }}
        onUndoRepost={() => {
          if (sharePost) explore.updatePost(String(sharePost.postId), { repostedByMe: false });
        }}
        onNavigateFindMembers={() => navigation.navigate("SearchMembers")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  headerBlock: { paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  discoveryPad: { marginTop: spacing.lg },
  resultMeta: { marginTop: spacing.sm, fontSize: 12, fontWeight: "600" },
  empty: {
    paddingVertical: 48,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    gap: 10
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  emptySub: { fontSize: 13, textAlign: "center", lineHeight: 19 },
  retryBtn: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  retryText: { fontSize: 13, fontWeight: "600" },
  footer: { paddingVertical: 16, alignItems: "center" }
});
