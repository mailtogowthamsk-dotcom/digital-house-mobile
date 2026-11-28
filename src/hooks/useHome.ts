import { useState, useEffect, useCallback, useRef } from "react";
import { subscribePostSync } from "../utils/postSync";
import { feedCardMatchesPostId, profilePostToCardData } from "../utils/postMappers";
import { timeAgo } from "../utils/timeAgo";
import {
  getHomeSummary,
  getFeed,
  getHomeBootstrap,
  type HomeSummaryResponse,
  type HomeBootstrapResponse,
  type FeedItem,
  type FeedResponse
} from "../api/home.api";
import type { PostCardData } from "../components/home/PostCard";
import { getImageUrl } from "../api/client";
import { prefetchAspectRatios } from "../utils/imageDimensions";
import { mergeById } from "../utils/mergeById";
import { resetFeedImpressionSession } from "../utils/feedImpressionTracker";
import { seedStartupUnreadCounts } from "../utils/startupUnreadSeed";
import { seedStartupStoryGroups } from "../utils/startupStorySeed";
import { invalidateStoriesTray, type StoryGroup } from "../api/stories.api";
import { invalidateRequestCache, CacheKeys } from "../api/requestCache";

export type HomeState = {
  summary: HomeSummaryResponse | null;
  summaryLoading: boolean;
  summaryError: Error | null;
  feedItems: PostCardData[];
  feedTotal: number;
  feedLoading: boolean;
  feedLoadingMore: boolean;
  feedError: Error | null;
  feedSort: "recent" | "popular";
  feedNextCursor: number | string | null;
};

import { formatPostType } from "../utils/postMappers";
import { preferFeedImageUrl, preferThumbUrl, feedImageFallbackUrls } from "../utils/mediaVariantUrls";

const FEED_PAGE_SIZE = 6;

function mediaPathKey(uri?: string | null): string {
  if (!uri) return "";
  const q = uri.indexOf("?");
  return q >= 0 ? uri.slice(0, q) : uri;
}

/** On feed refresh, reuse prior media URLs when the R2 object path is unchanged. */
function mergeFeedCardsPreservingMedia(
  prev: PostCardData[],
  next: PostCardData[]
): PostCardData[] {
  if (!prev.length) return next;
  const prevById = new Map(prev.map((p) => [p.id, p]));
  return next.map((n) => {
    const o = prevById.get(n.id);
    if (!o) return n;
    const sameImage = mediaPathKey(o.imageUri) === mediaPathKey(n.imageUri);
    const sameThumb = mediaPathKey(o.thumbnailUrl) === mediaPathKey(n.thumbnailUrl);
    if (!sameImage || !sameThumb) return n;
    return {
      ...n,
      imageUri: o.imageUri,
      imageUriFallbacks: o.imageUriFallbacks ?? n.imageUriFallbacks,
      thumbnailUrl: o.thumbnailUrl
    };
  });
}

