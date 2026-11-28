import { api } from "./client";
import { CacheKeys, cachedGet } from "./requestCache";

/** Soft freshness for automatic Home re-entry (explicit pull uses force: true). */
export const HOME_BOOTSTRAP_SOFT_REFRESH_MS = 15_000;

// ---------------------------------------------------------------------------
// Types (match backend DTOs – no email/mobile)
// ---------------------------------------------------------------------------

export type HomeUserBasic = {
  name: string;
  profileImage: string | null;
  verified: boolean;
  community?: string | null;
  kulam?: string | null;
};

export type QuickActionCounts = {
  totalPosts: number;
  openJobs: number;
  marketplaceItems: number;
  matrimonyProfiles: number;
  helpingHandRequests: number;
  communityUpdates: number;
};

export type HomeSummaryResponse = {
  user: HomeUserBasic;
  quickActionCounts: QuickActionCounts;
  unreadNotificationsCount: number;
  unreadMessagesCount: number;
};

export type FeedAuthor = {
  userId: number;
  username: string | null;
  name: string;
  profileImage: string | null;
  verified: boolean;
};

export type FeedItem = {
  captionOnly?: boolean;
  mediaAttachments?: import("./posts.api").PostAttachment[];
  postId: number;
  postType: string;
  title: string;
  description: string | null;
  mediaUrl: string | null;
  mediaType?: "image" | "video" | "none";
  mediaUrlThumb?: string | null;
  mediaUrlMedium?: string | null;
  mediaUrlFull?: string | null;
  thumbnailUrl?: string | null;
  videoDuration?: number | null;
  mimeType?: string | null;
  fileSize?: number | null;
  createdAt: string;
  author: FeedAuthor;
  counts: { likes: number; comments: number };
  likedByMe?: boolean;
  liked_by_me?: boolean;
  savedByMe?: boolean;
  engagementScore?: number;
  isTrending?: boolean;
  jobStatus?: string | null;
  jobCompany?: string | null;
  jobCategory?: string | null;
  jobLocation?: string | null;
  jobEmploymentType?: string | null;
  jobWorkMode?: string | null;
  jobExperience?: string | null;
  jobSkills?: string[] | null;
  jobSalaryMin?: number | null;
  jobSalaryMax?: number | null;
  jobApplicationDeadline?: string | null;
  jobVacancies?: number | null;
  jobApplicationCount?: number;
  jobInterestedByMe?: boolean;
  jobApplicationStatus?: string | null;
  marketplaceStatus?: string | null;
  marketplaceIntent?: string | null;
  marketplaceCategory?: string | null;
  marketplaceCondition?: string | null;
  marketplacePrice?: number | null;
  marketplaceNegotiable?: boolean;
  marketplaceDistrict?: string | null;
  marketplaceExpiresAt?: string | null;
  marketplaceGallery?: string[];
  marketplaceFeatured?: boolean;
  marketplacePhotoCount?: number;
  helpStatus?: string | null;
  helpCategory?: string | null;
  helpUrgency?: string | null;
  helpLocation?: string | null;
  helpExpiresAt?: string | null;
  helpGallery?: string[];
  helpHelperCount?: number;
  isRepost?: boolean;
  originalPostId?: number | null;
  originalAuthor?: FeedAuthor | null;
  repostedBy?: FeedAuthor | null;
  repostedByMe?: boolean;
};

export type FeedQueryParams = {
  page?: number;
  limit: number;
  cursor?: number | string;
  sort?: "recent" | "popular" | "personalized";
  postType?: string;
  jobStatus?: "open" | "closed" | "expired" | "all";
  q?: string;
  jobLocation?: string;
  jobEmploymentType?: string;
  jobWorkMode?: string;
  jobCategory?: string;
  jobExperience?: string;
  jobSalaryMin?: number;
  jobSalaryMax?: number;
  marketplaceStatus?:
    | "live"
    | "pending"
    | "changes"
    | "rejected"
    | "sold"
    | "hidden"
    | "expired"
    | "archived"
    | "all";
  marketplaceCategory?: string;
  marketplaceDistrict?: string;
  marketplaceIntent?: string;
  marketplaceCondition?: string;
  marketplacePriceMin?: number;
  marketplacePriceMax?: number;
  helpCategory?: string;
  helpStatus?: "open" | "in_progress" | "completed" | "cancelled" | "all";
  mine?: boolean;
  saved?: boolean;
};

