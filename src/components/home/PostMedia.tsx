/**
 * Feed media — layout sizing only. Playback behavior unchanged.
 * Images use their natural aspect ratio within the feed height limits.
 * Videos use a tall portrait frame (between 4:5 and 9:16).
 *
 * Feed photos use expo-image (same stack as avatars) — loader while cold download.
 */

import React, { useState, useEffect, useCallback, useMemo, memo } from "react";
import { View, StyleSheet, Dimensions, type LayoutChangeEvent } from "react-native";
import { Image } from "expo-image";
import { WebView } from "react-native-webview";
import { getImageUrl } from "../../api/client";
import { isYouTubeUrl, getYouTubeEmbedUrl } from "../../utils/youtube";
import { useTheme } from "../../theme/ThemeContext";
import { FeedVideoPlayer, type FeedVideoPlayerHandle } from "../media/FeedVideoPlayer";
import { FeedMediaLoader } from "../media/FeedMediaLoader";
import {
  DEFAULT_FEED_ASPECT_RATIO,
  getCachedAspectRatio,
  prefetchAspectRatio,
  setCachedAspectRatio,
  stableMediaCacheKey,
  aspectRatioChangedMeaningfully
} from "../../utils/imageDimensions";
import type { PostMediaKind } from "../../config/media.config";

/** Video frame: tall portrait, slightly under 9:16. */
const VIDEO_PORTRAIT_RATIO = 1.5;
const CARD_H_MARGIN = 6;
const MEDIA_H_INSET = 0;

/** Session-warmed image URIs — skip loader on scroll-back / remount. */
const warmedImageUris = new Set<string>();

function imageWarmKey(uri: string): string {
  return stableMediaCacheKey(uri) || uri;
}

function isImageUriWarmed(uri: string): boolean {
  return warmedImageUris.has(imageWarmKey(uri));
}

function markImageUriWarmed(uri: string): void {
  warmedImageUris.add(imageWarmKey(uri));
}

type PostMediaProps = {
  mediaUrl: string | null | undefined;
  /** Optional signed fallbacks when primary GET fails (e.g. missing _full). */
  mediaUrlFallbacks?: Array<string | null | undefined>;
  mediaType?: PostMediaKind | string | null;
  thumbnailUrl?: string | null;
  videoDuration?: number | null;
  isActive?: boolean;
  isPreload?: boolean;
  /** Keep previous clip mounted (paused) for instant scroll-back. */
  isRetain?: boolean;
  height?: number;
  style?: object;
  feedMode?: boolean;
  fullWidthImage?: boolean;
  cornerRadius?: number;
  onRequestPlay?: () => void;
  onDoubleTapLike?: (x: number, y: number) => void;
};

