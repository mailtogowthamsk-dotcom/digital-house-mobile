import { PostAttachmentCarousel } from "./PostAttachmentCarousel";
/**
 * Content-first feed post — Instagram-style video (full-bleed + overlay header).
 */

import React, { useMemo, useRef, useCallback, useEffect, memo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { PostMedia } from "./PostMedia";
import { PostHeader } from "./PostHeader";
import { PostCaption } from "./PostCaption";
import { PostActions } from "./PostActions";
import { PostLikeBurst, usePostLikeBurst } from "./PostLikeBurst";
import { CommentPreview } from "./CommentPreview";
import { JobFeedBlock } from "./JobFeedBlock";
import { MarketplaceFeedBlock } from "./MarketplaceFeedBlock";
import { HelpFeedBlock } from "./HelpFeedBlock";
import { MarketplaceGallery } from "../marketplace/MarketplaceGallery";
import { useTheme } from "../../theme/ThemeContext";
import { feedCardShadow } from "../../theme/feedStyles";

export type PostCardData = {
  id: string;
  userName: string;
  authorUserId?: number;
  authorUsername?: string | null;
  userAvatarUri?: string | null;
  timeAgo: string;
  postType: string;
  title: string;
  description: string;
  imageUri?: string | null;
  /** Extra signed image URLs if primary fails (medium / full / thumb). */
  imageUriFallbacks?: string[];
  /** Marketplace / help multi-photo gallery (feed swipe). */
  galleryUrls?: string[];
  captionOnly?: boolean;
  mediaAttachments?: import("../../api/posts.api").PostAttachment[];
  mediaType?: "image" | "video" | "none" | string | null;
  thumbnailUrl?: string | null;
  videoDuration?: number | null;
  isMediaActive?: boolean;
  isMediaPreload?: boolean;
  /** Keep previous video player mounted for instant scroll-back (disk cache warm). */
  isMediaRetain?: boolean;
  likeCount: number;
  commentCount: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  isTrending?: boolean;
  engagementScore?: number;
  isRepost?: boolean;
  originalAuthorName?: string | null;
  originalPostId?: number | null;
  repostedByName?: string | null;
  repostedByUserId?: number | null;
  repostedByMe?: boolean;
  isVerified?: boolean;
  audience?: string | null;
  firstLikerName?: string | null;
  /** JOB feed enrichment (never includes phone). */
  jobCompany?: string | null;
  jobLocation?: string | null;
  jobEmploymentType?: string | null;
  jobWorkMode?: string | null;
  jobExperience?: string | null;
  jobSkills?: string[] | null;
  jobSalaryMin?: number | null;
  jobSalaryMax?: number | null;
  jobStatus?: string | null;
  jobInterestedByMe?: boolean;
  jobApplicationStatus?: string | null;
  jobApplicationDeadline?: string | null;
  /** MARKETPLACE feed enrichment. */
  marketplaceIntent?: string | null;
  marketplaceCategory?: string | null;
  marketplaceCondition?: string | null;
  marketplacePrice?: number | null;
  marketplaceNegotiable?: boolean;
  marketplaceDistrict?: string | null;
  /** HELP_REQUEST feed enrichment. */
  helpStatus?: string | null;
  helpCategory?: string | null;
  helpUrgency?: string | null;
  helpLocation?: string | null;
  helpExpiresAt?: string | null;
  helpHelperCount?: number | null;
};

const DOUBLE_TAP_DELAY_MS = 280;

function isVideoPost(post: PostCardData): boolean {
  const t = (post.mediaType || "").toLowerCase();
  if (t === "video") return true;
  if (post.imageUri && /\.(mp4|mov|m4v)(\?|$)/i.test(post.imageUri)) return true;
  return false;
}

type PostCardProps = {
  fullWidth?: boolean;
  post: PostCardData;
  /** Prefer separate flags over mutating `post` — keeps React.memo effective. */
  isMediaActive?: boolean;
  isMediaPreload?: boolean;
  isMediaRetain?: boolean;
  onPress?: () => void;
  onAuthorPress?: () => void;
  onDoubleTap?: () => void;
  onLikePress?: () => void;
  onLikeCountPress?: () => void;
  onCommentPress?: () => void;
  onSavePress?: () => void;
  onSharePress?: () => void;
  onMenuPress?: () => void;
  onActivateMedia?: (postId: string) => void;
  /** JOB: open PostDetail for this job id. */
  onViewJob?: () => void;
  /** MARKETPLACE: open PostDetail for this listing. */
  onViewMarketplace?: () => void;
  /** HELP_REQUEST: open PostDetail for this help request. */
  onViewHelp?: () => void;
};

function PostCardInner({
  fullWidth = false,
  post,
  isMediaActive: isMediaActiveProp,
  isMediaPreload: isMediaPreloadProp,
  isMediaRetain: isMediaRetainProp,
  onAuthorPress,
  onDoubleTap,
  onLikePress,
  onLikeCountPress,
  onCommentPress,
  onSavePress,
  onSharePress,
  onMenuPress,
  onActivateMedia,
  onViewJob,
  onViewMarketplace,
  onViewHelp
}: PostCardProps) {
  const { colors, mode } = useTheme();
  const lastTapTime = useRef(0);
  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { onMediaLayout, play: playLikeBurst, likePulse, ...heart } = usePostLikeBurst();

  const carousel = post.mediaAttachments && post.mediaAttachments.length > 1 ? post.mediaAttachments : null;
  const video = !carousel && isVideoPost(post);
  const isJob = (post.postType || "").toLowerCase() === "job";
  const isMarketplace = (post.postType || "").toLowerCase() === "marketplace";
  const isHelp = (post.postType || "").toLowerCase() === "help request";
  const hasImage =
    !video && (Boolean(post.imageUri) || (post.galleryUrls?.length ?? 0) > 0);
  const isMediaActive = isMediaActiveProp ?? Boolean(post.isMediaActive);
  const isMediaPreload = isMediaPreloadProp ?? Boolean(post.isMediaPreload);
  const isMediaRetain = isMediaRetainProp ?? Boolean(post.isMediaRetain);

  const triggerDoubleTapLike = useCallback(
    (x: number, y: number) => {
      if (!onDoubleTap) return;
      playLikeBurst(x, y);
      if (!post.likedByMe) onDoubleTap();
    },
    [onDoubleTap, playLikeBurst, post.likedByMe]
  );

  const onRequestPlay = useCallback(() => {
    onActivateMedia?.(post.id);
  }, [onActivateMedia, post.id]);
  const handleImageRegionPress = useCallback(
    (ev: { nativeEvent: { locationX: number; locationY: number } }) => {
      if (video) return;
      const now = Date.now();
      const x = ev.nativeEvent.locationX;
      const y = ev.nativeEvent.locationY;
      if (onDoubleTap && now - lastTapTime.current < DOUBLE_TAP_DELAY_MS) {
        if (singleTapTimer.current) {
          clearTimeout(singleTapTimer.current);
          singleTapTimer.current = null;
        }
        lastTapTime.current = 0;
        triggerDoubleTapLike(x, y);
        return;
      }
      lastTapTime.current = now;
      singleTapTimer.current = setTimeout(() => {
        singleTapTimer.current = null;
      }, DOUBLE_TAP_DELAY_MS);
    },
    [video, onDoubleTap, triggerDoubleTapLike]
  );

  useEffect(
    () => () => {
      if (singleTapTimer.current) clearTimeout(singleTapTimer.current);
    },
    []
  );

  const s = useMemo(
    () =>
      StyleSheet.create({
        card: {
          backgroundColor: fullWidth || mode === "dark" ? colors.surface : "rgba(255,255,255,0.92)",
          marginHorizontal: fullWidth ? 0 : 6,
          marginBottom: fullWidth ? 8 : 10,
          borderRadius: fullWidth ? 0 : 18,
          overflow: "hidden",
          borderWidth: fullWidth ? 0 : StyleSheet.hairlineWidth,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: mode === "dark" ? colors.border : "rgba(15,23,42,0.05)",
          ...(fullWidth ? undefined : feedCardShadow(mode))
        },
        cardVideo: {
          // Match video chrome so rounded corners don’t flash white gaps
          backgroundColor: "#0B1220",
          borderWidth: 0,
          borderColor: "transparent"
        },
        repost: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: video ? 8 : 0,
          backgroundColor: fullWidth || mode === "dark" ? colors.surface : "rgba(255,255,255,0.92)"
        },
        videoStage: {
          position: "relative",
          width: "100%",
          backgroundColor: "#0B1220",
          overflow: "hidden"
        },
        videoFooter: {
          backgroundColor: fullWidth || mode === "dark" ? colors.surface : "rgba(255,255,255,0.92)",
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0
        },
        mediaFooter: {
          paddingBottom: 6
        },
        videoHeader: {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 6
        },
        videoScrim: {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 110,
          zIndex: 5
        },
        mediaPad: {
          paddingHorizontal: 0,
          marginTop: 0,
          marginBottom: 0
        },
        mediaClip: {
          borderRadius: 0,
          overflow: "hidden",
          backgroundColor: colors.surfaceElevated
        },
      }),
    [colors, mode, video, fullWidth]
  );

  const heartLayer = onDoubleTap ? <PostLikeBurst {...heart} /> : null;

  const header = (
    <PostHeader
      userName={post.userName}
      authorUsername={post.authorUsername}
      userAvatarUri={post.userAvatarUri}
      timeAgo={post.timeAgo}
      communityTag={post.postType}
      isVerified={Boolean(post.isVerified)}
      isTrending={Boolean(post.isTrending)}
      onAuthorPress={onAuthorPress}
      onMenuPress={onMenuPress}
      variant={video ? "overlay" : hasImage ? "compact" : "default"}
    />
  );

  const jobBlock = isJob ? (
    <JobFeedBlock
      job={{
        title: post.title,
        description: post.description,
        jobCompany: post.jobCompany,
        jobLocation: post.jobLocation,
        jobEmploymentType: post.jobEmploymentType,
        jobWorkMode: post.jobWorkMode,
        jobExperience: post.jobExperience,
        jobSkills: post.jobSkills,
        jobSalaryMin: post.jobSalaryMin,
        jobSalaryMax: post.jobSalaryMax,
        jobStatus: post.jobStatus,
        jobInterestedByMe: post.jobInterestedByMe,
        jobApplicationStatus: post.jobApplicationStatus,
        jobApplicationDeadline: post.jobApplicationDeadline,
        timeAgo: post.timeAgo
      }}
      onViewJob={onViewJob}
    />
  ) : null;

  const marketplaceBlock = isMarketplace ? (
    <MarketplaceFeedBlock
      listing={{
        title: post.title,
        description: post.description,
        marketplaceIntent: post.marketplaceIntent,
        marketplaceCategory: post.marketplaceCategory,
        marketplaceCondition: post.marketplaceCondition,
        marketplacePrice: post.marketplacePrice,
        marketplaceNegotiable: post.marketplaceNegotiable,
        marketplaceDistrict: post.marketplaceDistrict,
        timeAgo: post.timeAgo
      }}
      onViewListing={onViewMarketplace}
      compact={hasImage}
    />
  ) : null;

  const helpBlock = isHelp ? (
    <HelpFeedBlock
      help={{
        title: post.title,
        description: post.description,
        helpCategory: post.helpCategory,
        helpUrgency: post.helpUrgency,
        helpStatus: post.helpStatus,
        helpLocation: post.helpLocation,
        helpExpiresAt: post.helpExpiresAt,
        helpHelperCount: post.helpHelperCount,
        timeAgo: post.timeAgo
      }}
      onViewHelp={onViewHelp}
      compact={hasImage}
    />
  ) : null;

  const hasVisualMedia = !!carousel || hasImage || video;
  const compactMediaFooter = fullWidth && hasVisualMedia;
  const caption = (
    <PostCaption
      title={post.captionOnly ? undefined : post.title}
      description={post.description}
      maxLines={hasVisualMedia ? 2 : 3}
      compact={compactMediaFooter || (!fullWidth && hasVisualMedia)}
      feedReading={fullWidth}
    />
  );
  const comments = compactMediaFooter ? null : (
    <CommentPreview
      likeCount={post.likeCount}
      commentCount={post.commentCount}
      firstLikerName={post.firstLikerName}
      onLikeCountPress={onLikeCountPress}
      onViewComments={onCommentPress}
      compact
    />
  );
  const actions = (
    <PostActions
      likePulse={likePulse}
      compact={fullWidth || hasVisualMedia}
      likedByMe={post.likedByMe}
      savedByMe={post.savedByMe}
      likeCount={post.likeCount}
      commentCount={post.commentCount}
      onLikePress={onLikePress}
      onLikeCountPress={onLikeCountPress}
      onCommentPress={onCommentPress}
      onSharePress={onSharePress}
      onSavePress={onSavePress}
    />
  );

  return (
    <View style={[s.card, video && s.cardVideo]}>
      {post.isRepost ? (
        <View style={s.repost}>
          <Ionicons name="repeat" size={14} color={colors.textSecondary} />
          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.textSecondary }}>
            {post.repostedByName ? `${post.repostedByName} reposted` : "Reposted"}
          </Text>
        </View>
      ) : null}

      {video && post.imageUri ? (
        <View style={s.videoStage} onLayout={onMediaLayout}>
          <PostMedia
            mediaUrl={post.imageUri}
            mediaType={post.mediaType}
            thumbnailUrl={post.thumbnailUrl}
            videoDuration={post.videoDuration}
            isActive={isMediaActive}
            isPreload={isMediaPreload}
            isRetain={isMediaRetain}
            feedMode
            cornerRadius={0}
            onRequestPlay={onRequestPlay}
            onDoubleTapLike={onDoubleTap ? triggerDoubleTapLike : undefined}
          />
          <LinearGradient
            colors={["rgba(0,0,0,0.55)", "rgba(0,0,0,0.2)", "transparent"]}
            locations={[0, 0.55, 1]}
            style={s.videoScrim}
            pointerEvents="none"
          />
          <View style={s.videoHeader} pointerEvents="box-none">
            {header}
          </View>
          {heartLayer}
        </View>
      ) : (
        <View>
          {header}
          {carousel ? (
            <View style={s.mediaPad}>
              <View style={s.mediaClip}>
                <PostAttachmentCarousel
                  items={carousel}
                  onMediaLayout={onMediaLayout}
                  active={isMediaActive}
                  onRequestPlay={onRequestPlay}
                  onDoubleTapLike={onDoubleTap ? triggerDoubleTapLike : undefined}
                />
                {heartLayer}
              </View>
            </View>
          ) : post.galleryUrls && post.galleryUrls.length > 1 ? (
            <View style={s.mediaPad}>
              <View style={s.mediaClip}>
                {/* Outside Pressable so horizontal swipe is not swallowed by double-tap handler. */}
                <MarketplaceGallery urls={post.galleryUrls} />
              </View>
            </View>
          ) : post.imageUri ? (
            <View style={s.mediaPad}>
              <View style={s.mediaClip} onLayout={onMediaLayout}>
                <PostMedia
                  mediaUrl={post.imageUri}
                  mediaUrlFallbacks={post.imageUriFallbacks}
                  mediaType={post.mediaType}
                  thumbnailUrl={post.thumbnailUrl}
                  videoDuration={post.videoDuration}
                  isActive={isMediaActive}
                  isPreload={isMediaPreload}
                  isRetain={isMediaRetain}
                  feedMode
                  fullWidthImage={fullWidth}
                  cornerRadius={0}
                />
                {onDoubleTap ? (
                  <Pressable style={StyleSheet.absoluteFill} onPress={handleImageRegionPress} accessible={false} />
                ) : null}
                {heartLayer}
              </View>
            </View>
          ) : null}
        </View>
      )}

      <View style={[video && s.videoFooter, hasVisualMedia && !compactMediaFooter && s.mediaFooter]}>
        {isJob ? (
          <>
            {jobBlock}
            {comments}
            <PostActions
              likePulse={likePulse}
              compact={hasImage || video}
              likedByMe={post.likedByMe}
              savedByMe={post.savedByMe}
              likeCount={post.likeCount}
              commentCount={post.commentCount}
              onLikePress={onLikePress}
              onLikeCountPress={onLikeCountPress}
              onCommentPress={onCommentPress}
              onSharePress={onSharePress}
              onSavePress={onSavePress}
            />
          </>
        ) : isMarketplace ? (
          <>
            {marketplaceBlock}
            {comments}
            <PostActions
              likePulse={likePulse}
              compact={hasImage || video}
              likedByMe={post.likedByMe}
              savedByMe={post.savedByMe}
              likeCount={post.likeCount}
              commentCount={post.commentCount}
              onLikePress={onLikePress}
              onLikeCountPress={onLikeCountPress}
              onCommentPress={onCommentPress}
              onSharePress={onSharePress}
              onSavePress={onSavePress}
            />
          </>
        ) : isHelp ? (
          <>
            {helpBlock}
            {comments}
            <PostActions
              likePulse={likePulse}
              compact={hasImage || video}
              likedByMe={post.likedByMe}
              savedByMe={post.savedByMe}
              likeCount={post.likeCount}
              commentCount={post.commentCount}
              onLikePress={onLikePress}
              onLikeCountPress={onLikeCountPress}
              onCommentPress={onCommentPress}
              onSharePress={onSharePress}
              onSavePress={onSavePress}
            />
          </>
        ) : (
          <>
            {(fullWidth || !hasVisualMedia) && caption}
            {!fullWidth && !hasVisualMedia && comments}
            {actions}
            {!fullWidth && hasVisualMedia && caption}
            {(fullWidth || hasVisualMedia) && comments}
          </>
        )}
      </View>
    </View>
  );
}

export const PostCard = memo(PostCardInner, (prev, next) => {
  const a = prev.post;
  const b = next.post;
  if (
    a !== b ||
    prev.fullWidth !== next.fullWidth ||
    prev.onAuthorPress !== next.onAuthorPress ||
    prev.onDoubleTap !== next.onDoubleTap ||
    prev.onLikePress !== next.onLikePress ||
    prev.onLikeCountPress !== next.onLikeCountPress ||
    prev.onCommentPress !== next.onCommentPress ||
    prev.onSavePress !== next.onSavePress ||
    prev.onSharePress !== next.onSharePress ||
    prev.onMenuPress !== next.onMenuPress ||
    prev.onViewJob !== next.onViewJob ||
    prev.onViewMarketplace !== next.onViewMarketplace ||
    prev.onViewHelp !== next.onViewHelp
  ) {
    return false;
  }
  if (!isVideoPost(a) && !a.mediaAttachments?.some((item) => item.mediaType === "video")) return true;
  return (
    prev.isMediaActive === next.isMediaActive &&
    prev.isMediaPreload === next.isMediaPreload &&
    prev.isMediaRetain === next.isMediaRetain
  );
});