export type FeedResponse = {
  items: FeedItem[];
  page: number;
  limit: number;
  total: number;
  nextCursor?: number | string | null;
  sort?: "recent" | "popular" | "personalized";
};

export type HighlightItem = {
  postId: number;
  postType: string;
  title: string;
  description: string | null;
  mediaUrl: string | null;
  createdAt: string;
  pinned?: boolean;
  urgent?: boolean;
  meetupAt?: string | null;
};

export type HighlightsResponse = {
  pinnedAnnouncements: HighlightItem[];
  upcomingMeetups: HighlightItem[];
  urgentHelpRequests: HighlightItem[];
};

// ---------------------------------------------------------------------------
// API functions – all require JWT (token attached by client interceptor)
// ---------------------------------------------------------------------------

/** GET /api/home/summary – user info, quick action counts, unread notifications/messages */
export async function getHomeSummary(): Promise<HomeSummaryResponse> {
  const { data } = await api.get<{ ok: boolean } & HomeSummaryResponse>("/home/summary");
  if (!data.ok) throw new Error("Failed to load home summary");
  const u = data.user as Record<string, unknown> | undefined;
  const profileImage = u && (u.profileImage ?? u.profile_image);
  const user: HomeUserBasic = {
    name: (u?.name as string) ?? "User",
    profileImage: typeof profileImage === "string" ? profileImage : null,
    verified: !!(u?.verified ?? false)
  };
  return {
    user,
    quickActionCounts: data.quickActionCounts!,
    unreadNotificationsCount: data.unreadNotificationsCount ?? 0,
    unreadMessagesCount: data.unreadMessagesCount ?? 0
  };
}

export type HomeBootstrapUnread = {
  total: number;
  social: number;
  matrimony: number;
  messages: number;
  community: number;
  system: number;
};

export type HomeBootstrapResponse = {
  summary: HomeSummaryResponse;
  feed: FeedResponse;
  stories: { groups: unknown[] };
  unread: HomeBootstrapUnread;
};

/**
 * GET /api/home/bootstrap — cold-start / refresh: summary + feed page1 + stories tray + unread.
 * Falls back to separate calls if the endpoint is missing (older servers).
 *
 * In-flight callers coalesce via requestCache; soft TTL applies unless `force`.
 */
export async function getHomeBootstrap(
  limit = 6,
  opts?: { force?: boolean }
): Promise<HomeBootstrapResponse> {
  const force = opts?.force === true;
  return cachedGet(
    `${CacheKeys.homeBootstrap}:${limit}`,
    () => fetchHomeBootstrapNetwork(limit),
    {
      force,
      ttlMs: force ? 0 : HOME_BOOTSTRAP_SOFT_REFRESH_MS
    }
  );
}

async function fetchHomeBootstrapNetwork(limit: number): Promise<HomeBootstrapResponse> {
  try {
    const { data } = await api.get<{
      ok: boolean;
      summary?: HomeSummaryResponse;
      feed?: FeedResponse;
      stories?: { groups: unknown[] };
      unread?: HomeBootstrapUnread;
    }>("/home/bootstrap", { params: { limit } });
    if (!data.ok || !data.summary || !data.feed) {
      throw new Error("Invalid home bootstrap payload");
    }
    const summary = await normalizeSummary(data.summary);
    return {
      summary,
      feed: {
        items: data.feed.items ?? [],
        page: data.feed.page ?? 1,
        limit: data.feed.limit ?? limit,
        total: data.feed.total ?? 0,
        nextCursor: data.feed.nextCursor ?? null,
        sort: data.feed.sort ?? "recent"
      },
      stories: { groups: data.stories?.groups ?? [] },
      unread: data.unread ?? {
        total: summary.unreadNotificationsCount,
        social: 0,
        matrimony: 0,
        messages: 0,
        community: 0,
        system: 0
      }
    };
  } catch (e: unknown) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status !== 404) throw e;
    // Older API without /home/bootstrap — preserve behavior with parallel GETs.
    const [summary, feed] = await Promise.all([
      getHomeSummary(),
      getFeed({ page: 1, limit, sort: "recent" })
    ]);
    return {
      summary,
      feed,
      stories: { groups: [] },
      unread: {
        total: summary.unreadNotificationsCount,
        social: 0,
        matrimony: 0,
        messages: 0,
        community: 0,
        system: 0
      }
    };
  }
}