function resolveKind(
  mediaUrl: string | null | undefined,
  mediaType?: string | null
): "youtube" | "video" | "image" | "none" {
  const raw = mediaUrl?.trim();
  if (!raw) return "none";
  if (isYouTubeUrl(raw)) return "youtube";
  const t = (mediaType || "").toLowerCase();
  if (t === "video") return "video";
  if (t === "image") return "image";
  if (/\.(mp4|mov|m4v)(\?|$)/i.test(raw) || /video\//i.test(raw)) return "video";
  return "image";
}

function buildImageCandidates(
  primary: string | null,
  fallbacks?: Array<string | null | undefined>
): string[] {
  const out: string[] = [];
  const push = (u: string | null | undefined) => {
    const resolved = getImageUrl(u ?? null);
    if (resolved && !out.includes(resolved)) out.push(resolved);
  };
  push(primary);
  for (const f of fallbacks ?? []) push(f);
  return out;
}

const PostMediaInner = React.forwardRef<FeedVideoPlayerHandle, PostMediaProps>(
  function PostMediaInner(
    {
      mediaUrl,
      mediaUrlFallbacks,
      mediaType,
      thumbnailUrl,
      isActive = false,
      isPreload = false,
      isRetain = false,
      height: heightProp,
      style,
      feedMode = false,
      fullWidthImage = false,
      cornerRadius = 14,
      onRequestPlay,
      onDoubleTapLike
    },
    ref
  ) {
    const { colors } = useTheme();
    const { width: screenWidth, height: screenHeight } = Dimensions.get("window");
    const raw = mediaUrl?.trim();
    const kind = resolveKind(raw, mediaType);
    const candidates = useMemo(
      () => (kind === "image" ? buildImageCandidates(raw ?? null, mediaUrlFallbacks) : []),
      [kind, raw, mediaUrlFallbacks]
    );
    const [candidateIndex, setCandidateIndex] = useState(0);
    const imageUri = candidates[candidateIndex] ?? null;
    const videoUri = kind === "video" && raw ? getImageUrl(raw) : null;
    const thumbUri = thumbnailUrl ? getImageUrl(thumbnailUrl) : null;
    const videoPosterKey = stableMediaCacheKey(thumbUri);
    const [videoPosterRatio, setVideoPosterRatio] = useState<{ key: string; ratio: number } | null>(null);
    const [measuredVideoWidth, setMeasuredVideoWidth] = useState(0);
    const measureVideoWidth = useCallback((event: LayoutChangeEvent) => {
      setMeasuredVideoWidth(event.nativeEvent.layout.width);
    }, []);

    useEffect(() => {
      if (kind !== "video" || !feedMode || !thumbUri || getCachedAspectRatio(thumbUri) != null) return;
      let active = true;
      void prefetchAspectRatio(thumbUri).then((ratio) => {
        if (active) setVideoPosterRatio({ key: videoPosterKey, ratio });
      });
      return () => { active = false; };
    }, [feedMode, kind, thumbUri, videoPosterKey]);

    const [aspectRatio, setAspectRatio] = useState<number | null>(() =>
      imageUri ? getCachedAspectRatio(imageUri) : null
    );
    const [imageLoading, setImageLoading] = useState(() =>
      imageUri ? !isImageUriWarmed(imageUri) : false
    );

    const [measuredImageWidth, setMeasuredImageWidth] = useState(0);
    const measureImageWidth = useCallback((event: LayoutChangeEvent) => {
      setMeasuredImageWidth(event.nativeEvent.layout.width);
    }, []);

    const contentWidth = feedMode
      ? Math.max(240, screenWidth - CARD_H_MARGIN * 2 - MEDIA_H_INSET * 2)
      : screenWidth - 32;

    const videoContentWidth = feedMode
      ? Math.max(240, screenWidth - CARD_H_MARGIN * 2)
      : contentWidth;

    const imageWidth = fullWidthImage ? measuredImageWidth || screenWidth : contentWidth;
    const maxImageHeight = Math.round(screenHeight * 0.85);

    const videoFrameHeight = useMemo(() => {
      const ideal = videoContentWidth * VIDEO_PORTRAIT_RATIO;
      const maxH = Math.min(screenHeight * 0.78, videoContentWidth * 1.65);
      const minH = videoContentWidth * 1.1;
      return Math.round(Math.max(minH, Math.min(ideal, maxH)));
    }, [videoContentWidth, screenHeight]);

    useEffect(() => {
      setCandidateIndex(0);
    }, [raw]);

    useEffect(() => {
      if (!imageUri) {
        setImageLoading(false);
        return;
      }
      if (isImageUriWarmed(imageUri)) {
        setImageLoading(false);
        return;
      }
      let cancelled = false;
      Image.getCachePathAsync(imageUri)
        .then((path) => {
          if (cancelled || !path) return;
          markImageUriWarmed(imageUri);
          setImageLoading(false);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [imageUri]);

    useEffect(() => {
      if (!imageUri) {
        setAspectRatio(null);
        return;
      }
      const cached = getCachedAspectRatio(imageUri);
      if (cached != null) {
        setAspectRatio(cached);
        return;
      }
      // Dimensions come from onLoad for mounted images. Avoid a second getSize
      // fetch that races the decode and then resizes the card.
    }, [imageUri]);

    const imageHeight = useMemo(() => {
      if (heightProp != null) return heightProp;
      const ratio = aspectRatio ?? DEFAULT_FEED_ASPECT_RATIO;
      const natural = imageWidth * ratio;
      return Math.round(Math.min(Math.max(natural, imageWidth * 0.45), maxImageHeight));
    }, [aspectRatio, heightProp, imageWidth, maxImageHeight]);

    const youtubeHeight = feedMode ? videoFrameHeight : heightProp ?? 220;
    const feedVideoRatio = videoPosterRatio?.key === videoPosterKey
      ? videoPosterRatio.ratio
      : getCachedAspectRatio(thumbUri) ?? 1.25;
    const fittedFeedHeight = Math.round(
      (measuredVideoWidth || videoContentWidth) * Math.min(1.6, Math.max(0.5, feedVideoRatio))
    );
    const videoHeight = feedMode ? fittedFeedHeight : heightProp ?? videoFrameHeight;

    const s = useMemo(
      () =>
        StyleSheet.create({
          wrapOuter: { width: "100%" },
          wrap: {
            width: "100%",
            overflow: "hidden",
            backgroundColor: cornerRadius === 0 ? "#0B1220" : colors.surfaceElevated,
            borderRadius: cornerRadius
          },
          videoWrap: {
            width: "100%",
            overflow: "hidden",
            backgroundColor: "#0B1220",
            borderRadius: 0
          },
          webview: { flex: 1, width: "100%", backgroundColor: "transparent" },
          loaderCenter: {
            ...StyleSheet.absoluteFill,
            alignItems: "center",
            justifyContent: "center"
          }
        }),
      [colors, cornerRadius]
    );

    const onImageLoad = useCallback(
      (e: { source?: { width?: number; height?: number } }) => {
        if (imageUri) {
          markImageUriWarmed(imageUri);
          setImageLoading(false);
        }
        const w = e?.source?.width ?? 0;
        const h = e?.source?.height ?? 0;
        if (imageUri && w > 0 && h > 0) {
          const ratio = setCachedAspectRatio(imageUri, w, h);
          setAspectRatio((prev) =>
            aspectRatioChangedMeaningfully(prev, ratio) ? ratio : prev
          );
        }
      },
      [imageUri]
    );

    const onImageError = useCallback(() => {
      setImageLoading(false);
      if (candidateIndex < candidates.length - 1) {
        setCandidateIndex((i) => i + 1);
        return;
      }
      if (__DEV__) {
        console.warn("[PostMedia] image failed", imageUri?.slice(0, 120));
      }
    }, [candidateIndex, candidates.length, imageUri]);

    if (!raw || kind === "none") return null;

    if (kind === "youtube") {
      const embedUrl = getYouTubeEmbedUrl(raw);
      if (!embedUrl) return null;
      const embedUri = `${embedUrl}?playsinline=1&rel=0&modestbranding=1`;
      return (
        <View style={[s.wrap, { height: youtubeHeight }, style]}>
          <WebView
            source={{ uri: embedUri }}
            style={[s.webview, { height: youtubeHeight }]}
            scrollEnabled={false}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            originWhitelist={["*"]}
            allowsFullscreenVideo
            mixedContentMode="compatibility"
            setSupportMultipleWindows={false}
            setBuiltInZoomControls={false}
            domStorageEnabled
          />
        </View>
      );
    }

    if (kind === "video" && videoUri) {
      return (
        <View style={[s.wrapOuter, s.videoWrap, { height: videoHeight }, style]}
          onLayout={feedMode ? measureVideoWidth : undefined}>
          <FeedVideoPlayer
            ref={ref}
            uri={videoUri}
            thumbnailUrl={thumbUri}
            height={videoHeight}
            contentFit={feedMode ? "cover" : "contain"}
            isActive={isActive}
            isPreload={isPreload && !isActive}
            isRetain={isRetain && !isActive && !isPreload}
            onRequestPlay={onRequestPlay}
            onDoubleTapLike={onDoubleTapLike}
          />
        </View>
      );
    }

    if (!imageUri) return null;

    const naturalH = imageWidth * (aspectRatio ?? DEFAULT_FEED_ASPECT_RATIO);
    const contentFit = !fullWidthImage && naturalH > maxImageHeight ? "contain" : "cover";
    // Always keep the Image mounted while the row is mounted. Gating on
    // active/preload/retain unmounted photos as soon as they left the 3-slot
    // video window — scroll-back then flashed a loader even from disk cache.
    const showImageLoader = imageLoading && !isImageUriWarmed(imageUri);

    return (
      <View style={[s.wrapOuter, style]}>
        <View
          style={[s.wrap, { height: imageHeight }]}
          onLayout={fullWidthImage ? measureImageWidth : undefined}
        >
          <Image
            source={{ uri: imageUri }}
            style={{
              width: fullWidthImage ? "100%" : imageWidth,
              height: imageHeight,
              alignSelf: "center"
            }}
            contentFit={contentFit}
            cachePolicy="memory-disk"
            recyclingKey={imageWarmKey(imageUri)}
            transition={0}
            onLoad={onImageLoad}
            onError={onImageError}
          />
          {showImageLoader ? (
            <View style={s.loaderCenter} pointerEvents="none">
              <FeedMediaLoader accessibilityLabel="Loading image" />
            </View>
          ) : null}
        </View>
      </View>
    );
  }
);

export const PostMedia = memo(PostMediaInner, (prev, next) => {
  if (
    prev.mediaUrl !== next.mediaUrl ||
    prev.mediaType !== next.mediaType ||
    prev.thumbnailUrl !== next.thumbnailUrl ||
    prev.feedMode !== next.feedMode ||
    prev.fullWidthImage !== next.fullWidthImage ||
    prev.cornerRadius !== next.cornerRadius ||
    prev.height !== next.height ||
    prev.onRequestPlay !== next.onRequestPlay ||
    prev.onDoubleTapLike !== next.onDoubleTapLike ||
    prev.mediaUrlFallbacks !== next.mediaUrlFallbacks
  ) {
    return false;
  }
  const kind = resolveKind(prev.mediaUrl, prev.mediaType);
  if (kind !== "video") return true;
  return (
    prev.isActive === next.isActive &&
    prev.isPreload === next.isPreload &&
    prev.isRetain === next.isRetain
  );
});
