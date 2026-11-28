import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { randomUUID } from "expo-crypto";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createPost, type CreatePostPayload } from "../../api/posts.api";
import { getAuthErrorMessage } from "../../api/client";
import { AppKeyboardAvoidingView } from "../../components/ui/AppKeyboardAvoidingView";
import { AvatarImage } from "../../components/ui/AvatarImage";
import { PostVisibilitySelector, type PostVisibilityChoice } from "../../components/posts/PostVisibilitySelector";
import { formatDuration, VIDEO_MAX_DURATION_SEC, VIDEO_PICKER_MAX_DURATION_SEC } from "../../config/media.config";
import { useAuth } from "../../context/AuthContext";
import { pendingMediaDraft, type PendingMediaAsset } from "../../media/pendingMediaDraft";
import { assetFromPickerResult } from "../../media/pickerAsset";
import { deleteRemoteMediaUrls } from "../../media/sessionUploadedMedia";
import { ensureMediaLibraryRead } from "../../permissions";
import { useTheme } from "../../theme/ThemeContext";
import { fonts } from "../../theme/fonts";
import { generateVideoThumbnail, uploadOptimizedImage, uploadVideo } from "../../utils/mediaUpload";
import { extractHashtagsFromText, formatHashtagDisplay, mergeHashtags, parseHashtagFieldInput } from "../../utils/hashtagParser";
import { cleanupTempVideoUri } from "../../services/videoProcessing.service";
import { appAlert } from "../../utils/appAlert";
import { emitPostCreated } from "../../utils/postSync";
import { postDetailToProfileItem } from "../../utils/postMappers";

type DraftAttachment = { id: string; asset: PendingMediaAsset };
type CompletedUpload = { id: number; keys: string[] };

export function attachmentLimit(items: readonly { kind: "image" | "video" }[]) {
  return items.some((item) => item.kind === "video") ? 3 : 5;
}

