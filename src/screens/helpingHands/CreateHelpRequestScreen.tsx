import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Image,
  Platform,
  useWindowDimensions,
  ActivityIndicator
} from "react-native";
import { AppKeyboardAvoidingView } from "../../components/ui/AppKeyboardAvoidingView";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createPost, getPost, updatePost } from "../../api/posts.api";
import { getErrorStatus } from "../../api/client";
import { uploadOptimizedImage, isAllowedImageType, getMimeFromUri } from "../../utils/mediaUpload";
import { MatrimonyScreenHeader } from "../../components/matrimony/MatrimonyScreenHeader";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { useTheme } from "../../theme/ThemeContext";
import { spacing, radius } from "../../theme/spacing";
import { textField, textFieldMultiline } from "../../theme/textField";
import { appAlert } from "../../utils/appAlert";
import { ensureMediaLibraryRead } from "../../permissions";
import { useKeyboardWindowOverlap } from "../../hooks/useKeyboardHeight";
import type { RootStackParamList } from "../../navigation/types";
import {
  HELP_CATEGORIES,
  HELP_URGENCIES,
  HELP_MAX_PHOTOS
} from "../../constants/helpingHands";
import {
  createSessionUploadedMedia,
  useDeleteSessionMediaOnLeave
} from "../../media/sessionUploadedMedia";

const EDITABLE_HELP_STATUSES = new Set(["OPEN", "IN_PROGRESS"]);

