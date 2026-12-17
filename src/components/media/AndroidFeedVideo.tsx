/**
 * Android feed video via HTML5 <video> in a WebView.
 *
 * expo-video (ExoPlayer) frequently fails to paint / leave "loading" in Expo Go
 * on Android after SDK 57, even when the CDN MP4 is valid H.264/AAC. WebView
 * playback is reliable for progressive MP4 and preserves muted autoplay.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Animated,
  Easing,
  Modal,
  StatusBar,
  Dimensions
} from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { feedVideoControlStyles } from "./feedVideoControlStyles";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePlaybackAllowed } from "../../hooks/usePlaybackAllowed";
import { useFeedAudioControls } from "../../hooks/useFeedAudioControls";
import { registerFeedVideoPlayer, pauseOtherFeedVideos } from "../../media/feedVideoPlayback";
import { setFeedAudioMuted } from "../../media/feedAudioState";
import { markVideoUriWarmed } from "../../utils/videoUriWarmCache";
import { FeedVideoBuffering } from "./FeedMediaLoader";
import { FEED_PROGRESS_INTERVAL_MS, FeedVideoProgress, useFeedVideoProgress } from "./FeedVideoProgress";
import { FeedVideoSpeedBadge, useFeedVideoHoldSpeed } from "./FeedVideoHoldSpeed";
import { useMediaTap, type MediaDoubleTap } from "./useMediaTap";
import type { GestureResponderEvent } from "react-native";

type Props = {
  uri: string;
  /** HTTPS/CDN original — used when file:// cache fails in WebView (common in Expo Go). */
  remoteUri?: string | null;
  thumbnailUrl?: string | null;
  contentFit?: "contain" | "cover";
  height: number;
  isActive: boolean;
  isPreload: boolean;
  isRetain: boolean;
  style?: object;
  onTogglePlayRef?: React.MutableRefObject<(() => void) | null>;
  onDoubleTapLike?: MediaDoubleTap;
  onLocalCacheFailed?: (localUri: string) => void;
  onPlaybackError?: (resumeAt: number) => void;
};

function mediaBaseUrl(uri: string): string {
  if (uri.startsWith("file://")) {
    const slash = uri.lastIndexOf("/");
    return slash > 0 ? uri.slice(0, slash + 1) : "file:///";
  }
  try {
    const u = new URL(uri);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "https://localhost";
  }
}