export function FeedPostComposer() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<PostVisibilityChoice>("PUBLIC");
  const [showAudience, setShowAudience] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [requestPending, setRequestPending] = useState(false);
  const cropId = useRef<string | null>(null);
  const pickerBusy = useRef(false);
  const savingRef = useRef(false);
  const requestPayload = useRef<CreatePostPayload | null>(null);
  const uploaded = useRef(new Map<string, CompletedUpload>());
  const tempVideos = useRef(new Set<string>());
  const draftLimit = attachmentLimit(attachments.map((item) => item.asset));

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  useEffect(() => {
    const uploads = uploaded.current;
    const unsubscribe = navigation.addListener("beforeRemove", (event: { preventDefault: () => void }) => {
      if (savingRef.current) event.preventDefault();
    });
    return () => {
      unsubscribe();
      for (const uri of tempVideos.current) void cleanupTempVideoUri(uri);
      if (!requestPayload.current) {
        deleteRemoteMediaUrls([...uploads.values()].flatMap((item) => item.keys));
      }
    };
  }, [navigation]);

  useFocusEffect(useCallback(() => {
    if (!cropId.current) return;
    const id = cropId.current;
    cropId.current = null;
    const outcome = pendingMediaDraft.consumeResult();
    if (!outcome) return;
    const previous = uploaded.current.get(id);
    if (previous) {
      deleteRemoteMediaUrls(previous.keys);
      uploaded.current.delete(id);
    }
    const replacement = outcome.asset;
    if (replacement?.tempFileUri) tempVideos.current.add(replacement.tempFileUri);
    setAttachments((current) => outcome.result === "removed"
      ? current.filter((item) => item.id !== id)
      : current.map((item) => item.id === id && replacement ? { id, asset: replacement } : item));
  }, []));

  const addMedia = async () => {
    if (pickerBusy.current || saving || requestPending || attachments.length >= draftLimit) return;
    pickerBusy.current = true;
    try {
      const permission = await ensureMediaLibraryRead({
        rationaleTitle: "Add media",
        rationaleMessage: "Allow access to photos and videos to attach them to your post."
      });
      if (!permission.ok) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsEditing: false, allowsMultipleSelection: true,
        selectionLimit: 0, orderedSelection: true, quality: 0.95, videoMaxDuration: VIDEO_PICKER_MAX_DURATION_SEC
      });
      if (result.canceled || !result.assets.length) return;
      const selected: DraftAttachment[] = [];
      for (const asset of result.assets) {
        const mapped = assetFromPickerResult(asset);
        if (!mapped) return;
        selected.push({ id: randomUUID(), asset: mapped });
      }
      const next = [...attachments, ...selected];
      const limit = attachmentLimit(next.map((item) => item.asset));
      if (next.length > limit) {
        appAlert("Attachment limit", limit === 3
          ? "Posts with a video can have up to 3 attachments total. Choose fewer items and try again."
          : "You can add up to 5 photos. Choose fewer items and try again.");
        return;
      }
      setError(null);
      setAttachments(next);
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      pickerBusy.current = false;
    }
  };

  const openPreview = (item: DraftAttachment) => {
    cropId.current = item.id;
    pendingMediaDraft.open(item.asset, "replace");
    navigation.navigate("MediaPreview", { mode: "replace", allowVideo: item.asset.kind === "video", cropOnly: true });
  };

  const remove = (id: string) => {
    const previous = uploaded.current.get(id);
    if (previous) deleteRemoteMediaUrls(previous.keys);
    uploaded.current.delete(id);
    setAttachments((current) => current.filter((item) => item.id !== id));
  };

  const addTags = () => {
    const parsed = parseHashtagFieldInput(tagInput ?? "");
    if (tagInput?.trim() && parsed.length === 0) {
      setError("Use letters, numbers, or underscores in tags.");
      return;
    }
    setTags((current) => mergeHashtags(current, parsed));
    setTagInput(null);
    setError(null);
  };

  const submit = async () => {
    if (savingRef.current || pickerBusy.current) return;
    const text = description.trim();
    if (!text && !attachments.length) return;
    if (!requestPayload.current && attachments.some(({ asset }) => asset.kind === "video" &&
        (!asset.durationSec || asset.durationSec > VIDEO_MAX_DURATION_SEC))) {
      setError("Open the video preview to check its duration and trim it before posting.");
      return;
    }
    Keyboard.dismiss();
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setProgress(0);
    try {
      if (!requestPayload.current) {
        const ids: number[] = [];
        for (const [index, { id, asset }] of attachments.entries()) {
          let item = uploaded.current.get(id);
          if (!item) {
            const onProgress = (fraction: number) => setProgress((index + fraction) / attachments.length);
            if (asset.kind === "video") {
              const video = await uploadVideo(asset.uri, "posts", {
                durationSec: asset.durationSec, mimeType: asset.mimeType, fileName: asset.fileName,
                coverFrameMs: asset.coverFrameMs, onProgress
              });
              item = { id: video.mediaFileId, keys: [video.storageKey, video.thumbnailStorageKey].filter((key): key is string => !!key) };
            } else {
              const photo = await uploadOptimizedImage(asset.uri, "posts", onProgress);
              item = { id: photo.mediaFileId, keys: [photo.storageKey] };
            }
            uploaded.current.set(id, item);
          }
          ids.push(item.id);
        }
        requestPayload.current = {
          post_type: "ENTERTAINMENT", creation_source: "feed", visibility,
          title: Array.from(text.split(/\r?\n/).find((line) => line.trim())?.trim() ?? "Post").slice(0, 120).join(""),
          description: text || null,
          hashtags: mergeHashtags(tags, parseHashtagFieldInput(tagInput ?? ""), extractHashtagsFromText(text)),
          attachment_ids: ids, create_request_id: randomUUID()
        };
        setRequestPending(true);
      }
      setProgress(1);
      const post = await createPost(requestPayload.current);
      uploaded.current.clear();
      try { emitPostCreated(postDetailToProfileItem(post)); } catch { /* the post is already saved */ }
      savingRef.current = false;
      navigation.goBack();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 400 || status === 422) {
        requestPayload.current = null;
        setRequestPending(false);
      }
      setError(getAuthErrorMessage(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const editingDisabled = saving || requestPending;
  const canPost = !saving && (!!description.trim() || attachments.length > 0);
  return (
    <AppKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.header, { paddingTop: insets.top, borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={saving} onPress={() => navigation.goBack()} style={styles.iconButton}>
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Create post</Text>
        <Pressable accessibilityRole="button" disabled={!canPost} onPress={() => void submit()}
          style={[styles.publish, { backgroundColor: colors.primary, opacity: canPost ? 1 : 0.5 }]}>
          {saving ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.publishLabel}>{requestPending ? "Retry" : "Post"}</Text>}
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.identity}>
          <AvatarImage uri={user?.profilePhoto} name={user?.fullName} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: colors.text }]}>{user?.fullName}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Post audience" accessibilityState={{ expanded: showAudience }}
              disabled={editingDisabled} onPress={() => setShowAudience((value) => !value)}
              style={[styles.audience, { backgroundColor: colors.surfaceElevated }]}>
              <Ionicons name={visibility === "PUBLIC" ? "globe-outline" : "link-outline"} color={colors.primary} size={15} />
              <Text style={{ color: colors.text }}>{visibility === "PUBLIC" ? "Community" : "Connections"}</Text>
              <Ionicons name="chevron-down" color={colors.textSecondary} size={14} />
            </Pressable>
          </View>
        </View>
        {showAudience ? <PostVisibilitySelector value={visibility} disabled={editingDisabled}
          onChange={(value) => { setVisibility(value); setShowAudience(false); }} /> : null}
        <TextInput accessibilityLabel="Post description" value={description} onChangeText={setDescription}
          multiline textAlignVertical="top" editable={!editingDisabled} maxLength={5000}
          placeholder="What’s on your mind?" placeholderTextColor={colors.textMuted}
          style={[styles.description, { color: colors.text }]} />
        <View style={styles.tagRow}>
          {tags.map((tag) => (
            <Pressable key={tag} accessibilityRole="button" accessibilityLabel={`Remove tag ${tag}`}
              disabled={editingDisabled} onPress={() => setTags((current) => current.filter((item) => item !== tag))}
              style={[styles.chip, { backgroundColor: colors.surfaceElevated }]}>
              <Text style={{ color: colors.primary }}>{formatHashtagDisplay(tag)}</Text>
              <Ionicons name="close" size={15} color={colors.primary} />
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" disabled={editingDisabled}
            onPress={() => tagInput == null ? setTagInput("") : addTags()}
            style={[styles.chip, { borderColor: colors.border, borderWidth: 1 }]}>
            <Ionicons name="add" size={17} color={colors.primary} />
            <Text style={{ color: colors.primary }}>Add tags</Text>
          </Pressable>
        </View>
        {tagInput != null ? <TextInput accessibilityLabel="Hashtags" placeholder="#Temple #Community"
          placeholderTextColor={colors.textMuted} value={tagInput} onChangeText={setTagInput}
          editable={!editingDisabled} onSubmitEditing={addTags} autoFocus autoCapitalize="none" autoCorrect={false}
          style={[styles.tagInput, { color: colors.text, borderColor: colors.border }]} /> : null}
        {attachments.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="handled" contentContainerStyle={styles.previews}>
            {attachments.map((item) => <AttachmentPreview key={item.id} asset={item.asset} disabled={editingDisabled}
              onPreview={() => openPreview(item)} onRemove={() => remove(item.id)} />)}
          </ScrollView>
        ) : null}
        <Pressable accessibilityRole="button" disabled={editingDisabled || attachments.length >= draftLimit} onPress={() => void addMedia()}
          style={[styles.addMedia, { borderColor: colors.border, opacity: editingDisabled || attachments.length >= draftLimit ? 0.5 : 1 }]}>
          <Ionicons name="add" color={colors.primary} size={22} />
          <Text style={{ color: colors.primary, fontFamily: fonts.semiBold }}>Add media</Text>
        </Pressable>
        <Text accessibilityLiveRegion="polite" style={[styles.count, { color: colors.textMuted }]}>{attachments.length} of {draftLimit} added</Text>
        {saving ? <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary }}>{progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : "Posting…"}</Text> : null}
        {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.error }}>{error}</Text> : null}
      </ScrollView>
    </AppKeyboardAvoidingView>
  );
}

