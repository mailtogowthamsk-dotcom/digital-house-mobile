import { api } from "./client";
import { cachedGet, invalidateCachedGetPrefix } from "./requestCache";

const commentCachePrefix = (postId: number) => `post-comments:${postId}:`;

export type PostAuthor = {
  id: number;
  name: string;
  profile_image: string | null;
  verified: boolean;
};

export type PostAttachment = {
  url: string;
  mediaType: "image" | "video";
  thumbnailUrl: string | null;
  videoDuration: number | null;
};

export type PostDetailResponse = {
  caption_only?: boolean;
  media_attachments?: PostAttachment[];
  id: number;
  user_id: number;
  post_type: string;
  title: string;
  description: string | null;
  media_url: string | null;
  media_type?: "image" | "video" | "none";
  thumbnail_url?: string | null;
  video_duration?: number | null;
  mime_type?: string | null;
  file_size?: number | null;
  pinned: boolean;
  urgent: boolean;
  meetup_at: string | null;
  job_status: string | null;
  job_company?: string | null;
  job_category?: string | null;
  job_location?: string | null;
  job_employment_type?: string | null;
  job_work_mode?: string | null;
  job_experience?: string | null;
  job_skills?: string[];
  job_salary_min?: number | null;
  job_salary_max?: number | null;
  job_vacancies?: number | null;
  job_application_deadline?: string | null;
  /** Recruitment contact for this listing (detail only). Never personal account mobile by default. */
  job_contact_phone?: string | null;
  job_interested_by_me?: boolean;
  job_interest_count?: number;
  job_can_message_poster?: boolean;
  job_application_status?: string | null;
  job_interest_id?: number | null;
  job_listing_status?: string;
  job_accepting_applications?: boolean;
  marketplace_status?: string | null;
  marketplace_intent?: string | null;
  marketplace_category?: string | null;
  marketplace_condition?: string | null;
  marketplace_price?: number | null;
  marketplace_negotiable?: boolean;
  marketplace_district?: string | null;
  marketplace_admin_note?: string | null;
  marketplace_expires_at?: string | null;
  marketplace_gallery?: string[];
  marketplace_featured?: boolean;
  help_status?: string | null;
  help_category?: string | null;
  help_urgency?: string | null;
  help_location?: string | null;
  help_contact_phone?: string | null;
  help_gallery?: string[];
  help_expires_at?: string | null;
  help_extended_count?: number;
  help_resolved_at?: string | null;
  help_helper_count?: number;
  help_offered_by_me?: boolean;
  visibility?: "PUBLIC" | "CONNECTIONS";
  visibility_label?: string;
  created_at: string;
  updated_at: string;
  author: PostAuthor;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  saved_by_me?: boolean;
  is_repost?: boolean;
  original_post_id?: number | null;
  original_author?: PostAuthor | null;
  reposted_by?: PostAuthor | null;
  reposted_by_me?: boolean;
};

export type CommentItem = {
  id: number;
  post_id: number;
  user_id: number;
  parent_id: number | null;
  body: string;
  created_at: string;
  updated_at: string;
  author: PostAuthor;
  is_mine: boolean;
  reply_count: number;
  replies?: CommentItem[];
};

export type CommentsResponse = {
  items: CommentItem[];
  page: number;
  limit: number;
  total: number;
};