export function CreateHelpRequestScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, "CreateHelpRequest">>();
  const editPostId = route.params?.editPostId;
  const isEditing = editPostId != null && editPostId > 0;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(0);
  const { overlap: keyboardOverlap } = useKeyboardWindowOverlap(width, viewportHeight || height);
  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<string | null>(null);
  const [urgency, setUrgency] = useState<string>("NORMAL");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [galleryUrls, setGalleryUrls] = useState<string[]>([]);
  const [galleryPreviews, setGalleryPreviews] = useState<string[]>([]);
  const [location, setLocation] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(isEditing);
  const [error, setError] = useState<string | null>(null);
  const sessionMedia = useRef(createSessionUploadedMedia()).current;
  const committedRef = useRef(false);
  const busyRef = useRef(false);
  busyRef.current = uploading || saving;

  useDeleteSessionMediaOnLeave(navigation, sessionMedia, {
    isCommitted: () => committedRef.current,
    isBusy: () => busyRef.current
  });

  useEffect(() => {
    if (!isEditing || editPostId == null) return;
    let cancelled = false;
    (async () => {
      try {
        const post = await getPost(editPostId);
        if (cancelled) return;
        if (post.post_type !== "HELP_REQUEST") {
          appAlert("Unavailable", "Only Helping Hands requests can be edited here.", [
            { text: "OK", onPress: () => navigation.goBack() }
          ]);
          return;
        }
        const status = (post.help_status || "OPEN").toUpperCase();
        if (!EDITABLE_HELP_STATUSES.has(status)) {
          appAlert(
            "Cannot edit",
            "Closed, cancelled, or expired requests cannot be edited. You can delete them from the request page.",
            [{ text: "OK", onPress: () => navigation.goBack() }]
          );
          return;
        }
        setCategory(post.help_category ?? null);
        setUrgency(post.help_urgency ?? "NORMAL");
        setTitle(post.title ?? "");
        setDescription(post.description ?? "");
        const gallery =
          post.help_gallery && post.help_gallery.length > 0
            ? post.help_gallery
            : post.media_url
              ? [post.media_url]
              : [];
        setGalleryUrls(gallery);
        setGalleryPreviews(gallery);
        setLocation(post.help_location ?? "");
        setPhone(post.help_contact_phone ?? "");
      } catch (e) {
        if (!cancelled) {
          setError((e as any)?.response?.data?.message ?? "Failed to load request");
        }
      } finally {
        if (!cancelled) setLoadingEdit(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editPostId, isEditing, navigation]);

  const s = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.background },
        body: { padding: spacing.lg, paddingBottom: 40 },
        stepLabel: {
          fontSize: 12,
          fontWeight: "600",
          color: colors.primary,
          marginBottom: 6
        },
        heading: {
          fontSize: 20,
          fontWeight: "700",
          color: colors.text,
          marginBottom: 8
        },
        sub: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.lg, lineHeight: 19 },
        grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
        cat: {
          width: "47%",
          flexGrow: 1,
          padding: spacing.md,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          gap: 8
        },
        catActive: {
          borderColor: colors.primary,
          backgroundColor: colors.primary + "14"
        },
        label: {
          fontSize: 12,
          fontWeight: "600",
          color: colors.text,
          marginBottom: 8,
          marginTop: spacing.md
        },
        input: {
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          paddingHorizontal: 14,
          ...textField,
          color: colors.text
        },
        area: { minHeight: 120, ...textFieldMultiline },
        chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
        chip: {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface
        },
        chipActive: {
          borderColor: colors.primary,
          backgroundColor: colors.primary + "18"
        },
        photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
        photo: {
          width: 96,
          height: 96,
          borderRadius: radius.lg,
          backgroundColor: colors.border
        },
        addPhoto: {
          width: 96,
          height: 96,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface
        },
        footer: {
          flexDirection: "row",
          gap: 10,
          padding: spacing.lg,
          paddingBottom: Math.max(insets.bottom, 16),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.background
        }
      }),
    [colors, insets.bottom]
  );

  const pickPhotos = useCallback(async () => {
    const permission = await ensureMediaLibraryRead({
      rationaleTitle: "Attach photos",
      rationaleMessage:
        "Digital House needs access to your photos so you can attach images to this help request."
    });
    if (!permission.ok) return;
    const remaining = HELP_MAX_PHOTOS - galleryUrls.length;
    if (remaining <= 0) {
      appAlert("Photo limit", `You can add up to ${HELP_MAX_PHOTOS} photos.`);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.9
    });
    if (result.canceled || !result.assets?.length) return;
    setUploading(true);
    setError(null);
    try {
      const nextUrls = [...galleryUrls];
      const nextPreviews = [...galleryPreviews];
      for (const asset of result.assets) {
        const mime = (asset as any).mimeType || getMimeFromUri(asset.uri);
        if (!isAllowedImageType(mime)) continue;
        const { publicUrl } = await uploadOptimizedImage(asset.uri, "help");
        nextUrls.push(publicUrl);
        nextPreviews.push(asset.uri);
        sessionMedia.track(publicUrl);
      }
      setGalleryUrls(nextUrls.slice(0, HELP_MAX_PHOTOS));
      setGalleryPreviews(nextPreviews.slice(0, HELP_MAX_PHOTOS));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }, [galleryPreviews, galleryUrls]);

  const removePhoto = useCallback(
    (index: number) => {
      const url = galleryUrls[index];
      setGalleryUrls((prev) => prev.filter((_, i) => i !== index));
      setGalleryPreviews((prev) => prev.filter((_, i) => i !== index));
      if (url) sessionMedia.deleteTracked(url);
    },
    [galleryUrls, sessionMedia]
  );

  const canNext = useMemo(() => {
    if (step === 1) return !!category;
    if (step === 2) return title.trim().length >= 3 && description.trim().length >= 20;
    if (step === 3) return true;
    if (step === 4) return location.trim().length >= 2 && phone.trim().length >= 8;
    return false;
  }, [category, description, location, phone, step, title]);

  const publish = useCallback(async () => {
    if (!category) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        media_url: galleryUrls[0] ?? null,
        urgent: urgency === "URGENT" || urgency === "CRITICAL",
        help_category: category,
        help_urgency: urgency,
        help_location: location.trim(),
        help_contact_phone: phone.trim(),
        help_gallery: galleryUrls
      };
      if (isEditing && editPostId != null) {
        await updatePost(editPostId, payload);
        sessionMedia.release();
        committedRef.current = true;
        navigation.replace("PostDetail", { postId: editPostId });
      } else {
        const created = await createPost({
          post_type: "HELP_REQUEST",
          creation_source: "helping_hands",
          ...payload,
          help_gallery: galleryUrls.length ? galleryUrls : undefined
        });
        sessionMedia.release();
        committedRef.current = true;
        navigation.replace("PostDetail", { postId: created.id });
      }
    } catch (e) {
      const status = getErrorStatus(e);
      if (status === 401) navigation.reset({ index: 0, routes: [{ name: "Login" }] });
      else if (status === 403)
        navigation.reset({ index: 0, routes: [{ name: "PendingApproval" }] });
      else
        setError(
          (e as any)?.response?.data?.message ??
            (isEditing ? "Failed to save changes" : "Failed to publish request")
        );
    } finally {
      setSaving(false);
    }
  }, [
    category,
    description,
    editPostId,
    galleryUrls,
    isEditing,
    location,
    navigation,
    phone,
    title,
    urgency
  ]);

  if (loadingEdit) {
    return (
      <View style={[s.root, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={{ marginTop: 12, color: colors.textMuted }}>Loading request…</Text>
      </View>
    );
  }

  return (
    <View
      style={s.root}
      onLayout={Platform.OS === "android"
        ? (event) => setViewportHeight(event.nativeEvent.layout.height)
        : undefined}
    >
      <MatrimonyScreenHeader
        title={isEditing ? "Edit Request" : "Create Request"}
        onBack={() => navigation.goBack()}
      />
      {/*
        androidPad=false: shrinking the flex child when the keyboard opens remounts/blurs
        multiline description on Android. Move the footer so the scroll viewport
        ends above the keyboard.
      */}
      <AppKeyboardAvoidingView style={{ flex: 1 }} androidPad={false}>
        <ScrollView
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="always"
          // "on-drag" / default Android dismiss + focus scroll dismissed the description keyboard.
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
          showsVerticalScrollIndicator={false}
        >
          <Text style={s.stepLabel}>Step {step} of 4</Text>
          {step === 1 ? (
            <>
              <Text style={s.heading}>What kind of help?</Text>
              <Text style={s.sub}>Choose one category so the right people can find you.</Text>
              <View style={s.grid}>
                {HELP_CATEGORIES.map((c) => (
                  <Pressable
                    key={c.value}
                    style={[s.cat, category === c.value && s.catActive]}
                    onPress={() => setCategory(c.value)}
                  >
                    <Ionicons
                      name={c.icon}
                      size={22}
                      color={category === c.value ? colors.primary : colors.textMuted}
                    />
                    <Text
                      style={{
                        fontWeight: "700",
                        color: category === c.value ? colors.primary : colors.text
                      }}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={s.label}>Urgency</Text>
              <View style={s.chipRow}>
                {HELP_URGENCIES.map((u) => (
                  <Pressable
                    key={u.value}
                    style={[s.chip, urgency === u.value && s.chipActive]}
                    onPress={() => setUrgency(u.value)}
                  >
                    <Text
                      style={{
                        fontWeight: "600",
                        color: urgency === u.value ? colors.primary : colors.textMuted
                      }}
                    >
                      {u.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Text style={s.heading}>Tell your story</Text>
              <Text style={s.sub}>A clear title and short description help people respond faster.</Text>
              <Text style={s.label}>Title</Text>
              <TextInput
                style={s.input}
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Need blood donors for surgery"
                placeholderTextColor={colors.textMuted}
                maxLength={255}
                returnKeyType="next"
                blurOnSubmit={false}
              />
              <Text style={s.label}>Description (min 20 characters)</Text>
              <TextInput
                style={[s.input, s.area]}
                value={description}
                onChangeText={setDescription}
                placeholder="Share what you need and how someone can help…"
                placeholderTextColor={colors.textMuted}
                multiline
                textAlignVertical="top"
                blurOnSubmit={false}
                scrollEnabled
                maxLength={5000}
              />
            </>
          ) : null}

          {step === 3 ? (
            <>
              <Text style={s.heading}>Photos (optional)</Text>
              <Text style={s.sub}>
                Add a cover or supporting images if they help explain the request.
              </Text>
              <View style={s.photoRow}>
                {galleryPreviews.map((uri, i) => (
                  <Pressable key={uri + i} onLongPress={() => removePhoto(i)}>
                    <Image source={{ uri }} style={s.photo} />
                  </Pressable>
                ))}
                {galleryUrls.length < HELP_MAX_PHOTOS ? (
                  <Pressable style={s.addPhoto} onPress={() => void pickPhotos()} disabled={uploading}>
                    <Ionicons name="camera-outline" size={28} color={colors.textMuted} />
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>
                      {uploading ? "Uploading…" : "Add"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <Text style={{ marginTop: 12, fontSize: 12, color: colors.textMuted }}>
                Long-press a photo to remove it.
              </Text>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <Text style={s.heading}>Location & contact</Text>
              <Text style={s.sub}>Helpers need a place and a way to reach you.</Text>
              <Text style={s.label}>Location</Text>
              <TextInput
                style={s.input}
                value={location}
                onChangeText={setLocation}
                placeholder="City / area"
                placeholderTextColor={colors.textMuted}
                blurOnSubmit={false}
              />
              <Text style={s.label}>Contact phone</Text>
              <TextInput
                style={s.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone number"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
              />
            </>
          ) : null}

          {error ? (
            <Text style={{ color: colors.error, marginTop: spacing.md }}>{error}</Text>
          ) : null}
        </ScrollView>

        <View
          style={[
            s.footer,
            Platform.OS === "android" && keyboardOverlap > 0
              ? { marginBottom: keyboardOverlap }
              : null
          ]}
        >
          {step > 1 ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton title="Back" variant="secondary" onPress={() => setStep((x) => x - 1)} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            {step < 4 ? (
              <PrimaryButton
                title="Continue"
                disabled={!canNext}
                onPress={() => setStep((x) => x + 1)}
              />
            ) : (
              <PrimaryButton
                title={isEditing ? "Save changes" : "Publish"}
                loading={saving}
                disabled={!canNext || saving}
                onPress={() => void publish()}
              />
            )}
          </View>
        </View>
      </AppKeyboardAvoidingView>
    </View>
  );
}
