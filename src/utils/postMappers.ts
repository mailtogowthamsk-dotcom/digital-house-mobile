import type { ProfilePostItem } from "../api/profile.api";
import type { PostDetailResponse } from "../api/posts.api";
import type { MemberPostItem } from "../api/users.api";
import type { FeedItem } from "../api/home.api";
import type { PostCardData } from "../components/home/PostCard";
import { timeAgo } from "./timeAgo";
import { getImageUrl } from "../api/client";
import { preferFeedImageUrl, preferThumbUrl, feedImageFallbackUrls } from "./mediaVariantUrls";

const POST_TYPE_LABELS: Record<string, string> = {
  ANNOUNCEMENT: "Announcement",
  JOB: "Job",
  MARKETPLACE: "Marketplace",
  MATRIMONY: "Matrimony",
  ACHIEVEMENT: "Achievement",
  MEETUP: "Meetup",
  HELP_REQUEST: "Help Request",
  ENTERTAINMENT: "Entertainment"
};

export function feedCardMatchesPostId(
  card: { id: string; originalPostId?: number | null },
  postId: string | number
): boolean {
  const id = String(postId);
  return card.id === id || (card.originalPostId != null && String(card.originalPostId) === id);
}

export function formatPostType(postType: string): string {
  const key = postType.trim().toUpperCase();
  return POST_TYPE_LABELS[key] ?? postType;
}

export function postDetailToProfileItem(post: PostDetailResponse): ProfilePostItem {
  const typeLabel = formatPostType(post.post_type);
  return {
    postId: post.id,
    postType: typeLabel,
    title: post.title,
    description: post.description,
    mediaUrl: post.media_url,
    mediaType: post.media_type,
    thumbnailUrl: post.thumbnail_url,
    videoDuration: post.video_duration,
    mediaAttachments: post.media_attachments,
    captionOnly: post.caption_only,
    createdAt: post.created_at,
    visibility: "Community",
    status: post.job_status === "CLOSED" ? "Closed" : "Active",
    counts: {
      likes: post.like_count,
      comments: post.comment_count,
      views: 0
    },
    likedByMe: post.liked_by_me,
    savedByMe: post.saved_by_me ?? false
  };
}

export function profilePostToCardData(
  post: ProfilePostItem,
  userName: string,
  userAvatarUri?: string | null
): PostCardData {
  return {
    id: String(post.postId),
    userName,
    userAvatarUri: userAvatarUri ?? null,
    timeAgo: timeAgo(post.createdAt),
    postType: post.postType,
    title: post.title,
    description: post.description ?? "",
    imageUri: preferFeedImageUrl({ mediaUrl: post.mediaUrl }),
    mediaType: post.mediaType,
    thumbnailUrl: post.thumbnailUrl,
    videoDuration: post.videoDuration,
    mediaAttachments: post.mediaAttachments,
    captionOnly: post.captionOnly,
    likeCount: post.counts.likes,
    commentCount: post.counts.comments,
    likedByMe: post.likedByMe,
    savedByMe: post.savedByMe,
    isTrending: false
  };
}

export function memberPostToCardData(
  post: MemberPostItem,
  userName: string,
  userAvatarUri?: string | null
): PostCardData {
  const isRepost = post.isRepost ?? false;
  const originalName = post.originalAuthorName?.trim() || null;
  return {
    id: String(post.postId),
    userName: isRepost && originalName ? originalName : userName,
    authorUserId: isRepost ? post.originalAuthorUserId ?? undefined : undefined,
    userAvatarUri: isRepost
      ? getImageUrl(post.originalAuthorProfileImage) ?? userAvatarUri ?? null
      : userAvatarUri ?? null,
    timeAgo: timeAgo(post.createdAt),
    postType: formatPostType(post.postType),
    title: post.title,
    description: post.description ?? "",
    imageUri: preferFeedImageUrl({
      mediaUrl: post.mediaUrl,
      mediaType: post.mediaType ?? null
    }),
    mediaType: post.mediaType ?? null,
    thumbnailUrl: preferThumbUrl({
      thumbnailUrl: post.thumbnailUrl ?? null,
      mediaUrl: post.mediaUrl
    }),
    videoDuration: post.videoDuration ?? null,
    likeCount: post.counts.likes,
    commentCount: post.counts.comments,
    likedByMe: post.likedByMe,
    savedByMe: post.savedByMe,
    isTrending: false,
    isRepost,
    originalAuthorName: originalName,
    originalPostId: post.originalPostId ?? null,
    repostedByName: isRepost ? userName : null,
    repostedByMe: post.repostedByMe ?? isRepost
  };
}

/** Map feed/explore API items into PostCard props. */
export function feedItemToPostCard(item: FeedItem): PostCardData {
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
    userAvatarUri: getImageUrl(item.author.profileImage),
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
