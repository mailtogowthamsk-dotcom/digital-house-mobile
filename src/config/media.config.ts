/** Client-side media limits for social posts (keep in sync with backend). */

export const IMAGE_MAX_DIMENSION = 1920;
export const IMAGE_TARGET_BYTES = 450_000;
export const IMAGE_MEDIUM_MAX = 1080;
export const IMAGE_THUMB_MAX = 320;

/** Picker may return larger files; we compress images before upload. */
export const IMAGE_PICKER_MAX_BYTES = 10 * 1024 * 1024;

/** Must match backend after compression. */
export const IMAGE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Raw picker reject threshold — absurd camera dumps before we even try to compress.
 * Final upload must still be ≤ VIDEO_MAX_BYTES.
 */
export const VIDEO_PICKER_MAX_BYTES = 200 * 1024 * 1024;

/** Max video size after compression (must match backend). */
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** Max video duration after trim / for upload (1 minute). */
export const VIDEO_MAX_DURATION_SEC = 60;

/** Minimum allowed clip length after trim. */
export const VIDEO_MIN_DURATION_SEC = 3;

/**
 * Max duration accepted from the gallery picker (before trim).
 * Longer clips open the trim screen; must be trimmed to ≤ VIDEO_MAX_DURATION_SEC.
 */
export const VIDEO_PICKER_MAX_DURATION_SEC = 10 * 60;

/**
 * Longest edge after compression (1080p).
 * Was 720p @ 2 Mbps — looked muddy after a second server re-encode.
 */
export const VIDEO_MAX_DIMENSION = 1080;

/** Target bitrate for clear 1080p (~3.5 Mbps). Stays under VIDEO_MAX_BYTES for ≤60s. */
export const VIDEO_TARGET_BITRATE = 3_500_000;
/** Preserve full HD in portrait and landscape for Feed and Stories. */
export const FULL_HD_VIDEO_MAX_EDGE = 1920;
export const FULL_HD_VIDEO_TARGET_BITRATE = 4_500_000;

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp"
] as const;

/** MP4 only for new uploads (server validates H.264/AAC). Legacy .mov still plays in feed. */
export const ALLOWED_VIDEO_TYPES = ["video/mp4"] as const;

export type PostMediaKind = "image" | "video" | "none";

export type VideoUploadStage = "compressing" | "uploading" | "processing" | "done";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function videoUploadStageLabel(stage: VideoUploadStage): string {
  switch (stage) {
    case "compressing":
      return "Compressing video…";
    case "uploading":
      return "Uploading…";
    case "processing":
      return "Processing…";
    case "done":
      return "Completed";
    default:
      return "Uploading…";
  }
}