function normalizeSummary(data: HomeSummaryResponse): Promise<HomeSummaryResponse> {
  const u = data.user as Record<string, unknown> | undefined;
  const profileImage = u && (u.profileImage ?? u.profile_image);
  return Promise.resolve({
    user: {
      name: (u?.name as string) ?? "User",
      profileImage: typeof profileImage === "string" ? profileImage : null,
      verified: !!(u?.verified ?? false)
    },
    quickActionCounts: data.quickActionCounts!,
    unreadNotificationsCount: data.unreadNotificationsCount ?? 0,
    unreadMessagesCount: data.unreadMessagesCount ?? 0
  });
}

/** GET /api/home/quick-actions – module counters only */
export async function getQuickActions(): Promise<QuickActionCounts> {
  const { data } = await api.get<{ ok: boolean } & QuickActionCounts>("/home/quick-actions");
  if (!data.ok) throw new Error("Failed to load quick actions");
  return {
    totalPosts: data.totalPosts ?? 0,
    openJobs: data.openJobs ?? 0,
    marketplaceItems: data.marketplaceItems ?? 0,
    matrimonyProfiles: data.matrimonyProfiles ?? 0,
    helpingHandRequests: data.helpingHandRequests ?? 0,
    communityUpdates: data.communityUpdates ?? 0
  };
}

/** GET /api/home/feed – ranked community feed (cursor or page) */
export async function getFeed(params: FeedQueryParams): Promise<FeedResponse> {
  const { data } = await api.get<{ ok: boolean } & FeedResponse>("/home/feed", {
    params: {
      limit: params.limit,
      sort: params.sort ?? "recent",
      ...(params.postType ? { postType: params.postType } : {}),
      ...(params.jobStatus ? { jobStatus: params.jobStatus } : {}),
      ...(params.q?.trim() ? { q: params.q.trim() } : {}),
      ...(params.jobLocation?.trim() ? { jobLocation: params.jobLocation.trim() } : {}),
      ...(params.jobEmploymentType ? { jobEmploymentType: params.jobEmploymentType } : {}),
      ...(params.jobWorkMode ? { jobWorkMode: params.jobWorkMode } : {}),
      ...(params.jobCategory?.trim() ? { jobCategory: params.jobCategory.trim() } : {}),
      ...(params.jobExperience?.trim() ? { jobExperience: params.jobExperience.trim() } : {}),
      ...(params.jobSalaryMin != null ? { jobSalaryMin: params.jobSalaryMin } : {}),
      ...(params.jobSalaryMax != null ? { jobSalaryMax: params.jobSalaryMax } : {}),
      ...(params.marketplaceStatus ? { marketplaceStatus: params.marketplaceStatus } : {}),
      ...(params.marketplaceCategory ? { marketplaceCategory: params.marketplaceCategory } : {}),
      ...(params.marketplaceDistrict?.trim()
        ? { marketplaceDistrict: params.marketplaceDistrict.trim() }
        : {}),
      ...(params.marketplaceIntent ? { marketplaceIntent: params.marketplaceIntent } : {}),
      ...(params.marketplaceCondition ? { marketplaceCondition: params.marketplaceCondition } : {}),
      ...(params.marketplacePriceMin != null
        ? { marketplacePriceMin: params.marketplacePriceMin }
        : {}),
      ...(params.marketplacePriceMax != null
        ? { marketplacePriceMax: params.marketplacePriceMax }
        : {}),
      ...(params.helpCategory ? { helpCategory: params.helpCategory } : {}),
      ...(params.helpStatus ? { helpStatus: params.helpStatus } : {}),
      ...(params.mine ? { mine: "1" } : {}),
      ...(params.saved ? { saved: "1" } : {}),
      ...(params.cursor != null ? { cursor: params.cursor } : { page: params.page ?? 1 })
    }
  });
  if (!data.ok) throw new Error("Failed to load feed");
  return {
    items: data.items ?? [],
    page: data.page ?? params.page ?? 1,
    limit: data.limit ?? params.limit,
    total: data.total ?? 0,
    nextCursor: data.nextCursor ?? null,
    sort: data.sort ?? params.sort ?? "recent"
  };
}

/** GET /api/home/highlights – pinned announcements, upcoming meetups, urgent help */
export async function getHighlights(): Promise<HighlightsResponse> {
  const { data } = await api.get<{ ok: boolean } & HighlightsResponse>("/home/highlights");
  if (!data.ok) throw new Error("Failed to load highlights");
  return {
    pinnedAnnouncements: data.pinnedAnnouncements ?? [],
    upcomingMeetups: data.upcomingMeetups ?? [],
    urgentHelpRequests: data.urgentHelpRequests ?? []
  };
}
