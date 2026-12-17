import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Animated,
  Easing,
  Modal,
  StatusBar,
  Dimensions,
  Platform
} from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { feedVideoControlStyles } from "./feedVideoControlStyles";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../theme/ThemeContext";
import { usePlaybackAllowed } from "../../hooks/usePlaybackAllowed";
import { useFeedAudioControls } from "../../hooks/useFeedAudioControls";
import { getFeedAudioMuted } from "../../media/feedAudioState";
import { registerFeedVideoPlayer, pauseOtherFeedVideos } from "../../media/feedVideoPlayback";
import { markVideoUriWarmed, isVideoUriWarmed } from "../../utils/videoUriWarmCache";
import { buildFeedVideoSource } from "../../utils/videoSource";
import {
  peekCachedVideoUri,
  getLocalVideoUriIfExists,
  resolveCachedVideoUri,
  invalidateCachedVideoUri,
  isVideoFileCached,
  isLocalFileUri
} from "../../utils/feedVideoFileCache";
import { stickySignedMediaUrl } from "../../utils/stickySignedUrlCache";
import { FeedVideoBuffering } from "./FeedMediaLoader";
import { FEED_PROGRESS_INTERVAL_MS, FeedVideoProgress, useFeedVideoProgress } from "./FeedVideoProgress";
import { FeedVideoSpeedBadge, useFeedVideoHoldSpeed } from "./FeedVideoHoldSpeed";
import { useMediaTap, type MediaDoubleTap } from "./useMediaTap";
import type { GestureResponderEvent } from "react-native";
import { AndroidFeedVideo } from "./AndroidFeedVideo";

type FeedVideoPlayerProps = {
  uri: string;
  thumbnailUrl?: string | null;
  contentFit?: "contain" | "cover";
  height?: number;
  /** When true, this is the single autoplay candidate in the viewport. */
  isActive?: boolean;
  /**
   * Mount a paused player to warm buffers for the next likely video.
   * Must never autoplay — only the active item plays.
   */
  isPreload?: boolean;
  /**
   * Previous clip kept mounted (paused) so scroll-back hits disk cache + warm decoder.
   * Never autoplays.
   */
  isRetain?: boolean;
  style?: object;
  /** Invoked when the inactive poster play control is pressed. */
  onRequestPlay?: () => void;
  /** Double-tap like from the video surface (VideoView steals parent presses). */
  onDoubleTapLike?: MediaDoubleTap;
};

export type FeedVideoPlayerHandle = {
  togglePlay: () => void;
};

type ActivePlayerProps = {
  uri: string;
  remoteUri: string;
  resumeAt?: number;
  thumbnailUrl?: string | null;
  contentFit?: "contain" | "cover";
  height: number;
  isActive: boolean;
  isPreload: boolean;
  isRetain: boolean;
  style?: object;
  colors: { surfaceElevated: string };
  onTogglePlayRef?: React.MutableRefObject<(() => void) | null>;
  onDoubleTapLike?: MediaDoubleTap;
};

/**
 * Poster-only shell — no native VideoPlayer / decoder until mounted.
 */