function AttachmentPreview({ asset, disabled, onPreview, onRemove }: {
  asset: PendingMediaAsset; disabled: boolean; onPreview: () => void; onRemove: () => void;
}) {
  const { colors } = useTheme();
  const [poster, setPoster] = useState<string | null>(null);
  const video = asset.kind === "video";
  useEffect(() => {
    if (!video) return;
    let active = true;
    setPoster(null);
    void generateVideoThumbnail(asset.uri, 500).then((result) => {
      if (active) setPoster(result?.uri ?? null);
    }).catch(() => {});
    return () => { active = false; };
  }, [asset.uri, video]);
  return (
    <View style={[styles.tile, { backgroundColor: colors.surfaceElevated }]}>
      <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={video ? "Preview video" : "Crop photo"}
        onPress={onPreview} style={StyleSheet.absoluteFill}>
        {(!video || poster) ? <Image source={{ uri: video ? poster! : asset.uri }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {video ? <View style={styles.play}><Ionicons name="play" size={20} color="#FFFFFF" /></View> : null}
        <View style={[styles.previewBadge, { backgroundColor: colors.surface }]}>
          {!video ? <Ionicons name="crop" size={15} color={colors.text} /> : null}
          <Text style={{ color: colors.text }}>{video ? asset.durationSec ? formatDuration(asset.durationSec) : "Video" : "Crop"}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={video ? "Remove video" : "Remove photo"} disabled={disabled}
        onPress={onRemove} style={[styles.remove, { backgroundColor: colors.surface }]}>
        <Ionicons name="close" size={18} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 56, paddingHorizontal: 12, paddingBottom: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { fontFamily: fonts.bold, fontSize: 20 },
  iconButton: { width: 62, height: 44, justifyContent: "center" },
  publish: { minWidth: 62, minHeight: 40, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  publishLabel: { color: "#FFFFFF", fontFamily: fonts.bold },
  body: { padding: 14, gap: 14 },
  identity: { flexDirection: "row", gap: 12, alignItems: "center" },
  name: { fontFamily: fonts.bold, fontSize: 17 },
  audience: { alignSelf: "flex-start", borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, marginTop: 4 },
  description: { minHeight: 118, fontSize: 16, lineHeight: 23, padding: 0, fontFamily: fonts.regular },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 20, paddingHorizontal: 10, minHeight: 34, flexDirection: "row", alignItems: "center", gap: 5 },
  tagInput: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
  previews: { gap: 8, paddingBottom: 3 },
  tile: { width: 112, height: 112, borderRadius: 12, overflow: "hidden" },
  remove: { position: "absolute", right: 4, top: 4, width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  play: { position: "absolute", alignSelf: "center", top: 38, backgroundColor: "rgba(0,0,0,0.56)", borderRadius: 20, width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  previewBadge: { position: "absolute", left: 5, bottom: 5, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 3, flexDirection: "row", alignItems: "center", gap: 4 },
  addMedia: { minHeight: 46, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  count: { textAlign: "center", marginTop: -8 }
});