function feedItemToPostCard(item: FeedItem): PostCardData {
  const gallery =
    item.postType === "MARKETPLACE"
      ? item.marketplaceGallery ?? []
      : item.postType === "HELP_REQUEST"
        ? item.helpGallery ?? []
        : [];
  return {
    id: String(item.postId),
    userName: item.author.name,
    authorUserId: item.author.userId,
    authorUsername: item.author.username ?? null,
    userAvatarUri: item.author.profileImage,
    timeAgo: timeAgo(item.createdAt),
    postType: formatPostType(item.postType),
    title: item.title,
    description: item.description ?? "",
    imageUri: preferFeedImageUrl({
      mediaUrl: item.mediaUrl,
      mediaUrlMedium: item.mediaUrlMedium,
      mediaUrlFull: item.mediaUrlFull,
      mediaUrlThumb: item.mediaUrlThumb,
      mediaType: item.mediaType ?? null
    }),
    imageUriFallbacks: feedImageFallbackUrls({
      mediaUrl: item.mediaUrl,
      mediaUrlMedium: item.mediaUrlMedium,
      mediaUrlFull: item.mediaUrlFull,
      mediaUrlThumb: item.mediaUrlThumb,
      mediaType: item.mediaType ?? null
    }),
    galleryUrls: gallery.length > 1 ? gallery : undefined,
    mediaType: item.mediaType ?? null,
    thumbnailUrl: preferThumbUrl({
      thumbnailUrl: item.thumbnailUrl ?? null,
      mediaUrlThumb: item.mediaUrlThumb ?? null,
      mediaUrl: item.mediaUrl
    }),
    captionOnly: item.captionOnly,
    mediaAttachments: item.mediaAttachments,
    videoDuration: item.videoDuration ?? null,
    likeCount: item.counts.likes,
    commentCount: item.counts.comments,
    likedByMe: item.likedByMe ?? item.liked_by_me ?? false,
    savedByMe: item.savedByMe ?? false,
    isTrending: item.isTrending ?? false,
    engagementScore: item.engagementScore,
    isRepost: item.isRepost ?? false,
    originalAuthorName: item.originalAuthor?.name ?? null,
    originalPostId: item.originalPostId ?? null,
    repostedByName: item.repostedBy?.name ?? null,
    repostedByUserId: item.repostedBy?.userId ?? null,
    repostedByMe: item.repostedByMe ?? false,
    jobCompany: item.jobCompany ?? null,
    jobLocation: item.jobLocation ?? null,
    jobEmploymentType: item.jobEmploymentType ?? null,
    jobWorkMode: item.jobWorkMode ?? null,
    jobExperience: item.jobExperience ?? null,
    jobSkills: item.jobSkills ?? null,
    jobSalaryMin: item.jobSalaryMin ?? null,
    jobSalaryMax: item.jobSalaryMax ?? null,
    jobStatus: item.jobStatus ?? null,
    jobInterestedByMe: item.jobInterestedByMe ?? false,
    jobApplicationStatus: item.jobApplicationStatus ?? null,
    jobApplicationDeadline: item.jobApplicationDeadline ?? null,
    marketplaceIntent: item.marketplaceIntent ?? null,
    marketplaceCategory: item.marketplaceCategory ?? null,
    marketplaceCondition: item.marketplaceCondition ?? null,
    marketplacePrice: item.marketplacePrice ?? null,
    marketplaceNegotiable: item.marketplaceNegotiable ?? false,
    marketplaceDistrict: item.marketplaceDistrict ?? null,
    helpStatus: item.helpStatus ?? null,
    helpCategory: item.helpCategory ?? null,
    helpUrgency: item.helpUrgency ?? null,
    helpLocation: item.helpLocation ?? null,
    helpExpiresAt: item.helpExpiresAt ?? null,
    helpHelperCount: item.helpHelperCount ?? 0
  };
}