function VideoPosterShell({
  thumbnailUrl,
  contentFit = "contain",
  height,
  style,
  colors,
  onPressPlay,
  onDoubleTapLike,
  showPlayIcon = true
}: {
  thumbnailUrl?: string | null;
  contentFit?: "contain" | "cover";
  height: number;
  style?: object;
  colors: { surfaceElevated: string };
  onPressPlay?: () => void;
  onDoubleTapLike?: MediaDoubleTap;
  /** Decorative play glyph when not interactive (e.g. off-screen poster). */
  showPlayIcon?: boolean;
}) {
  const { onTap } = useMediaTap(onPressPlay, onDoubleTapLike);
  const s = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          width: "100%",
          height,
          backgroundColor: "#0B1220",
          overflow: "hidden"
        },
        poster: { ...StyleSheet.absoluteFill },
        center: {
          ...StyleSheet.absoluteFill,
          alignItems: "center",
          justifyContent: "center"
        },
      }),
    [height]
  );

  return (
    <View style={[s.wrap, style]}>
      {thumbnailUrl ? (
        <Image
          source={{ uri: thumbnailUrl }}
          style={s.poster}
          contentFit={contentFit}
          cachePolicy="memory-disk"
          recyclingKey={thumbnailUrl ? thumbnailUrl.split("?")[0] : undefined}
          transition={0}
        />
      ) : null}
      {onPressPlay || onDoubleTapLike ? (
        <Pressable
          style={s.center}
          onPress={onTap}
          accessibilityRole="button"
          accessibilityLabel="Play video"
        >
          <View style={feedVideoControlStyles.play} pointerEvents="none">
            <Ionicons name="play" size={23} color="#15251F" style={feedVideoControlStyles.playIcon} />
          </View>
        </Pressable>
      ) : showPlayIcon ? (
        <View style={s.center} pointerEvents="none">
          <View style={feedVideoControlStyles.play}>
            <Ionicons name="play" size={23} color="#15251F" style={feedVideoControlStyles.playIcon} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Native player — mounted for active OR retained (previous) clip.
 * Mute follows the feed-wide audio preference (not per-video state).
 */
function ActiveFeedVideoPlayer({
  uri,
  remoteUri,
  resumeAt = 0,
  thumbnailUrl,
  contentFit = "contain",
  height,
  isActive,
  isPreload,
  isRetain,
  style,
  colors,
  onTogglePlayRef,
  onDoubleTapLike
}: ActivePlayerProps) {
  const { progress, updateProgress, resetProgress } = useFeedVideoProgress();
  const playbackAllowed = usePlaybackAllowed();
  const { muted, toggleMute, setMuted } = useFeedAudioControls();
  const insets = useSafeAreaInsets();
  const [windowSize, setWindowSize] = useState(() => Dimensions.get("window"));
  const { width: screenWidth, height: screenHeight } = windowSize;
  const alreadyWarmed = isVideoUriWarmed(uri) || isVideoFileCached(uri) || uri.startsWith("file:");
  const videoViewRef = useRef<VideoView | null>(null);
  const [ready, setReady] = useState(alreadyWarmed);
  const [loading, setLoading] = useState(!alreadyWarmed);
  const [playing, setPlaying] = useState(false);
  const [errored, setErrored] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    if (!fullscreen) return;
    setWindowSize(Dimensions.get("window"));
    const sub = Dimensions.addEventListener("change", ({ window: next }) => setWindowSize(next));
    return () => sub.remove();
  }, [fullscreen]);
  /**
   * The poster covers the surface from mount until the decoder paints, cached or
   * not — a `VideoView` renders black before its first frame, which is the blink
   * seen on scroll-back. It cross-fades out exactly once per mount and never
   * re-appears while mounted, so active↔retain never flashes the thumbnail.
   */
  const [posterMounted, setPosterMounted] = useState(true);
  const hasPaintedFrameRef = useRef(false);
  const userPausedRef = useRef(false);
  const aliveRef = useRef(true);
  const stallRetryRef = useRef(0);
  const recoveringRef = useRef(false);
  const recoveryIdRef = useRef(0);
  const failedRef = useRef(false);
  const replacedSourceRef = useRef(false);
  const pendingSeekRef = useRef(resumeAt);
  const lastProgressAt = useRef(Date.now());
  const posterOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const source = useMemo(() => buildFeedVideoSource(uri), [uri]);

  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    p.volume = 1;
    p.muted = getFeedAudioMuted();
    p.audioMixingMode = getFeedAudioMuted() ? "auto" : "doNotMix";
    // Aggressive ExoPlayer buffer knobs hang some Android/Expo Go sources in
    // "loading". Keep defaults on Android; tune only iOS.
    if (Platform.OS !== "android") {
      try {
        p.bufferOptions = {
          preferredForwardBufferDuration: 6,
          waitsToMinimizeStalling: false,
          minBufferForPlayback: 0.25,
          prioritizeTimeOverSizeThreshold: true
        };
      } catch {
        /* older native builds */
      }
    }
  });

  const shouldPlay = playbackAllowed && ((isActive && !isPreload && !isRetain) || fullscreen);
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;

  /**
   * On a cold open the active clip mounts before its source is loaded, so the
   * mount-time `play()` is dropped by the native player and nothing retries it.
   * Re-assert playback whenever the player reports it can actually start.
   */
  const ensurePlaying = useCallback(() => {
    if (!aliveRef.current || !shouldPlayRef.current || userPausedRef.current || failedRef.current) return;
    try {
      if (player.status !== "readyToPlay") return;
      if (pendingSeekRef.current > 0) {
        const duration = player.duration;
        player.currentTime = duration > 0
          ? Math.min(pendingSeekRef.current, Math.max(0, duration - 0.1))
          : pendingSeekRef.current;
        pendingSeekRef.current = 0;
      }
      if (player.playing) return;
      pauseOtherFeedVideos(player);
      player.play();
    } catch {
      /* released */
    }
  }, [player]);

  const showLoader = shouldPlay && !errored &&
    (recovering || (loading && (hasPaintedFrameRef.current || !alreadyWarmed)) || !ready);
  const setPlaybackRate = useCallback((rate: number) => {
    try {
      player.playbackRate = rate;
    } catch {
      /* player released */
    }
  }, [player]);
  const { holding, onLayout: onSpeedLayout, onPressIn: onSpeedPressIn, onPressOut: onSpeedPressOut, consumeHold } =
    useFeedVideoHoldSpeed(shouldPlay && isActive && !fullscreen && playing && !showLoader && !errored, setPlaybackRate);

  const giveUp = useCallback(() => {
    recoveryIdRef.current += 1;
    failedRef.current = true;
    recoveringRef.current = false;
    try { player.pause(); } catch { /* released */ }
    setPlaying(false);
    setLoading(false);
    setReady(true);
    setErrored(true);
    setRecovering(false);
  }, [player]);

  const recoverPlayback = useCallback((manual = false) => {
    if (!aliveRef.current || !shouldPlayRef.current || userPausedRef.current) return;
    if (recoveringRef.current) return;
    if (manual) stallRetryRef.current = 0;
    if (stallRetryRef.current >= 1) {
      giveUp();
      return;
    }

    stallRetryRef.current += 1;
    failedRef.current = false;
    recoveringRef.current = true;
    const recoveryId = ++recoveryIdRef.current;
    lastProgressAt.current = Date.now();
    pendingSeekRef.current = Math.max(pendingSeekRef.current, player.currentTime || 0);
    if (isLocalFileUri(uri) && !replacedSourceRef.current) void invalidateCachedVideoUri(remoteUri);
    replacedSourceRef.current = true;
    posterOpacity.stopAnimation();
    posterOpacity.setValue(1);
    hasPaintedFrameRef.current = false;
    setPosterMounted(true);
    setErrored(false);
    setPlaying(false);
    setRecovering(true);
    setLoading(true);

    void player.replaceAsync(buildFeedVideoSource(stickySignedMediaUrl(remoteUri) ?? remoteUri, { useCaching: false }))
      .then(() => { if (aliveRef.current && recoveryIdRef.current === recoveryId) ensurePlaying(); })
      .catch(() => { if (aliveRef.current && recoveryIdRef.current === recoveryId) giveUp(); })
      .finally(() => { if (recoveryIdRef.current === recoveryId) recoveringRef.current = false; });
  }, [ensurePlaying, giveUp, player, posterOpacity, remoteUri, uri]);

  const hidePosterSmoothly = useCallback(() => {
    setReady(true);
    setLoading(false);
    setRecovering(false);
    if (hasPaintedFrameRef.current) return;
    hasPaintedFrameRef.current = true;
    markVideoUriWarmed(uri);
    Animated.timing(posterOpacity, {
      toValue: 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start(({ finished }) => {
      if (finished) setPosterMounted(false);
    });
  }, [posterOpacity, uri]);

  useEffect(() => {
    try {
      player.muted = muted;
      player.volume = 1;
      player.audioMixingMode = muted ? "auto" : "doNotMix";
    } catch {
      /* ignore */
    }
  }, [muted, player]);

  // Reset visual gates only when the URI identity changes — not on active↔retain.
  // Warmth suppresses the loader, never the poster: the poster is what hides the
  // black surface until the decoder paints.
  useEffect(() => {
    const warmed =
      isVideoUriWarmed(uri) || isVideoFileCached(uri) || uri.startsWith("file:");
    hasPaintedFrameRef.current = false;
    resetProgress();
    stallRetryRef.current = 0;
    recoveryIdRef.current += 1;
    recoveringRef.current = false;
    failedRef.current = false;
    replacedSourceRef.current = false;
    pendingSeekRef.current = resumeAt;
    setReady(warmed);
    setLoading(!warmed);
    setErrored(false);
    setRecovering(false);
    setPosterMounted(true);
    posterOpacity.setValue(1);
  }, [uri, posterOpacity, resumeAt, resetProgress]);

  useEffect(() => {
    player.timeUpdateEventInterval = isActive && !fullscreen ? FEED_PROGRESS_INTERVAL_MS / 1000 : 0;
    if (!isActive || fullscreen) return;
    const subscription = player.addListener("timeUpdate", ({ currentTime }) => {
      if (pendingSeekRef.current === 0 && !recoveringRef.current && player.playing) {
        updateProgress(currentTime, player.duration);
      }
    });
    return () => subscription.remove();
  }, [fullscreen, isActive, player, updateProgress]);

  useEffect(() => {
    const statusSub = player.addListener("statusChange", (payload) => {
      const status = payload?.status;
      if (status === "readyToPlay") {
        ensurePlaying();
      } else if (status === "loading") {
        if (!isVideoUriWarmed(uri)) setLoading(true);
      } else if (status === "error" && !failedRef.current) {
        if (!recoveringRef.current) recoverPlayback();
      }
    });
    const mutedSub = player.addListener("mutedChange", ({ muted: next }) => {
      setMuted(next);
    });
    const playingSub = player.addListener("playingChange", ({ isPlaying }) => {
      setPlaying(isPlaying);
      if (isPlaying) hidePosterSmoothly();
    });
    // The source can already be ready before these listeners attach.
    try {
      if (player.status === "readyToPlay") {
        ensurePlaying();
      }
    } catch {
      /* released */
    }
    return () => {
      statusSub.remove();
      mutedSub.remove();
      playingSub.remove();
    };
  }, [player, setMuted, uri, hidePosterSmoothly, ensurePlaying, recoverPlayback]);

  useEffect(() => {
    return registerFeedVideoPlayer(player, () => {
      try {
        player.pause();
      } catch (_) {}
    });
  }, [player]);

  useEffect(() => {
    if (!playbackAllowed && fullscreen) {
      setFullscreen(false);
    }
  }, [playbackAllowed, fullscreen]);

  useEffect(() => {
    if (!aliveRef.current) return;
    if (shouldPlay) {
      // Do not force poster off here before a frame — hidePosterSmoothly handles it.
      // If the source is not loaded yet this is a no-op; `statusChange` re-asserts it.
      ensurePlaying();
      return;
    }
    try {
      // Scroll away / retain: pause only. Keep last decoded frame visible (no poster).
      player.pause();
    } catch {
      /* released */
    }
  }, [shouldPlay, player, ensurePlaying]);

  // Loading status alone misses stalls after the first decoded frame.
  useEffect(() => {
    if (!shouldPlay) return;
    let lastPosition = -1;
    lastProgressAt.current = Date.now();
    const timer = setInterval(() => {
      if (userPausedRef.current || failedRef.current) {
        lastProgressAt.current = Date.now();
        return;
      }
      let position: number;
      try { position = player.currentTime; } catch { return; }
      if (!recoveringRef.current && Math.abs(position - lastPosition) > 0.05) {
        lastPosition = position;
        lastProgressAt.current = Date.now();
        if (player.playing && pendingSeekRef.current === 0) {
          setLoading(false);
          setRecovering(false);
        }
        return;
      }
      const stalledFor = Date.now() - lastProgressAt.current;
      if (stalledFor > 1500) setLoading(true);
      if (stalledFor < 6000) return;
      if (recoveringRef.current) giveUp();
      else recoverPlayback();
    }, 1000);
    return () => clearInterval(timer);
  }, [shouldPlay, player, recoverPlayback, giveUp]);

  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        /* already released */
      }
    };
  }, [player]);

  const togglePlay = useCallback(() => {
    if (!playbackAllowed) return;
    if ((isPreload || isRetain) && !isActive && !fullscreen) return;
    try {
      if (player.playing) {
        userPausedRef.current = true;
        player.pause();
        setPlaying(false);
        return;
      }
      userPausedRef.current = false;
      const status = (() => {
        try {
          return player.status;
        } catch {
          return "error";
        }
      })();
      if (errored || status === "error" || status === "loading" || status === "idle") {
        recoverPlayback(true);
        return;
      }
      pauseOtherFeedVideos(player);
      player.play();
      hidePosterSmoothly();
      setPlaying(true);
    } catch (_) {}
  }, [
    player,
    playbackAllowed,
    isPreload,
    isRetain,
    isActive,
    fullscreen,
    hidePosterSmoothly,
    errored,
    recoverPlayback
  ]);

  useEffect(() => {
    if (!onTogglePlayRef) return;
    onTogglePlayRef.current = togglePlay;
    return () => {
      if (onTogglePlayRef.current === togglePlay) {
        onTogglePlayRef.current = null;
      }
    };
  }, [onTogglePlayRef, togglePlay]);

  const { onTap: onMediaTap, cancelTap } = useMediaTap(togglePlay, onDoubleTapLike);
  const handleSurfacePress = useCallback((event: GestureResponderEvent) => {
    if (consumeHold()) {
      cancelTap();
      return;
    }
    onMediaTap(event);
  }, [cancelTap, consumeHold, onMediaTap]);

  const openFullscreen = useCallback(() => {
    if (!playbackAllowed) return;
    // Android: remounting one player into a second VideoView (Modal) often
    // yields a black surface. Use native fullscreen on the same view instead.
    if (Platform.OS === "android") {
      void videoViewRef.current?.enterFullscreen().catch(() => {
        setFullscreen(true);
      });
      return;
    }
    setFullscreen(true);
  }, [playbackAllowed]);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    if (!aliveRef.current) return;
    try {
      if (isActive && playbackAllowed && !userPausedRef.current) {
        pauseOtherFeedVideos(player);
        player.play();
        hidePosterSmoothly();
        setPlaying(true);
      }
    } catch {
      /* ignore */
    }
  }, [isActive, playbackAllowed, player, hidePosterSmoothly]);

  const s = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          width: "100%",
          height,
          backgroundColor: "#0B1220",
          overflow: "hidden"
        },
        video: {
          width: "100%",
          height: "100%",
          backgroundColor: "#0B1220"
        },
        poster: { ...StyleSheet.absoluteFill },
        center: {
          ...StyleSheet.absoluteFill,
          alignItems: "center",
          justifyContent: "center"
        },
        controlsBar: {
          position: "absolute",
          right: 12,
          bottom: 12,
          flexDirection: "row",
          gap: 8,
          zIndex: 4
        },
        fsRoot: {
          flex: 1,
          backgroundColor: "#000",
          justifyContent: "center",
          alignItems: "center"
        },
        fsVideo: {
          width: screenWidth,
          height: screenHeight,
          backgroundColor: "#000"
        },
        fsTopBar: {
          position: "absolute",
          left: 0,
          right: 0,
          flexDirection: "row",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 16,
          zIndex: 8
        },
        fsBtn: {
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: "rgba(15,23,42,0.72)",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: "rgba(255,255,255,0.32)",
          alignItems: "center",
          justifyContent: "center"
        }
      }),
    [height, screenWidth, screenHeight]
  );

  // Preload-only path should not reach here — parent keeps poster shell.
  if (isPreload && !isActive) {
    return (
      <VideoPosterShell
        thumbnailUrl={thumbnailUrl}
        contentFit={contentFit}
        height={height}
        style={style}
        colors={colors}
        showPlayIcon={false}
      />
    );
  }

  const posterVisible = posterMounted && Boolean(thumbnailUrl);
  // Never show the paused affordance while the poster still covers the surface —
  // a warm remount is `ready` before it is `playing`, which flashed the glyph.
  // A failed source keeps the poster, so it still needs the retry affordance.
  const showPausedGlyph =
    !showLoader && (!posterVisible || errored) && !playing && ready && isActive && !isRetain;
  const showFsPausedGlyph = !showLoader && !playing && ready;

  return (
    <>
      <View style={[s.wrap, style]}>
        {!fullscreen ? (
          <VideoView
            ref={videoViewRef}
            style={s.video}
            player={player}
            contentFit={contentFit}
            nativeControls={false}
            fullscreenOptions={{ enable: Platform.OS === "android" }}
            // SurfaceView + overflow/overlays often paints black in Android feeds.
            surfaceType={Platform.OS === "android" ? "textureView" : undefined}
            onFirstFrameRender={hidePosterSmoothly}
            onFullscreenExit={() => {
              if (!aliveRef.current) return;
              try {
                if (isActive && playbackAllowed && !userPausedRef.current) {
                  pauseOtherFeedVideos(player);
                  player.play();
                }
              } catch {
                /* ignore */
              }
            }}
          />
        ) : (
          <View style={s.video} />
        )}
        {posterVisible && !fullscreen && thumbnailUrl ? (
          <Animated.View style={[s.poster, { opacity: posterOpacity }]} pointerEvents="none">
            <Image
              source={{ uri: thumbnailUrl }}
              style={s.poster}
              contentFit={contentFit}
              cachePolicy="memory-disk"
              recyclingKey={thumbnailUrl.split("?")[0]}
              transition={0}
            />
          </Animated.View>
        ) : null}
        {showLoader && !fullscreen ? (
          <View
            style={[s.center, { backgroundColor: "rgba(15,23,42,0.28)" }]}
            pointerEvents="none"
          >
            <FeedVideoBuffering />
          </View>
        ) : null}
        {!fullscreen ? (
          <Pressable
            style={s.center}
            onPress={handleSurfacePress}
            onLayout={onSpeedLayout}
            onPressIn={onSpeedPressIn}
            onPressOut={onSpeedPressOut}
            accessibilityRole="button"
            accessibilityLabel={errored ? "Retry video" : playing ? "Pause video" : "Play video"}
          >
            {showPausedGlyph ? (
              <View style={feedVideoControlStyles.play} pointerEvents="none">
                <Ionicons name={errored ? "refresh" : "play"} size={23} color="#15251F" style={errored ? undefined : feedVideoControlStyles.playIcon} />
              </View>
            ) : null}
          </Pressable>
        ) : null}
        {!fullscreen ? (
          <View style={s.controlsBar} pointerEvents="box-none">
            <Pressable
              style={({ pressed }) => [feedVideoControlStyles.button, pressed && feedVideoControlStyles.pressed]}
              onPress={toggleMute}
              accessibilityRole="button"
              accessibilityLabel={muted ? "Unmute video" : "Mute video"}
            >
              <Ionicons name={muted ? "volume-mute-outline" : "volume-high-outline"} size={20} color="#fff" />
            </Pressable>
            <Pressable
              style={({ pressed }) => [feedVideoControlStyles.button, pressed && feedVideoControlStyles.pressed]}
              onPress={openFullscreen}
              accessibilityRole="button"
              accessibilityLabel="Fullscreen"
            >
              <Ionicons name="expand-outline" size={19} color="#fff" />
            </Pressable>
          </View>
        ) : null}
        {isActive && !fullscreen ? <FeedVideoProgress progress={progress} /> : null}
        {holding && !fullscreen ? <FeedVideoSpeedBadge /> : null}
      </View>

      {fullscreen ? (
        <Modal
          visible
          animationType="fade"
          presentationStyle="fullScreen"
          supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
          onRequestClose={closeFullscreen}
          statusBarTranslucent
        >
          <StatusBar hidden />
          <View style={s.fsRoot}>
            <VideoView
              style={s.fsVideo}
              player={player}
              contentFit="contain"
              nativeControls={false}
              fullscreenOptions={{ enable: false }}
              surfaceType={Platform.OS === "android" ? "textureView" : undefined}
              onFirstFrameRender={hidePosterSmoothly}
            />
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleSurfacePress}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause video" : "Play video"}
            >
              {showFsPausedGlyph ? (
                <View style={s.center} pointerEvents="none">
                  <View style={feedVideoControlStyles.play}>
                    <Ionicons name="play" size={23} color="#15251F" style={feedVideoControlStyles.playIcon} />
                  </View>
                </View>
              ) : null}
            </Pressable>
            <View
              style={[s.fsTopBar, { top: Math.max(insets.top, 12) + 4 }]}
              pointerEvents="box-none"
            >
              <Pressable
                style={s.fsBtn}
                onPress={toggleMute}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={muted ? "Unmute video" : "Mute video"}
              >
                <Ionicons name={muted ? "volume-mute" : "volume-high"} size={20} color="#fff" />
              </Pressable>
              <Pressable
                style={s.fsBtn}
                onPress={closeFullscreen}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close fullscreen"
              >
                <Ionicons name="close" size={22} color="#fff" />
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

/**
 * Feed video with Instagram-like lifecycle:
 * - Active: autoplay decoder
 * - Retain (previous): same player paused — no remount flicker on scroll-back
 * - Preload (next): poster only — no third decoder
 * - Disk cache via feedVideoFileCache.resolveCachedVideoUri (native useCaching off)
 * - Preload / active / retain tiles download once to file:// for scroll-back
 * - Mute is feed-global (see feedAudioState)
 */
const FeedVideoPlayerInner = React.forwardRef<FeedVideoPlayerHandle, FeedVideoPlayerProps>(
  function FeedVideoPlayerInner(
    {
      uri,
      thumbnailUrl,
      contentFit = "contain",
      height = 320,
      isActive = false,
      isPreload = false,
      isRetain = false,
      style,
      onRequestPlay,
      onDoubleTapLike
    },
    ref
  ) {
    const { colors } = useTheme();
    const togglePlayRef = useRef<(() => void) | null>(null);
    const [webViewFailure, setWebViewFailure] = useState<{ key: string; resumeAt: number } | null>(null);
    const videoKey = stableBootKey(uri);
    const useAndroidNativeFallback = Platform.OS === "android" && webViewFailure?.key === videoKey;
    /** True while a native player is mounted — never swap remote→file mid-play. */
    const nativeMountedRef = useRef(false);
    // Prefer path-keyed file:// when already on disk; else sticky remote for first play.
    const [bootUri, setBootUri] = useState(
      () => peekCachedVideoUri(uri) ?? stickySignedMediaUrl(uri) ?? uri
    );

    useEffect(() => {
      let cancelled = false;
      const remote = stickySignedMediaUrl(uri) ?? uri;
      const peeked = peekCachedVideoUri(remote);
      setBootUri(peeked ?? remote);

      // Fast disk hydrate (no download) so cold process still hits prior cache files.
      void getLocalVideoUriIfExists(remote).then((local) => {
        if (cancelled || !local) return;
        if (nativeMountedRef.current) return;
        setBootUri(local);
      });

      return () => {
        cancelled = true;
      };
    }, [uri]);

    // Preload upcoming tiles without adding a second download for active playback.
    useEffect(() => {
      if (isActive || !isPreload) return;
      let cancelled = false;
      const remote = stickySignedMediaUrl(uri) ?? uri;
      void resolveCachedVideoUri(remote).then((resolved) => {
        if (cancelled || !isLocalFileUri(resolved)) return;
        // Adopt file:// only before native mount — scroll-back remounts from peek/disk.
        if (nativeMountedRef.current) return;
        setBootUri(resolved);
      });
      return () => {
        cancelled = true;
      };
    }, [uri, isActive, isPreload]);

    useEffect(() => {
      if (!ref) return;
      const handle: FeedVideoPlayerHandle = {
        togglePlay: () => {
          if (togglePlayRef.current) {
            togglePlayRef.current();
            return;
          }
          onRequestPlay?.();
        }
      };
      if (typeof ref === "function") ref(handle);
      else ref.current = handle;
      return () => {
        if (typeof ref === "function") ref(null);
        else ref.current = null;
      };
    }, [ref, onRequestPlay]);

    // Active + previous (retain) keep one native player each (max 2).
    // Brief viewability flicker used to unmount the decoder and restart the clip.
    // Hold the player a short beat after active/retain drops so reverse-scroll
    // resumes the same instance instead of remounting.
    const shouldMountPlayer = (isActive || isRetain) && !isPreload;
    const [holdPlayer, setHoldPlayer] = useState(shouldMountPlayer);

    useEffect(() => {
      if (shouldMountPlayer) {
        setHoldPlayer(true);
        return;
      }
      const timer = setTimeout(() => setHoldPlayer(false), 1400);
      return () => clearTimeout(timer);
    }, [shouldMountPlayer]);

    const showNativePlayer = shouldMountPlayer || holdPlayer;
    useEffect(() => {
      nativeMountedRef.current = showNativePlayer;
      if (!showNativePlayer) {
        // After unmount, prefer file:// if download finished while we were playing remote.
        const local = peekCachedVideoUri(uri);
        if (local) setBootUri(local);
      }
    }, [showNativePlayer, uri]);

    if (!showNativePlayer) {
      return (
        <VideoPosterShell
          thumbnailUrl={thumbnailUrl}
          contentFit={contentFit}
          height={height}
          style={style}
          colors={colors}
          showPlayIcon={!isPreload}
          onPressPlay={isPreload ? undefined : onRequestPlay}
          onDoubleTapLike={isPreload ? undefined : onDoubleTapLike}
        />
      );
    }

    if (Platform.OS === "android" && !useAndroidNativeFallback) {
      const remote = stickySignedMediaUrl(uri) ?? uri;
      return (
        <AndroidFeedVideo
          key={stableBootKey(uri)}
          uri={bootUri}
          remoteUri={remote}
          thumbnailUrl={thumbnailUrl}
          contentFit={contentFit}
          height={height}
          isActive={isActive}
          isPreload={false}
          isRetain={!isActive}
          style={style}
          onTogglePlayRef={togglePlayRef}
          onDoubleTapLike={onDoubleTapLike}
          onPlaybackError={(resumeAt) => setWebViewFailure({ key: videoKey, resumeAt })}
          onLocalCacheFailed={() => {
            void invalidateCachedVideoUri(remote);
            setBootUri(remote);
          }}
        />
      );
    }

    return (
      <ActiveFeedVideoPlayer
        key={stableBootKey(uri)}
        uri={useAndroidNativeFallback ? (stickySignedMediaUrl(uri) ?? uri) : bootUri}
        remoteUri={uri}
        resumeAt={useAndroidNativeFallback ? webViewFailure.resumeAt : 0}
        thumbnailUrl={thumbnailUrl}
        contentFit={contentFit}
        height={height}
        isActive={isActive}
        isPreload={false}
        isRetain={!isActive}
        style={style}
        colors={colors}
        onTogglePlayRef={togglePlayRef}
        onDoubleTapLike={onDoubleTapLike}
      />
    );
  }
);

function stableBootKey(remoteOrLocal: string): string {
  const q = remoteOrLocal.indexOf("?");
  return q >= 0 ? remoteOrLocal.slice(0, q) : remoteOrLocal;
}

export const FeedVideoPlayer = memo(FeedVideoPlayerInner);