export type CreatePostPayload = {
  attachment_ids?: number[];
  create_request_id?: string;
  post_type: string;
  /** Distinguishes Home Feed composer from Jobs / Marketplace / Helping Hands. */
  creation_source?: "feed" | "jobs" | "marketplace" | "helping_hands";
  /** PUBLIC = Community (default); CONNECTIONS = Connections Only */
  visibility?: "PUBLIC" | "CONNECTIONS";
  title: string;
  description?: string | null;
  media_url?: string | null;
  media_type?: "image" | "video" | "none" | null;
  thumbnail_url?: string | null;
  video_duration?: number | null;
  mime_type?: string | null;
  file_size?: number | null;
  pinned?: boolean;
  urgent?: boolean;
  meetup_at?: string | null;
  job_status?: string | null;
  job_company?: string | null;
  job_location?: string | null;
  job_contact_phone?: string | null;
  job_employment_type?: string | null;
  job_work_mode?: string | null;
  job_experience?: string | null;
  job_skills?: string[];
  job_salary_min?: number | null;
  job_salary_max?: number | null;
  job_category?: string | null;
  job_vacancies?: number | null;
  job_application_deadline?: string | null;
  marketplace_status?: string | null;
  marketplace_intent?: string | null;
  marketplace_category?: string | null;
  marketplace_condition?: string | null;
  marketplace_price?: number | null;
  marketplace_negotiable?: boolean;
  marketplace_district?: string | null;
  marketplace_gallery?: string[];
  help_status?: string | null;
  help_category?: string | null;
  help_urgency?: string | null;
  help_location?: string | null;
  help_contact_phone?: string | null;
  help_gallery?: string[];
  /** Optional explicit hashtags (also parsed from title/description). */
  hashtags?: string[];
};

export type UpdatePostPayload = {
  title?: string;
  visibility?: "PUBLIC" | "CONNECTIONS";
  description?: string | null;
  hashtags?: string[];
  media_url?: string | null;
  media_type?: "image" | "video" | "none" | null;
  thumbnail_url?: string | null;
  video_duration?: number | null;
  mime_type?: string | null;
  file_size?: number | null;
  pinned?: boolean;
  urgent?: boolean;
  meetup_at?: string | null;
  job_status?: string | null;
  job_company?: string | null;
  job_location?: string | null;
  job_contact_phone?: string | null;
  job_employment_type?: string | null;
  job_work_mode?: string | null;
  job_experience?: string | null;
  job_skills?: string[];
  job_salary_min?: number | null;
  job_salary_max?: number | null;
  job_category?: string | null;
  job_vacancies?: number | null;
  job_application_deadline?: string | null;
  marketplace_status?: string | null;
  marketplace_intent?: string | null;
  marketplace_category?: string | null;
  marketplace_condition?: string | null;
  marketplace_price?: number | null;
  marketplace_negotiable?: boolean;
  marketplace_district?: string | null;
  marketplace_gallery?: string[];
  help_status?: string | null;
  help_category?: string | null;
  help_urgency?: string | null;
  help_location?: string | null;
  help_contact_phone?: string | null;
  help_gallery?: string[];
};

export async function getPost(postId: number): Promise<PostDetailResponse> {
  const { data } = await api.get<{ ok: boolean } & PostDetailResponse>(`/posts/${postId}`);
  if (!data.ok) throw new Error("Failed to load post");
  return data as PostDetailResponse;
}

export async function createPost(payload: CreatePostPayload): Promise<PostDetailResponse> {
  const { data } = await api.post<{ ok: boolean } & PostDetailResponse>("/posts", payload);
  if (!data.ok) throw new Error("Failed to create post");
  return data as PostDetailResponse;
}

export async function updatePost(postId: number, payload: UpdatePostPayload): Promise<PostDetailResponse> {
  const { data } = await api.put<{ ok: boolean } & PostDetailResponse>(`/posts/${postId}`, payload);
  if (!data.ok) throw new Error("Failed to update post");
  return data as PostDetailResponse;
}

export async function deletePost(postId: number): Promise<void> {
  const { data } = await api.delete<{ ok: boolean; message?: string }>(`/posts/${postId}`);
  if (!data.ok) throw new Error("Failed to delete post");
}

export async function likePost(postId: number): Promise<{ liked: boolean; like_count: number }> {
  const { data } = await api.post<{ ok: boolean; liked: boolean; like_count: number }>(
    `/posts/${postId}/like`
  );
  if (!data.ok) throw new Error("Failed to update like");
  return { liked: data.liked, like_count: data.like_count };
}