export function useHome() {
  const [summary, setSummary] = useState<HomeSummaryResponse | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<Error | null>(null);

  const [feedItems, setFeedItems] = useState<PostCardData[]>([]);
  const [feedTotal, setFeedTotal] = useState(0);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<Error | null>(null);
  const [feedSort, setFeedSort] = useState<"recent" | "popular">("recent");
  const [feedNextCursor, setFeedNextCursor] = useState<number | string | null>(null);

  const feedSortRef = useRef(feedSort);
  feedSortRef.current = feedSort;

  const summaryRef = useRef(summary);
  summaryRef.current = summary;

  const feedItemsRef = useRef(feedItems);
  feedItemsRef.current = feedItems;

  const feedNextCursorRef = useRef(feedNextCursor);
  feedNextCursorRef.current = feedNextCursor;

  const feedTotalRef = useRef(feedTotal);
  feedTotalRef.current = feedTotal;

  const feedRequestIdRef = useRef(0);
  const feedLoadingMoreRef = useRef(false);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const applyHomeBootstrap = useCallback((boot: HomeBootstrapResponse, requestId: number) => {
    if (requestId !== feedRequestIdRef.current) return;
    setSummary(boot.summary);
    setSummaryError(null);
    setFeedTotal(boot.feed.total);
    setFeedNextCursor(boot.feed.nextCursor ?? null);
    if (boot.feed.sort === "popular" || boot.feed.sort === "recent") {
      setFeedSort(boot.feed.sort);
    }
    const mapped = boot.feed.items.map(feedItemToPostCard);
    setFeedItems((prev) => mergeFeedCardsPreservingMedia(prev, mapped));
    const mediaUris = mapped
      .map((p) => getImageUrl(p.imageUri))
      .filter((u): u is string => !!u);
    if (mediaUris.length) prefetchAspectRatios(mediaUris);
    seedStartupUnreadCounts(boot.unread);
    seedStartupStoryGroups((boot.stories.groups ?? []) as StoryGroup[]);
    // Keep tray cache coherent with bootstrap seed (avoid immediate /stories refetch).
    invalidateStoriesTray();
  }, []);

  const fetchSummary = useCallback(async (opts?: { background?: boolean }) => {
    const cached = summaryRef.current;
    const background = opts?.background === true && cached != null;

    if (!background) {
      setSummaryError(null);
      if (!cached) setSummaryLoading(true);
    }

    try {
      const data = await getHomeSummary();
      setSummary(data);
      setSummaryError(null);
    } catch (e) {
      if (!cached) {
        setSummaryError(e instanceof Error ? e : new Error("Failed to load summary"));
      }
    } finally {
      if (!background || !cached) {
        setSummaryLoading(false);
      }
    }
  }, []);

  const fetchFeed = useCallback(async (append: boolean, cursor?: number | string | null) => {
    if (append && feedLoadingMoreRef.current) return;
    const requestId = ++feedRequestIdRef.current;
    if (append) {
      feedLoadingMoreRef.current = true;
      setFeedLoadingMore(true);
    } else {
      // Block load-more until replace finishes so an older page cannot append
      // onto a freshly refreshed list.
      feedLoadingMoreRef.current = true;
      setFeedError(null);
      // Keep existing cards on screen during refresh — a loading flag with
      // empty-state UI made pull-to-refresh flash a blank feed.
      if (feedItemsRef.current.length === 0) setFeedLoading(true);
    }
    try {
      const sort = feedSortRef.current;
      const data: FeedResponse = await getFeed({
        limit: FEED_PAGE_SIZE,
        sort,
        ...(append && cursor != null && cursor !== ""
          ? { cursor }
          : append && sort === "popular"
            ? { page: Math.floor(feedItemsRef.current.length / FEED_PAGE_SIZE) + 1 }
            : { page: 1 })
      });
      if (requestId !== feedRequestIdRef.current) return;
      setFeedTotal(data.total);
      setFeedNextCursor(data.nextCursor ?? null);
      if (data.sort === "popular" || data.sort === "recent") setFeedSort(data.sort);

      const mapped = data.items.map(feedItemToPostCard);
      if (append) {
        setFeedItems((prev) => mergeById(prev, mapped));
      } else {
        // Keep prior signed media URLs when object path is unchanged — new signatures
        // remount every image and make the list "shake" as heights remeasure.
        setFeedItems((prev) => mergeFeedCardsPreservingMedia(prev, mapped));
      }
      const mediaUris = mapped
        .map((p) => getImageUrl(p.imageUri))
        .filter((u): u is string => !!u);
      if (mediaUris.length) prefetchAspectRatios(mediaUris);
    } catch (e) {
      if (requestId !== feedRequestIdRef.current) return;
      setFeedError(e instanceof Error ? e : new Error("Failed to load feed"));
    } finally {
      if (requestId === feedRequestIdRef.current) {
        setFeedLoading(false);
        setFeedLoadingMore(false);
        feedLoadingMoreRef.current = false;
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setSummaryError(null);
      setFeedError(null);
      if (!summaryRef.current) setSummaryLoading(true);
      if (feedItemsRef.current.length === 0) setFeedLoading(true);
      const requestId = ++feedRequestIdRef.current;
      try {
        const { startupMark } = await import("../utils/startupTiming");
        startupMark("home_bootstrap_start");
      } catch {
        /* metrics */
      }
      try {
        const boot = await getHomeBootstrap(FEED_PAGE_SIZE, { force: false });
        if (cancelled || requestId !== feedRequestIdRef.current) return;
        applyHomeBootstrap(boot, requestId);
        try {
          const { startupMark } = await import("../utils/startupTiming");
          startupMark("home_bootstrap_end", {
            feedCount: boot.feed.items?.length ?? 0,
            storyGroups: boot.stories.groups?.length ?? 0
          });
          startupMark("stories_seeded");
          startupMark("unread_seeded");
        } catch {
          /* metrics */
        }
      } catch (e) {
        if (cancelled || requestId !== feedRequestIdRef.current) return;
        const err = e instanceof Error ? e : new Error("Failed to load home");
        if (!summaryRef.current) setSummaryError(err);
        setFeedError(err);
        try {
          const { startupMark } = await import("../utils/startupTiming");
          startupMark("home_bootstrap_end", { error: true });
        } catch {
          /* metrics */
        }
      } finally {
        if (!cancelled && requestId === feedRequestIdRef.current) {
          setSummaryLoading(false);
          setFeedLoading(false);
          feedLoadingMoreRef.current = false;
          try {
            const { startupMark } = await import("../utils/startupTiming");
            startupMark("home_interactive");
          } catch {
            /* metrics */
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyHomeBootstrap]);

  /**
   * P4B Home refresh — one `/home/bootstrap` when on recent sort.
   * Popular sort: backend bootstrap feed is always recent, so use a single `/home/feed` call.
   */
  const refetchAll = useCallback(
    async (opts?: { force?: boolean }) => {
      const force = opts?.force !== false;
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }

      const run = (async () => {
        feedRequestIdRef.current += 1;
        const requestId = feedRequestIdRef.current;
        resetFeedImpressionSession();
        setFeedError(null);
        const hasSummary = summaryRef.current != null;
        if (!hasSummary) setSummaryError(null);

        try {
          if (feedSortRef.current === "popular") {
            // Preserve popular ranking — bootstrap cannot supply it without a backend sort param.
            await fetchFeed(false);
            return;
          }
          if (force) {
            invalidateRequestCache(`${CacheKeys.homeBootstrap}:${FEED_PAGE_SIZE}`);
          }
          const boot = await getHomeBootstrap(FEED_PAGE_SIZE, { force });
          applyHomeBootstrap(boot, requestId);
        } catch (e) {
          if (requestId !== feedRequestIdRef.current) return;
          const err = e instanceof Error ? e : new Error("Failed to refresh home");
          if (!summaryRef.current) setSummaryError(err);
          setFeedError(err);
        }
      })();

      refreshInFlightRef.current = run.finally(() => {
        if (refreshInFlightRef.current === run) refreshInFlightRef.current = null;
      });
      return refreshInFlightRef.current;
    },
    [applyHomeBootstrap, fetchFeed]
  );

  const loadMoreFeed = useCallback(() => {
    if (feedLoadingMoreRef.current || feedLoading) return;
    const cursor = feedNextCursorRef.current;
    if (cursor != null && cursor !== "") {
      void fetchFeed(true, cursor);
      return;
    }
    if (feedItemsRef.current.length < feedTotalRef.current) {
      void fetchFeed(true);
    }
  }, [feedLoading, fetchFeed]);

  const updatePost = useCallback((postId: string, patch: Partial<PostCardData>) => {
    setFeedItems((prev) =>
      prev.map((p) => (feedCardMatchesPostId(p, postId) ? { ...p, ...patch } : p))
    );
  }, []);

  const removePost = useCallback((postId: number) => {
    const id = String(postId);
    setFeedItems((prev) => prev.filter((p) => p.id !== id));
    setFeedTotal((t) => Math.max(0, t - 1));
  }, []);

  const prependFeedPost = useCallback((post: import("../api/profile.api").ProfilePostItem, userName: string) => {
    const card = profilePostToCardData(post, userName);
    card.timeAgo = timeAgo(post.createdAt);
    setFeedItems((prev) => {
      if (prev.some((p) => p.id === card.id)) return prev;
      return [card, ...prev];
    });
    setFeedTotal((t) => t + 1);
  }, []);

  useEffect(() => {
    return subscribePostSync((event) => {
      if (event.type === "deleted") removePost(event.postId);
      else if (event.type === "created") {
        const name = summaryRef.current?.user?.name ?? "You";
        prependFeedPost(event.post, name);
      } else if (event.type === "updated") {
        const patch: Partial<PostCardData> = {};
        if (event.patch.likeCount !== undefined) patch.likeCount = event.patch.likeCount;
        if (event.patch.commentCount !== undefined) patch.commentCount = event.patch.commentCount;
        if (event.patch.likedByMe !== undefined) patch.likedByMe = event.patch.likedByMe;
        if (event.patch.savedByMe !== undefined) patch.savedByMe = event.patch.savedByMe;
        if (Object.keys(patch).length > 0) {
          updatePost(String(event.postId), patch);
        }
      }
    });
  }, [removePost, prependFeedPost, updatePost]);

  const setFeedSortMode = useCallback(
    (sort: "recent" | "popular") => {
      feedSortRef.current = sort;
      setFeedSort(sort);
      fetchFeed(false);
    },
    [fetchFeed]
  );

  const retrySummary = useCallback(
    () => fetchSummary({ background: summaryRef.current != null }),
    [fetchSummary]
  );
  const retryFeed = useCallback(() => fetchFeed(false), [fetchFeed]);

  const state: HomeState = {
    summary,
    summaryLoading,
    summaryError,
    feedItems,
    feedTotal,
    feedLoading,
    feedLoadingMore,
    feedError,
    feedSort,
    feedNextCursor
  };

  return {
    state,
    refetchAll,
    loadMoreFeed,
    updatePost,
    removePost,
    prependFeedPost,
    setFeedSortMode,
    retrySummary,
    retryFeed
  };
}
