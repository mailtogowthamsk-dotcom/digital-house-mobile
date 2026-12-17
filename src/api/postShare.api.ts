import { api } from "./client";
import type { PostDetailResponse } from "./posts.api";

export async function getPostSharePreference(postId: number, signal: AbortSignal) {
  const { data } = await api.get<{ eligible: boolean; enabled: boolean }>(`/posts/${postId}/share-link`, { signal });
  return data;
}

export async function createPostShareLink(postId: number, signal: AbortSignal, externalThumbnail?: boolean): Promise<string> {
  const body = externalThumbnail === undefined ? undefined : { externalThumbnail };
  const { data } = await api.post<{ url: string }>(`/posts/${postId}/share-link`, body, { signal });
  return data.url;
}

export async function resolvePostShareLink(code: string, signal: AbortSignal): Promise<number> {
  const { data } = await api.get<{ postId: number }>(`/post-links/${encodeURIComponent(code)}`, { signal });
  return data.postId;
}

export type SharePostToConnectionsPayload = {
  recipientIds: number[];
  message?: string;
};

export type SharePostResult = {
  sent: number;
  failed: Array<{ recipientId: number; reason: string }>;
};

export async function sharePostToConnections(
  postId: number,
  payload: SharePostToConnectionsPayload
): Promise<SharePostResult> {
  const res = await api.post<{ ok: true; sent: number; failed: SharePostResult["failed"] }>(
    `/posts/${postId}/share`,
    {
      recipient_ids: payload.recipientIds,
      message: payload.message
    }
  );
  return { sent: res.data.sent ?? 0, failed: res.data.failed ?? [] };
}

export async function repostPost(postId: number): Promise<PostDetailResponse> {
  const res = await api.post<{ ok: true } & PostDetailResponse>(`/posts/${postId}/repost`);
  const { ok: _ok, ...post } = res.data;
  return post as PostDetailResponse;
}

export async function undoRepost(postId: number): Promise<{ undone: true }> {
  const res = await api.delete<{ ok: true; undone: true }>(`/posts/${postId}/repost`);
  return { undone: res.data.undone ?? true };
}