/** Public liker row — shared shape for posts / reels / comments later. */
export type PostLiker = {
  userId: number;
  fullName: string;
  username: string | null;
  profilePhoto: string | null;
  isVerified: boolean;
  likedAt: string;
  isCurrentUser: boolean;
};

export type PostLikesResponse = {
  items: PostLiker[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
};

export async function getPostLikes(
  postId: number,
  params: { limit?: number; offset?: number } = {}
): Promise<PostLikesResponse> {
  const limit = params.limit ?? 30;
  const offset = params.offset ?? 0;
  const { data } = await api.get<{ ok: boolean } & PostLikesResponse>(`/posts/${postId}/likes`, {
    params: { limit, offset }
  });
  if (!data.ok) throw new Error("Failed to load likes");
  return {
    items: data.items ?? [],
    total: data.total ?? 0,
    limit: data.limit ?? limit,
    offset: data.offset ?? offset,
    hasMore: Boolean(data.hasMore)
  };
}

export async function savePost(postId: number): Promise<{ saved: boolean }> {
  const { data } = await api.post<{ ok: boolean; saved: boolean }>(`/posts/${postId}/save`);
  if (!data.ok) throw new Error("Failed to save post");
  return { saved: data.saved };
}

export async function unsavePost(postId: number): Promise<{ saved: boolean }> {
  const { data } = await api.delete<{ ok: boolean; saved: boolean }>(`/posts/${postId}/save`);
  if (!data.ok) throw new Error("Failed to unsave post");
  return { saved: data.saved };
}

export async function addComment(
  postId: number,
  body: string,
  parentId?: number | null
): Promise<CommentItem> {
  const { data } = await api.post<{ ok: boolean } & CommentItem>(`/posts/${postId}/comments`, {
    body,
    parent_id: parentId ?? undefined
  });
  if (!data.ok) throw new Error("Failed to add comment");
  invalidateCachedGetPrefix(commentCachePrefix(postId));
  return data as CommentItem;
}

export async function getComments(
  postId: number,
  page: number,
  limit: number,
  sort: "newest" | "top" = "newest"
): Promise<CommentsResponse> {
  const key = `${commentCachePrefix(postId)}${sort}:${page}:${limit}`;
  return cachedGet(key, async () => {
    const { data } = await api.get<{ ok: boolean } & CommentsResponse>(`/posts/${postId}/comments`, {
      params: { page, limit, sort }
    });
    if (!data.ok) throw new Error("Failed to load comments");
    return {
      items: data.items ?? [],
      page: data.page ?? page,
      limit: data.limit ?? limit,
      total: data.total ?? 0
    };
  }, { ttlMs: 1000 });
}

export async function updateComment(
  postId: number,
  commentId: number,
  body: string
): Promise<CommentItem> {
  const { data } = await api.patch<{ ok: boolean } & CommentItem>(
    `/posts/${postId}/comments/${commentId}`,
    { body }
  );
  if (!data.ok) throw new Error("Failed to update comment");
  invalidateCachedGetPrefix(commentCachePrefix(postId));
  return data as CommentItem;
}

export async function deleteComment(postId: number, commentId: number): Promise<void> {
  const { data } = await api.delete<{ ok: boolean }>(`/posts/${postId}/comments/${commentId}`);
  if (!data.ok) throw new Error("Failed to delete comment");
  invalidateCachedGetPrefix(commentCachePrefix(postId));
}

export async function reportPost(postId: number, reason: string): Promise<{ id: number }> {
  const { data } = await api.post<{ ok: boolean; id: number }>(`/posts/${postId}/report`, { reason });
  if (!data.ok) throw new Error("Failed to report post");
  return { id: data.id };
}

export async function expressJobInterest(
  postId: number,
  opts?: { message?: string | null; contact_mobile?: string | null }
): Promise<{ interested: boolean; canMessage: boolean; interestId: number }> {
  const { data } = await api.post<{
    ok: boolean;
    interested: boolean;
    canMessage: boolean;
    interestId: number;
  }>(`/posts/${postId}/job-interest`, {
    message: opts?.message ?? null,
    contact_mobile: opts?.contact_mobile ?? undefined
  });
  if (!data.ok) throw new Error("Failed to express interest");
  return {
    interested: data.interested,
    canMessage: data.canMessage,
    interestId: data.interestId
  };
}

export type JobInterestItem = {
  id: number;
  from_user_id: number;
  message: string | null;
  status: string;
  employer_notes?: string | null;
  created_at: string;
  author: { id: number; name: string; profile_image: string | null };
};

export async function listJobInterests(
  postId: number,
  status?: string,
  opts?: { page?: number; limit?: number }
): Promise<{ items: JobInterestItem[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts?.page ?? 1);
  const limit = Math.min(50, Math.max(1, opts?.limit ?? 10));
  const { data } = await api.get<{
    ok: boolean;
    items: JobInterestItem[];
    total: number;
    page?: number;
    limit?: number;
  }>(`/posts/${postId}/job-interests`, {
    params: {
      page,
      limit,
      ...(status && status !== "all" ? { status } : {})
    }
  });
  if (!data.ok) throw new Error("Failed to load interests");
  return {
    items: data.items ?? [],
    total: data.total ?? 0,
    page: data.page ?? page,
    limit: data.limit ?? limit
  };
}

export async function updateJobInterest(
  postId: number,
  interestId: number,
  payload: { status?: string; employer_notes?: string | null }
): Promise<JobInterestItem> {
  const { data } = await api.patch<{ ok: boolean; item: JobInterestItem }>(
    `/posts/${postId}/job-interests/${interestId}`,
    payload
  );
  if (!data.ok || !data.item) throw new Error("Failed to update application");
  return data.item;
}

export async function withdrawJobInterest(
  postId: number,
  interestId: number
): Promise<{ id: number; status: string }> {
  const { data } = await api.post<{
    ok: boolean;
    item: { id: number; status: string };
  }>(`/posts/${postId}/job-interests/${interestId}/withdraw`);
  if (!data.ok || !data.item) throw new Error("Failed to withdraw application");
  return data.item;
}

export type MyJobApplication = {
  id: number;
  status: string;
  message: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  job: {
    id: number;
    title: string;
    company: string | null;
    location: string | null;
    employment_type: string | null;
    work_mode: string | null;
    listing_status: string;
    job_status: string | null;
    application_deadline: string | null;
    salary_min: number | null;
    salary_max: number | null;
  };
};

export async function listMyJobApplications(params?: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<{ items: MyJobApplication[]; total: number; page: number; limit: number }> {
  const { data } = await api.get<{
    ok: boolean;
    items: MyJobApplication[];
    total: number;
    page: number;
    limit: number;
  }>("/posts/my-job-applications", {
    params: {
      page: params?.page ?? 1,
      limit: params?.limit ?? 20,
      ...(params?.status && params.status !== "all" ? { status: params.status } : {})
    }
  });
  if (!data.ok) throw new Error("Failed to load applications");
  return {
    items: data.items ?? [],
    total: data.total ?? 0,
    page: data.page ?? 1,
    limit: data.limit ?? 20
  };
}

export async function getMyJobApplicationDetail(interestId: number): Promise<{
  application: MyJobApplication;
  timeline: Array<{
    id: number;
    action: string;
    status_from: string | null;
    status_to: string | null;
    created_at: string;
  }>;
}> {
  const { data } = await api.get<{
    ok: boolean;
    application: MyJobApplication;
    timeline: Array<{
      id: number;
      action: string;
      status_from: string | null;
      status_to: string | null;
      created_at: string;
    }>;
  }>(`/posts/my-job-applications/${interestId}`);
  if (!data.ok || !data.application) throw new Error("Failed to load application");
  return { application: data.application, timeline: data.timeline ?? [] };
}