function buildHtml(uri: string, muted: boolean, autoplay: boolean, fullscreen = false, contentFit: "contain" | "cover" = "contain"): string {
  const src = JSON.stringify(uri);
  // Android WebView often rejects play() before canplay; muted autoplay is required by policy.
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  html,body{margin:0;padding:0;background:#0B1220;width:100%;height:100%;overflow:hidden}
  video{position:absolute;inset:0;width:100%;height:100%;object-fit:${fullscreen ? "contain" : contentFit};background:#0B1220;display:block;border:0;outline:none}
  ${fullscreen ? "video{background:#000}" : ""}
</style>
</head>
<body>
<video id="v" playsinline webkit-playsinline loop preload="auto"${muted ? " muted" : ""}></video>
<script>
(function(){
  var v=document.getElementById('v');
  var src=${src};
  var wantPlay=${autoplay ? "true" : "false"};
  var userPaused=false;
  var playGen=0;
  var playBlocked=false;
  var mediaFailed=false;
  var lastTime=0;
  var lastProgressReport=0;
  var lastProgress=Date.now();
  var buffering=false;
  function post(msg){
    try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(msg);}catch(e){}
  }
  function applyMuted(m){
    v.muted=!!m;
    if(m){try{v.setAttribute('muted','');}catch(e){}}
    else{try{v.removeAttribute('muted');}catch(e){}}
  }
  applyMuted(${muted ? "true" : "false"});
  v.src=src;
  v.addEventListener('playing',function(){buffering=false;lastProgress=Date.now();post('playing');});
  v.addEventListener('waiting',function(){
    if(wantPlay&&!userPaused&&!playBlocked&&!mediaFailed&&!buffering){buffering=true;post('buffering');}
  });
  v.addEventListener('timeupdate',function(){
    if(v.currentTime!==lastTime){lastTime=v.currentTime;lastProgress=Date.now();}
    var now=Date.now();
    if(!wantPlay||userPaused||mediaFailed||v.paused||!isFinite(v.duration)||v.duration<=0)return;
    if(now-lastProgressReport<${FEED_PROGRESS_INTERVAL_MS})return;
    lastProgressReport=now;
    post('progress:'+v.currentTime+':'+v.duration);
  });
  setInterval(function(){
    if(!wantPlay||userPaused||playBlocked||mediaFailed||v.seeking)return;
    if(Date.now()-lastProgress<6000)return;
    mediaFailed=true;
    playGen++;
    v.pause();
    post('stall:'+(v.currentTime||0));
  },1000);
  v.addEventListener('pause',function(){post('paused');});
  v.addEventListener('error',function(){
    if(mediaFailed)return;
    mediaFailed=true;
    playGen++;
    post('error:'+(v.error?v.error.code:0)+':'+(v.currentTime||0));
  });
  v.addEventListener('loadeddata',function(){post('ready');tryPlay();});
  v.addEventListener('canplay',function(){tryPlay();});
  function tryPlay(){
    if(!wantPlay||userPaused||playBlocked||mediaFailed)return;
    var gen=++playGen;
    var p=v.play();
    if(!p||!p.catch)return;
    p.catch(function(err){
      if(gen!==playGen||!wantPlay||userPaused)return;
      // Interrupted by a newer pause/load — ignore.
      if(err&&err.name==='AbortError')return;
      // Autoplay policy: retry muted once, then soft-fail (user can tap play).
      if(!v.muted){
        applyMuted(true);
        post('force_muted');
        var p2=v.play();
        if(p2&&p2.catch)p2.catch(function(err2){
          if(gen!==playGen||!wantPlay||userPaused)return;
          if(err2&&err2.name==='AbortError')return;
          playBlocked=true;
          post('play_blocked');
        });
        return;
      }
      playBlocked=true;
      post('play_blocked');
    });
  }
  window.__dhSetMuted=function(m){applyMuted(m);};
  window.__dhRate=function(rate){v.playbackRate=rate;};
  window.__dhPlay=function(retry){
    if(retry!==false)playBlocked=false;
    if(!wantPlay||retry!==false)lastProgress=Date.now();
    userPaused=false;wantPlay=true;tryPlay();
  };
  window.__dhPause=function(){userPaused=true;wantPlay=false;playGen++;try{v.pause();}catch(e){}};
  window.__dhSetWantPlay=function(w){
    wantPlay=!!w;
    if(!wantPlay){playGen++;try{v.pause();}catch(e){}return;}
    if(!userPaused)tryPlay();
  };
  // Do not call play() immediately — wait for canplay/loadeddata (or RN inject).
})();
</script>
</body>
</html>`;
}

function AndroidFeedVideoInner({
  uri,
  remoteUri,
  thumbnailUrl,
  contentFit = "contain",
  height,
  isActive,
  isPreload,
  isRetain,
  style,
  onTogglePlayRef,
  onDoubleTapLike,
  onLocalCacheFailed,
  onPlaybackError
}: Props) {
  const { progress, updateProgress, resetProgress } = useFeedVideoProgress();
  useEffect(() => resetProgress(), [uri, resetProgress]);
  const playbackAllowed = usePlaybackAllowed();
  const { muted, toggleMute } = useFeedAudioControls();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const [playUri, setPlayUri] = useState(uri);
  const fellBackRef = useRef(false);
  const pauseKeyRef = useRef({ uri: playUri });
  const [windowSize, setWindowSize] = useState(() => Dimensions.get("window"));
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [ready, setReady] = useState(false);
  const [errored, setErrored] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [posterMounted, setPosterMounted] = useState(true);
  const hasPaintedFrameRef = useRef(false);
  const userPausedRef = useRef(false);
  const posterOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    setPlayUri(uri);
    fellBackRef.current = false;
    setErrored(false);
    setReady(false);
    setPlaying(false);
    hasPaintedFrameRef.current = false;
    setPosterMounted(true);
    posterOpacity.setValue(1);
  }, [uri, posterOpacity]);

  useEffect(() => {
    pauseKeyRef.current = { uri: playUri };
  }, [playUri]);

  const shouldPlay =
    playbackAllowed && ((isActive && !isPreload && !isRetain) || fullscreen) && !userPausedRef.current;

  const html = useMemo(
    () => buildHtml(playUri, muted, shouldPlay, false, contentFit),
    // Recreate document only when the clip identity changes — mute/play via JS.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playUri, contentFit]
  );

  const hidePosterSmoothly = useCallback(() => {
    setReady(true);
    setErrored(false);
    if (hasPaintedFrameRef.current) return;
    hasPaintedFrameRef.current = true;
    markVideoUriWarmed(playUri);
    Animated.timing(posterOpacity, {
      toValue: 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start(({ finished }) => {
      if (finished) setPosterMounted(false);
    });
  }, [posterOpacity, playUri]);

  const inject = useCallback((js: string) => {
    try {
      webRef.current?.injectJavaScript(`${js};true;`);
    } catch {
      /* webview gone */
    }
  }, []);
  const setPlaybackRate = useCallback((rate: number) => {
    inject(`window.__dhRate&&window.__dhRate(${rate})`);
  }, [inject]);
  const { holding, onLayout: onSpeedLayout, onPressIn: onSpeedPressIn, onPressOut: onSpeedPressOut, consumeHold } =
    useFeedVideoHoldSpeed(playbackAllowed && isActive && !isPreload && !isRetain && !fullscreen &&
      playing && !buffering && !errored, setPlaybackRate);

  const pauseSelf = useCallback(() => {
    inject("window.__dhPause&&window.__dhPause()");
    setPlaying(false);
  }, [inject]);

  useEffect(() => {
    pauseKeyRef.current = { uri };
    return registerFeedVideoPlayer(pauseKeyRef.current, pauseSelf);
  }, [uri, pauseSelf]);

  useEffect(() => {
    inject(`window.__dhSetMuted&&window.__dhSetMuted(${muted ? "true" : "false"})`);
  }, [muted, inject]);

  useEffect(() => {
    if (!playbackAllowed && fullscreen) setFullscreen(false);
  }, [playbackAllowed, fullscreen]);

  useEffect(() => {
    if (shouldPlay) {
      pauseOtherFeedVideos(pauseKeyRef.current);
      inject("window.__dhPlay&&window.__dhPlay(false)");
      return;
    }
    inject("window.__dhSetWantPlay&&window.__dhSetWantPlay(false)");
    setPlaying(false);
  }, [shouldPlay, inject, uri]);

  const onWebLoadEnd = useCallback(() => {
    inject(`window.__dhSetMuted&&window.__dhSetMuted(${muted ? "true" : "false"})`);
    if (shouldPlay && !userPausedRef.current) {
      inject("window.__dhPlay&&window.__dhPlay(false)");
    }
  }, [inject, muted, shouldPlay]);

  useEffect(() => {
    hasPaintedFrameRef.current = false;
    userPausedRef.current = false;
    setReady(false);
    setErrored(false);
    setPlaying(false);
    setPosterMounted(true);
    posterOpacity.setValue(1);
  }, [uri, posterOpacity]);

  useEffect(() => {
    if (!fullscreen) return;
    setWindowSize(Dimensions.get("window"));
    const sub = Dimensions.addEventListener("change", ({ window: next }) => setWindowSize(next));
    return () => sub.remove();
  }, [fullscreen]);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      const msg = e.nativeEvent.data;
      if (msg.startsWith("progress:")) {
        const [, position, duration] = msg.split(":");
        updateProgress(Number(position), Number(duration));
      } else if (msg === "playing") {
        setPlaying(true);
        setBuffering(false);
        setErrored(false);
        hidePosterSmoothly();
      } else if (msg === "paused") {
        setPlaying(false);
        setBuffering(false);
      } else if (msg === "buffering") {
        setBuffering(true);
      } else if (msg === "ready") {
        setReady(true);
      } else if (msg === "force_muted") {
        // Autoplay policy forced mute inside WebView — keep feed mute store in sync.
        if (!muted) setFeedAudioMuted(true);
      } else if (msg === "play_blocked") {
        // Soft fail (autoplay / not ready). Keep poster + play button; do not hard-error.
        if (__DEV__) {
          console.log("[AndroidFeedVideo] play_blocked (tap to play)", uri.slice(0, 80));
        }
        setPlaying(false);
        setReady(true);
      } else if (msg.startsWith("stall:")) {
        if (playUri.startsWith("file://") || playUri.startsWith("/")) onLocalCacheFailed?.(playUri);
        setBuffering(false);
        setPlaying(false);
        onPlaybackError?.(Math.max(0, Number(msg.slice(6)) || 0));
      } else if (msg.startsWith("error:")) {
        const [, errorCode, playbackTime] = msg.split(":");
        const resumeAt = Math.max(0, Number(playbackTime) || 0);
        const isLocal = playUri.startsWith("file://") || playUri.startsWith("/");
        if (__DEV__) {
          console.info("[AndroidFeedVideo] media fallback", {
            source: isLocal ? "cache" : "remote",
            code: Number(errorCode)
          });
        }
        const remote =
          remoteUri && !remoteUri.startsWith("file://") && remoteUri !== playUri ? remoteUri : null;
        if (isLocal && remote && !fellBackRef.current && resumeAt === 0) {
          fellBackRef.current = true;
          onLocalCacheFailed?.(playUri);
          setPlayUri(remote);
          setErrored(false);
          setReady(false);
          setPlaying(false);
          hasPaintedFrameRef.current = false;
          setPosterMounted(true);
          posterOpacity.setValue(1);
          return;
        }
        setErrored(true);
        setReady(true);
        setPlaying(false);
        if (isLocal) onLocalCacheFailed?.(playUri);
        onPlaybackError?.(resumeAt);
      }
    },
    [hidePosterSmoothly, muted, playUri, remoteUri, onLocalCacheFailed, onPlaybackError, posterOpacity, updateProgress, uri]
  );

  const togglePlay = useCallback(() => {
    if (!playbackAllowed) return;
    if ((isPreload || isRetain) && !isActive && !fullscreen) return;
    if (playing) {
      userPausedRef.current = true;
      pauseSelf();
      return;
    }
    userPausedRef.current = false;
    pauseOtherFeedVideos(pauseKeyRef.current);
    inject("window.__dhPlay&&window.__dhPlay()");
  }, [
    playbackAllowed,
    isPreload,
    isRetain,
    isActive,
    fullscreen,
    playing,
    pauseSelf,
    inject
  ]);

  useEffect(() => {
    if (!onTogglePlayRef) return;
    onTogglePlayRef.current = togglePlay;
    return () => {
      if (onTogglePlayRef.current === togglePlay) onTogglePlayRef.current = null;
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
          position: "absolute",
          top: -2,
          left: -2,
          right: -2,
          bottom: -2,
          backgroundColor: "#0B1220",
          borderWidth: 0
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
          width: windowSize.width,
          height: windowSize.height,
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
    [height, windowSize.width, windowSize.height]
  );

  if (isPreload && !isActive) {
    return (
      <View style={[s.wrap, style]}>
        {thumbnailUrl ? (
          <Image
            source={{ uri: thumbnailUrl }}
            style={s.poster}
            contentFit={contentFit}
            cachePolicy="memory-disk"
            transition={0}
          />
        ) : null}
      </View>
    );
  }

  const posterVisible = posterMounted && Boolean(thumbnailUrl);
  const showLoader = shouldPlay && !errored && (buffering || (!hasPaintedFrameRef.current && !ready));
  const showPausedGlyph =
    !showLoader && (!posterVisible || errored) && !playing && ready && isActive && !isRetain;

  const web = (
    <WebView
      key={playUri}
      ref={webRef}
      style={s.video}
      containerStyle={{ backgroundColor: "#0B1220", flex: 1 }}
      originWhitelist={["*"]}
      source={{ html, baseUrl: mediaBaseUrl(playUri) }}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="always"
      allowsFullscreenVideo
      allowFileAccess
      allowFileAccessFromFileURLs
      allowUniversalAccessFromFileURLs
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      androidLayerType="hardware"
      onMessage={onMessage}
      onLoadEnd={onWebLoadEnd}
      pointerEvents="none"
    />
  );

  return (
    <>
      <View style={[s.wrap, style]}>
        {!fullscreen ? web : <View style={s.video} />}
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
          <View style={[s.center, { backgroundColor: "rgba(15,23,42,0.28)" }]} pointerEvents="none">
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
            accessibilityLabel={playing ? "Pause video" : "Play video"}
          >
            {showPausedGlyph ? (
              <View style={feedVideoControlStyles.play} pointerEvents="none">
                <Ionicons name="play" size={23} color="#15251F" style={feedVideoControlStyles.playIcon} />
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
              onPress={() => playbackAllowed && setFullscreen(true)}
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
          onRequestClose={() => setFullscreen(false)}
          statusBarTranslucent
        >
          <StatusBar hidden />
          <View style={s.fsRoot}>
            <WebView
              style={s.fsVideo}
              originWhitelist={["*"]}
              source={{ html: buildHtml(uri, muted, true, true), baseUrl: mediaBaseUrl(uri) }}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              javaScriptEnabled
              domStorageEnabled
              mixedContentMode="always"
              allowsFullscreenVideo
              allowFileAccess
              allowFileAccessFromFileURLs
              allowUniversalAccessFromFileURLs
              scrollEnabled={false}
              onMessage={onMessage}
            />
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleSurfacePress}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause video" : "Play video"}
            />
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
                onPress={() => setFullscreen(false)}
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

export const AndroidFeedVideo = memo(AndroidFeedVideoInner);
