import Animated from "react-native-reanimated";
import { AnimatedPopup, useAnimatedPopup } from "../../components/ui/AnimatedPopup";
import { openMainTab } from "../../navigation/mainTabs";
import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Linking,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from "react-native";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  getPost,
  likePost,
  savePost,
  unsavePost,
  reportPost,
  updatePost,
  deletePost,
  expressJobInterest,
  listJobInterests
} from "../../api/posts.api";
import type { PostDetailResponse, PostLiker } from "../../api/posts.api";
import { getErrorStatus } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { PostAttachmentCarousel } from "../../components/home/PostAttachmentCarousel";
import { PostMedia } from "../../components/home/PostMedia";
import { MarketplaceGallery } from "../../components/marketplace/MarketplaceGallery";
import { AvatarImage } from "../../components/ui/AvatarImage";
import { CommentSheet } from "../../components/feed/CommentSheet";
import { LikesBottomSheet } from "../../components/likes/LikesBottomSheet";
import { PostActionsBottomSheet, type PostSharePayload } from "../../components/share/PostActionsBottomSheet";
import { ModalKeyboardAvoiding } from "../../components/ui/ModalKeyboardAvoiding";
import { useModalKeyboardPad } from "../../hooks/useModalKeyboardPad";
import { timeAgo } from "../../utils/timeAgo";
import { PostTypeIconBadge } from "../../components/home/PostTypeIconBadge";
import { emitPostUpdated } from "../../utils/postSync";
import { hapticLike, hapticSave } from "../../utils/feedHaptics";
import { useTheme } from "../../theme/ThemeContext";
import { typography } from "../../theme/typography";
import { spacing, radius } from "../../theme/spacing";
import { textField, textFieldMultiline } from "../../theme/textField";
import { messages } from "../../theme/messages";
import { appAlert } from "../../utils/appAlert";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { chatParamsForShare, chatShareDraftFromPost } from "../../navigation/chatShare";
import {
  formatEmploymentType,
  formatJobExperience,
  formatJobSalary,
  formatWorkMode,
  deriveJobListingStatus,
  formatJobDeadline,
  formatApplicationStatus,
  isValidIndianMobile,
  normalizeIndianMobile
} from "../../constants/jobs";
import {
  formatMarketplaceCategory,
  formatMarketplaceCondition,
  formatMarketplacePrice,
  formatMarketplaceStatus,
  formatMarketplaceExpiry
} from "../../constants/marketplace";
import {
  formatHelpCategory,
  formatHelpUrgency,
  helpLifecycleBadge,
  formatHelpExpiresIn
} from "../../constants/helpingHands";
import {
  offerHelp,
  listHelpHelpers,
  completeHelpRequest,
  extendHelpRequest,
  type HelpHelper
} from "../../api/helpingHands.api";

const HEART_COLOR = "#E91E63";
const HELPERS_PAGE_SIZE = 10;

type PostDetailParams = { postId: number };

export function PostDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ PostDetail: PostDetailParams }, "PostDetail">>();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { keyboardHeight, keyboardOpen } = useModalKeyboardPad();
  const postId = route.params?.postId;

  const [post, setPost] = useState<PostDetailResponse | null>(null);
  const mediaBounds = useRef({ top: 0, height: 0 });
  const viewport = useRef({ top: 0, height: 0 });
  const [carouselVisible, setCarouselVisible] = useState(false);
  const checkCarouselVisibility = () => {
    const media = mediaBounds.current;
    const window = viewport.current;
    setCarouselVisible(media.height > 0 && media.top + media.height > window.top &&
      media.top < window.top + window.height);
  };
  const onDetailScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    viewport.current = { top: event.nativeEvent.contentOffset.y, height: event.nativeEvent.layoutMeasurement.height };
    checkCarouselVisibility();
  };
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liking, setLiking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingJob, setUpdatingJob] = useState(false);
  const [interestBusy, setInterestBusy] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const applyPopup = useAnimatedPopup(applyModalOpen);
  const [applyMobile, setApplyMobile] = useState("");
  const [applyMessage, setApplyMessage] = useState("");
  const [applyMobileError, setApplyMobileError] = useState<string | null>(null);
  const [helpBusy, setHelpBusy] = useState(false);
  const [resolveModalOpen, setResolveModalOpen] = useState(false);
  const resolvePopup = useAnimatedPopup(resolveModalOpen);
  const [resolveSelectedIds, setResolveSelectedIds] = useState<number[]>([]);
  const [resolveAppreciation, setResolveAppreciation] = useState("");
  const [helpHelpers, setHelpHelpers] = useState<HelpHelper[]>([]);
  const [helpHelpersTotal, setHelpHelpersTotal] = useState(0);
  const [helpHelpersNextOffset, setHelpHelpersNextOffset] = useState<number | null>(null);
  const [helpHelpersLoadingMore, setHelpHelpersLoadingMore] = useState(false);
  const helpHelpersNextOffsetRef = React.useRef<number | null>(null);
  helpHelpersNextOffsetRef.current = helpHelpersNextOffset;
  const [interestItems, setInterestItems] = useState<
    {
      id: number;
      from_user_id: number;
      message: string | null;
      created_at: string;
      author: { id: number; name: string; profile_image: string | null };
    }[]
  >([]);
  const [interestTotal, setInterestTotal] = useState(0);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [likesOpen, setLikesOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState<PostSharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyHelpersPage = useCallback(
    (mode: "replace" | "append", data: { items: HelpHelper[]; total: number; nextOffset: number | null }) => {
      setHelpHelpers((prev) => {
        if (mode !== "append") return data.items;
        const seen = new Set(prev.map((h) => h.id));
        return [...prev, ...data.items.filter((h) => !seen.has(h.id))];
      });
      setHelpHelpersTotal(data.total);
      setHelpHelpersNextOffset(data.nextOffset);
    },
    []
  );

  const loadHelpHelpersPage = useCallback(
    async (mode: "replace" | "append", id: number) => {
      const offset = mode === "append" ? helpHelpersNextOffsetRef.current ?? 0 : 0;
      if (mode === "append" && helpHelpersNextOffsetRef.current == null) return;
      const helpers = await listHelpHelpers(id, { limit: HELPERS_PAGE_SIZE, offset });
      applyHelpersPage(mode, helpers);
    },
    [applyHelpersPage]
  );

  const loadPost = useCallback(async () => {
    if (postId == null) return;
    try {
      const data = await getPost(postId);
      setPost(data);
      setError(null);
      if (data.post_type === "JOB" && user?.id != null && data.user_id === user.id) {
        try {
          const interests = await listJobInterests(postId, undefined, { page: 1, limit: 5 });
          setInterestItems(interests.items);
          setInterestTotal(interests.total);
        } catch {
          setInterestItems([]);
          setInterestTotal(0);
        }
      }
      if (data.post_type === "HELP_REQUEST") {
        try {
          await loadHelpHelpersPage("replace", postId);
        } catch {
          setHelpHelpers([]);
          setHelpHelpersTotal(0);
          setHelpHelpersNextOffset(null);
        }
      } else {
        setHelpHelpers([]);
        setHelpHelpersTotal(0);
        setHelpHelpersNextOffset(null);
      }
      if (!(data.post_type === "JOB" && user?.id != null && data.user_id === user.id)) {
        setInterestItems([]);
        setInterestTotal(0);
      }
    } catch (e) {
      const status = getErrorStatus(e);
      if (status === 401) navigation.reset({ index: 0, routes: [{ name: "Login" }] });
      else if (status === 403) navigation.reset({ index: 0, routes: [{ name: "PendingApproval" }] });
      else setError((e as any)?.response?.data?.message ?? messages.error.generic);
    }
  }, [postId, navigation, user?.id, loadHelpHelpersPage]);

  const refresh = useCallback(async () => {
    if (postId == null) return;
    setRefreshing(true);
    await loadPost();
    setRefreshing(false);
  }, [postId, loadPost]);

  useEffect(() => {
    if (postId != null) {
      setLoading(true);
      loadPost().finally(() => setLoading(false));
    }
  }, [postId, loadPost]);

  const syncToFeed = useCallback(
    (patch: { likeCount?: number; commentCount?: number; likedByMe?: boolean; savedByMe?: boolean }) => {
      if (postId != null) emitPostUpdated(postId, patch);
    },
    [postId]
  );

  const handleLike = useCallback(async () => {
    if (postId == null || !post || liking) return;
    setLiking(true);

    const prevLiked = post.liked_by_me;
    const prevCount = post.like_count;
    const nextLiked = !prevLiked;

    setPost((p) =>
      p
        ? {
            ...p,
            liked_by_me: nextLiked,
            like_count: Math.max(0, prevCount + (nextLiked ? 1 : -1))
          }
        : null
    );
    void hapticLike();

    try {
      const res = await likePost(postId);
      setPost((p) => (p ? { ...p, like_count: res.like_count, liked_by_me: res.liked } : null));
      syncToFeed({ likeCount: res.like_count, likedByMe: res.liked });
    } catch {
      setPost((p) => (p ? { ...p, liked_by_me: prevLiked, like_count: prevCount } : null));
    } finally {
      setLiking(false);
    }
  }, [postId, post, liking, syncToFeed]);

  const handleSave = useCallback(async () => {
    if (postId == null || !post || saving) return;
    setSaving(true);

    const wasSaved = post.saved_by_me ?? false;
    setPost((p) => (p ? { ...p, saved_by_me: !wasSaved } : null));
    void hapticSave();

    try {
      if (wasSaved) await unsavePost(postId);
      else await savePost(postId);
      syncToFeed({ savedByMe: !wasSaved });
    } catch {
      setPost((p) => (p ? { ...p, saved_by_me: wasSaved } : null));
    } finally {
      setSaving(false);
    }
  }, [postId, post, saving, syncToFeed]);

  const openShareSheet = useCallback(() => {
    if (!post || postId == null) return;
    setShareOpen({
      postId,
      title: post.title,
      authorName: post.author?.name ?? "Member",
      authorUserId: post.author?.id ?? null,
      mediaUrl: post.media_url,
      mediaType: post.media_type,
      thumbnailUrl: post.thumbnail_url,
      originalPostId: post.original_post_id ?? null,
      repostedByMe: post.reposted_by_me ?? false
    });
  }, [post, postId]);

  const handleCommentCountChange = useCallback(
    (count: number) => {
      setPost((p) => (p ? { ...p, comment_count: count } : null));
      syncToFeed({ commentCount: count });
    },
    [syncToFeed]
  );

  const handleReport = useCallback(() => {
    if (postId == null || !post) return;
    if (post.post_type === "MARKETPLACE") {
      const submit = async (reason: string) => {
        try {
          await reportPost(postId, reason);
          appAlert("Report submitted", "Thank you. We will review this listing.");
        } catch (e) {
          appAlert(
            "Error",
            (e as any)?.response?.data?.message ?? "Failed to submit report."
          );
        }
      };
      appAlert("Report listing", "Why are you reporting this listing?", [
        { text: "Cancel", style: "cancel" },
        { text: "Spam", onPress: () => void submit("Spam") },
        { text: "Fake listing", onPress: () => void submit("Fake Listing") },
        {
          text: "More reasons…",
          onPress: () =>
            appAlert("Report reason", "Choose one:", [
              { text: "Cancel", style: "cancel" },
              { text: "Duplicate", onPress: () => void submit("Duplicate") },
              { text: "Wrong category", onPress: () => void submit("Wrong Category") },
              {
                text: "Illegal / sold / other",
                onPress: () =>
                  appAlert("Final reason", undefined, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Illegal item", onPress: () => void submit("Illegal Item") },
                    { text: "Already sold", onPress: () => void submit("Already Sold") },
                    { text: "Other", onPress: () => void submit("Other") }
                  ])
              }
            ])
        }
      ]);
      return;
    }
    appAlert("Report post", "Do you want to report this post for review?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Report",
        style: "destructive",
        onPress: async () => {
          try {
            await reportPost(postId, "Reported by user");
            appAlert("Report submitted", "Thank you. We will review this post.");
          } catch {
            appAlert("Error", "Failed to submit report.");
          }
        }
      }
    ]);
  }, [post, postId]);

  const handleToggleJobStatus = useCallback(() => {
    if (postId == null || !post || post.post_type !== "JOB" || updatingJob) return;
    const listingStatus = deriveJobListingStatus(
      post.job_status,
      post.job_application_deadline
    );
    const isClosed = post.job_status === "CLOSED" || listingStatus !== "OPEN";
    if (isClosed) {
      appAlert(
        "Reopen this job?",
        "Set a new application deadline in the edit form to start accepting applications again.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Edit listing",
            onPress: () =>
              navigation.navigate("CreatePost", {
                initialPostType: "JOB",
                editPostId: postId
              })
          }
        ]
      );
      return;
    }
    appAlert(
      "Close this job?",
      "Closed jobs stay visible under Closed, but are hidden from Open jobs.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Close job",
          style: "destructive",
          onPress: async () => {
            setUpdatingJob(true);
            try {
              const updated = await updatePost(postId, { job_status: "CLOSED" });
              setPost(updated);
              appAlert("Updated", "Job marked as closed.");
            } catch {
              appAlert("Error", "Could not update job status.");
            } finally {
              setUpdatingJob(false);
            }
          }
        }
      ]
    );
  }, [navigation, post, postId, updatingJob]);

  const handleMarkSold = useCallback(() => {
    if (postId == null || !post || post.post_type !== "MARKETPLACE" || updatingJob) return;
    if (post.marketplace_status !== "LIVE") return;
    appAlert("Mark as sold?", "Buyers will no longer see this listing in Marketplace browse.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark sold",
        style: "destructive",
        onPress: async () => {
          setUpdatingJob(true);
          try {
            const updated = await updatePost(postId, { marketplace_status: "SOLD" });
            setPost(updated);
            appAlert("Updated", "Listing marked as sold.");
          } catch (e) {
            appAlert(
              "Error",
              (e as any)?.response?.data?.message ?? "Could not update listing."
            );
          } finally {
            setUpdatingJob(false);
          }
        }
      }
    ]);
  }, [post, postId, updatingJob]);

  const openChatSharingPost = useCallback(
    (other: { userId: number; name: string; profileImage?: string | null }) => {
      if (!post) return;
      navigation.navigate("Chat", chatParamsForShare(other, chatShareDraftFromPost(post)));
    },
    [navigation, post]
  );

  const handleContactSeller = useCallback(() => {
    if (!post || post.post_type !== "MARKETPLACE") return;
    if (post.marketplace_status !== "LIVE") {
      appAlert("Unavailable", "This listing is not available for contact.");
      return;
    }
    appAlert(
      "Contact seller",
      "Meet safely in public. Digital House does not handle payments or delivery.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Open chat",
          onPress: () =>
            openChatSharingPost({
              userId: post.user_id,
              name: post.author.name,
              profileImage: post.author.profile_image
            })
        }
      ]
    );
  }, [openChatSharingPost, post]);

  const submitJobApplication = useCallback(
    async (contactMobile: string, message?: string) => {
      if (postId == null || !post) return;
      setInterestBusy(true);
      try {
        const res = await expressJobInterest(postId, {
          contact_mobile: contactMobile,
          message: message?.trim() || null
        });
        setPost((p) =>
          p
            ? {
                ...p,
                job_interested_by_me: true,
                job_can_message_poster: res.canMessage,
                job_interest_count: (p.job_interest_count ?? 0) + 1
              }
            : null
        );
        setApplyModalOpen(false);
        setApplyMessage("");
        setApplyMobileError(null);
        const canMessage = res.canMessage;
        const alertButtons: {
          text: string;
          style?: "cancel" | "default" | "destructive";
          onPress?: () => void;
        }[] = [
          {
            text: "View My Applications",
            onPress: () =>
              navigation.navigate("JobsHome", { initialMode: "applications" })
          },
          {
            text: "Back to Jobs",
            onPress: () => navigation.navigate("JobsHome")
          }
        ];
        if (canMessage) {
          alertButtons.unshift({
            text: "Message",
            onPress: () =>
              openChatSharingPost({
                userId: post.user_id,
                name: post.author.name,
                profileImage: post.author.profile_image
              })
          });
        }
        appAlert("Application submitted", "The employer was notified of your application.", alertButtons);
      } catch (e) {
        appAlert(
          "Error",
          (e as any)?.response?.data?.message ??
            (e instanceof Error ? e.message : "Could not apply.")
        );
      } finally {
        setInterestBusy(false);
      }
    },
    [navigation, openChatSharingPost, post, postId]
  );

  const handleExpressInterest = useCallback(() => {
    if (postId == null || !post || post.post_type !== "JOB" || interestBusy) return;
    if (post.job_interested_by_me) {
      if (post.job_can_message_poster) {
        openChatSharingPost({
          userId: post.user_id,
          name: post.author.name,
          profileImage: post.author.profile_image
        });
      } else {
        appAlert(
          "Already applied",
          "You already applied. Connect with the poster to message them."
        );
      }
      return;
    }
    if (post.job_accepting_applications === false) {
      appAlert("Applications closed", "This job is no longer accepting applications.");
      return;
    }
    if (post.job_status === "CLOSED") {
      appAlert("Closed", "This job is no longer accepting applications.");
      return;
    }
    setApplyMobileError(null);
    setApplyModalOpen(true);
  }, [interestBusy, openChatSharingPost, post, postId]);

  const handleConfirmApply = useCallback(() => {
    const normalized = normalizeIndianMobile(applyMobile);
    if (!isValidIndianMobile(normalized)) {
      setApplyMobileError("Enter a valid 10-digit mobile number");
      return;
    }
    setApplyMobileError(null);
    void submitJobApplication(normalized, applyMessage);
  }, [applyMessage, applyMobile, submitJobApplication]);

  const handleCallEmployer = useCallback(() => {
    const phone = post?.job_contact_phone?.replace(/\D/g, "") ?? "";
    if (!phone) {
      appAlert("Unavailable", "Employer phone number is not available.");
      return;
    }
    void Linking.openURL(`tel:${phone}`);
  }, [post?.job_contact_phone]);

  const handleDeleteJob = useCallback(() => {
    if (postId == null || !post || post.post_type !== "JOB" || updatingJob) return;
    appAlert("Delete this job?", "This permanently removes the listing.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setUpdatingJob(true);
          try {
            await deletePost(postId);
            appAlert("Deleted", "Job listing removed.");
            navigation.goBack();
          } catch (e) {
            appAlert(
              "Error",
              (e as any)?.response?.data?.message ?? "Could not delete job."
            );
          } finally {
            setUpdatingJob(false);
          }
        }
      }
    ]);
  }, [navigation, post, postId, updatingJob]);

  const handleOfferHelp = useCallback(() => {
    if (postId == null || !post || post.post_type !== "HELP_REQUEST" || helpBusy) return;
    if (post.help_status === "COMPLETED" || post.help_status === "CANCELLED") {
      appAlert("Closed", "This request is no longer open for help.");
      return;
    }
    const contactAfter = (requesterUserId: number, phone: string | null) => {
      appAlert("Thank you", "How would you like to reach out?", [
        {
          text: "Chat",
          onPress: () =>
            openChatSharingPost({
              userId: requesterUserId,
              name: post.author.name,
              profileImage: post.author.profile_image
            })
        },
        ...(phone
          ? [
              {
                text: "Call",
                onPress: () => {
                  void Linking.openURL(`tel:${phone}`);
                }
              }
            ]
          : []),
        { text: "Done", style: "cancel" as const }
      ]);
    };
    if (post.help_offered_by_me) {
      contactAfter(post.user_id, post.help_contact_phone ?? null);
      return;
    }
    appAlert("Ready to help?", "Let the requester know you are ready to help.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "I'm Ready to Help",
        onPress: async () => {
          setHelpBusy(true);
          try {
            const res = await offerHelp(postId);
            setPost((p) =>
              p
                ? {
                    ...p,
                    help_offered_by_me: true,
                    help_helper_count: (p.help_helper_count ?? 0) + (res.created ? 1 : 0),
                    help_status: p.help_status === "OPEN" ? "IN_PROGRESS" : p.help_status
                  }
                : null
            );
            await loadHelpHelpersPage("replace", postId);
            contactAfter(res.requesterUserId, res.contactPhone);
          } catch (e) {
            appAlert(
              "Error",
              (e as any)?.response?.data?.message ??
                (e instanceof Error ? e.message : "Could not offer help.")
            );
          } finally {
            setHelpBusy(false);
          }
        }
      }
    ]);
  }, [helpBusy, loadHelpHelpersPage, openChatSharingPost, post, postId]);

  const hasHelpers =
    helpHelpersTotal > 0 || helpHelpers.length > 0 || (post?.help_helper_count ?? 0) > 0;

  const loadMoreHelpHelpers = useCallback(async () => {
    if (postId == null || helpHelpersLoadingMore || helpHelpersNextOffsetRef.current == null) return;
    setHelpHelpersLoadingMore(true);
    try {
      await loadHelpHelpersPage("append", postId);
    } catch {
      // Keep already-loaded helpers; user can retry via Load more.
    } finally {
      setHelpHelpersLoadingMore(false);
    }
  }, [helpHelpersLoadingMore, loadHelpHelpersPage, postId]);

  const handleCompleteHelp = useCallback(() => {
    if (postId == null || !post || post.post_type !== "HELP_REQUEST" || helpBusy) return;
    if (post.help_status === "COMPLETED") {
      appAlert("Already resolved", "This request is already marked as resolved.");
      return;
    }
    if (!hasHelpers) {
      appAlert(
        "Mark as resolved?",
        "No one offered help yet. Close this request without Heroes credit?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Resolve",
            onPress: async () => {
              setHelpBusy(true);
              try {
                await completeHelpRequest(postId, { resolved_by_user_ids: [] });
                setPost((p) =>
                  p
                    ? {
                        ...p,
                        help_status: "COMPLETED",
                        help_resolved_at: new Date().toISOString()
                      }
                    : null
                );
                appAlert("Resolved", "Your request was marked as resolved.");
              } catch (e) {
                appAlert(
                  "Error",
                  (e as any)?.response?.data?.message ??
                    (e instanceof Error ? e.message : "Could not complete request.")
                );
              } finally {
                setHelpBusy(false);
              }
            }
          }
        ]
      );
      return;
    }
    setResolveSelectedIds([]);
    setResolveAppreciation("");
    setResolveModalOpen(true);
  }, [hasHelpers, helpBusy, post, postId]);

  const toggleResolveHelper = useCallback((userId: number) => {
    setResolveSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }, []);

  const submitResolveHelp = useCallback(async () => {
    if (postId == null || helpBusy) return;
    if (hasHelpers && helpHelpers.length > 0 && resolveSelectedIds.length === 0) {
      appAlert(
        "Select who helped",
        "Tap the people who actually helped (Resolved by), or resolve with none if you solved it yourself.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Resolve with none",
            style: "destructive",
            onPress: async () => {
              setHelpBusy(true);
              try {
                await completeHelpRequest(postId, { resolved_by_user_ids: [] });
                setResolveModalOpen(false);
                setPost((p) =>
                  p
                    ? {
                        ...p,
                        help_status: "COMPLETED",
                        help_resolved_at: new Date().toISOString()
                      }
                    : null
                );
                appAlert("Resolved", "Closed with no Heroes credit.");
              } catch (e) {
                appAlert(
                  "Error",
                  (e as any)?.response?.data?.message ?? "Could not complete request."
                );
              } finally {
                setHelpBusy(false);
              }
            }
          }
        ]
      );
      return;
    }
    setHelpBusy(true);
    try {
      const note = resolveAppreciation.trim();
      const res = await completeHelpRequest(postId, {
        resolved_by_user_ids: resolveSelectedIds,
        appreciation: note.length >= 3 ? note : null
      });
      setResolveModalOpen(false);
      setPost((p) =>
        p
          ? {
              ...p,
              help_status: "COMPLETED",
              help_resolved_at: new Date().toISOString()
            }
          : null
      );
      appAlert(
        "Resolved",
        res.creditedCount > 0
          ? `${res.creditedCount} helper${res.creditedCount === 1 ? "" : "s"} credited as Heroes.`
          : "Your request was marked as resolved."
      );
    } catch (e) {
      appAlert(
        "Error",
        (e as any)?.response?.data?.message ??
          (e instanceof Error ? e.message : "Could not complete request.")
      );
    } finally {
      setHelpBusy(false);
    }
  }, [hasHelpers, helpBusy, helpHelpers.length, postId, resolveAppreciation, resolveSelectedIds]);

  const handleExtendHelp = useCallback(() => {
    if (postId == null || !post || post.post_type !== "HELP_REQUEST" || helpBusy) return;
    appAlert("Extend request?", "Add more time so this request stays active and highlighted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Extend",
        onPress: () => {
          void (async () => {
            setHelpBusy(true);
            try {
              const res = await extendHelpRequest(postId);
              setPost((p) =>
                p
                  ? {
                      ...p,
                      help_expires_at: res.helpExpiresAt,
                      help_extended_count: res.helpExtendedCount,
                      help_status: res.status
                    }
                  : null
              );
              appAlert(
                "Extended",
                `Request extended (${res.helpExtendedCount}/${res.maxExtends} extensions used).`
              );
            } catch (e) {
              appAlert(
                "Error",
                (e as any)?.response?.data?.message ??
                  (e instanceof Error ? e.message : "Could not extend request.")
              );
            } finally {
              setHelpBusy(false);
            }
          })();
        }
      }
    ]);
  }, [helpBusy, post, postId]);

  const handleCancelHelp = useCallback(() => {
    if (postId == null || !post || post.post_type !== "HELP_REQUEST" || helpBusy) return;
    appAlert(
      "Cancel this request?",
      "It will leave active Helping Hands lists. You can still delete it later.",
      [
        { text: "Keep open", style: "cancel" },
        {
          text: "Cancel request",
          style: "destructive",
          onPress: async () => {
            setHelpBusy(true);
            try {
              const updated = await updatePost(postId, { help_status: "CANCELLED" });
              setPost(updated);
              appAlert("Cancelled", "Your help request was cancelled.");
            } catch (e) {
              appAlert(
                "Error",
                (e as any)?.response?.data?.message ?? "Could not cancel request."
              );
            } finally {
              setHelpBusy(false);
            }
          }
        }
      ]
    );
  }, [helpBusy, post, postId]);

  const handleDeleteHelp = useCallback(() => {
    if (postId == null || !post || post.post_type !== "HELP_REQUEST" || helpBusy) return;
    appAlert(
      "Delete this request?",
      "This permanently removes the request, offers, and photos. This cannot be undone.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setHelpBusy(true);
            try {
              await deletePost(postId);
              appAlert("Deleted", "Help request removed.");
              navigation.goBack();
            } catch (e) {
              appAlert(
                "Error",
                (e as any)?.response?.data?.message ?? "Could not delete request."
              );
            } finally {
              setHelpBusy(false);
            }
          }
        }
      ]
    );
  }, [helpBusy, navigation, post, postId]);

  const s = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: colors.background },
        content: {
          width: "100%",
          maxWidth: 680,
          alignSelf: "center",
          paddingBottom: spacing.xxl
        },
        center: {
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: spacing.lg,
          gap: spacing.sm
        },
        errorText: { ...typography.body, color: colors.error, textAlign: "center" },
        retryBtn: {
          paddingVertical: spacing.sm,
          paddingHorizontal: spacing.lg,
          backgroundColor: colors.primary,
          borderRadius: radius.md
        },
        retryText: { ...typography.button, color: colors.white },
        header: {
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          marginBottom: spacing.sm
        },
        repostBanner: {
          marginHorizontal: spacing.md,
          marginTop: spacing.sm,
          padding: spacing.sm,
          borderRadius: radius.md,
          gap: 2
        },
        headerText: { flex: 1, minWidth: 0 },
        authorName: { ...typography.label, fontWeight: "700", color: colors.text },
        metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5, marginTop: 2 },
        meta: { ...typography.caption, color: colors.textSecondary },
        typePill: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: radius.sm,
          backgroundColor: colors.surfaceElevated
        },
        typePillText: { ...typography.caption, fontWeight: "600", color: colors.primary },
        moreBtn: {
          width: 44, height: 44, borderRadius: radius.md,
          alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceElevated
        },
        body: { paddingHorizontal: spacing.md },
        listingFacts: {
          gap: 6, marginBottom: spacing.sm, padding: spacing.sm,
          borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border, backgroundColor: colors.surface
        },
        listingOwnerActions: {
          flexDirection: "row", flexWrap: "wrap", gap: spacing.xs,
          marginHorizontal: spacing.md, marginBottom: spacing.sm
        },
        listingOwnerButton: { minHeight: 44, paddingVertical: spacing.xs, paddingHorizontal: spacing.md },
        listingOwnerNotice: { width: "100%", fontSize: 12, color: colors.textMuted },
        listingContact: {
          alignSelf: "flex-start", minHeight: 44, paddingVertical: spacing.xs, backgroundColor: "#163E31"
        },
        title: { ...typography.h3, color: colors.text, marginBottom: spacing.xs },
        description: { ...typography.bodySmall, color: colors.text, marginBottom: spacing.sm },
        mediaWrap: {
          marginHorizontal: spacing.md,
          marginBottom: spacing.sm,
          borderRadius: radius.lg,
          overflow: "hidden",
          backgroundColor: colors.surfaceElevated
        },
        actions: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          paddingHorizontal: spacing.xs,
          marginHorizontal: spacing.md,
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          backgroundColor: colors.surface,
          borderColor: colors.border
        },
        actionGroup: { flexDirection: "row", alignItems: "center" },
        actionEnd: { marginLeft: "auto" },
        actionBtn: {
          minHeight: 44,
          minWidth: 44,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          paddingHorizontal: spacing.xs,
          borderRadius: radius.md
        },
        actionBtnPressed: { backgroundColor: colors.surfaceElevated },
        actionCount: { ...typography.caption, fontWeight: "600", color: colors.textSecondary },
        actionCountActive: { color: HEART_COLOR },
        commentsTeaser: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 44,
          marginHorizontal: spacing.md,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.xs
        },
        commentsTeaserPressed: { opacity: 0.7 },
        commentsTeaserText: { ...typography.bodySmall, fontWeight: "600", color: colors.text }
      }),
    [colors]
  );

  if (postId == null) {
    return (
      <View style={s.center}>
        <Text style={s.errorText}>Invalid post</Text>
      </View>
    );
  }

  if (loading && !post) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (error && !post) {
    return (
      <View style={s.center}>
        <Ionicons name="cloud-offline-outline" size={40} color={colors.textSecondary} />
        <Text style={s.errorText}>{error}</Text>
        <Pressable style={s.retryBtn} onPress={loadPost}>
          <Text style={s.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!post) return null;

  const saved = post.saved_by_me ?? false;
  const isOwnJob =
    post.post_type === "JOB" && user?.id != null && post.user_id === user.id;
  const jobListingStatus = deriveJobListingStatus(
    post.job_status,
    post.job_application_deadline
  );
  const jobListingLabel =
    jobListingStatus === "OPEN" ? "Open" : jobListingStatus === "EXPIRED" ? "Expired" : "Closed";
  const jobAccepting =
    post.job_accepting_applications !== false && jobListingStatus === "OPEN";
  const isOwnListing =
    post.post_type === "MARKETPLACE" && user?.id != null && post.user_id === user.id;
  const listingLive = post.marketplace_status === "LIVE";
  const isOwnHelp =
    post.post_type === "HELP_REQUEST" && user?.id != null && post.user_id === user.id;
  const helpOpen =
    post.help_status !== "COMPLETED" &&
    post.help_status !== "CANCELLED" &&
    post.help_status !== "EXPIRED";
  const helpLifecycle = helpLifecycleBadge(post.help_status, post.help_expires_at);
  const helpExpiresLabel = formatHelpExpiresIn(post.help_expires_at);

  return (
    <>
      <ScrollView
        style={s.container}
        contentContainerStyle={s.content}
        scrollEventThrottle={16}
        onScroll={post.media_attachments && post.media_attachments.length > 1 ? onDetailScroll : undefined}
        onLayout={(event) => {
          viewport.current.height = event.nativeEvent.layout.height;
          checkCarouselVisibility();
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} />
        }
      >
        {post.is_repost ? (
          <View style={[s.repostBanner, { backgroundColor: colors.surfaceElevated }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="repeat" size={14} color={colors.textSecondary} />
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textSecondary }}>
                {post.reposted_by?.name ? `${post.reposted_by.name} reposted` : "Reposted"}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={s.header}>
          <AvatarImage
            uri={post.author.profile_image}
            name={post.author.name}
            size={36}
            containerStyle={{ marginRight: spacing.sm }}
          />
          <View style={s.headerText}>
            <Text style={s.authorName} numberOfLines={1}>
              {post.author.name}
            </Text>
            <View style={s.metaRow}>
              <Text style={s.meta}>{timeAgo(post.created_at)}</Text>
              <PostTypeIconBadge postType={post.post_type} />
              {post.post_type === "JOB" ? (
                <>
                  <Text style={s.meta}>·</Text>
                  <View
                    style={[
                      s.typePill,
                      jobListingStatus !== "OPEN" && { backgroundColor: colors.border }
                    ]}
                  >
                    <Text
                      style={[
                        s.typePillText,
                        jobListingStatus !== "OPEN" && { color: colors.textSecondary }
                      ]}
                    >
                      {jobListingLabel}
                    </Text>
                  </View>
                </>
              ) : null}
            </View>
          </View>
          <Pressable onPress={handleReport} style={s.moreBtn} hitSlop={8}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        <View style={s.body}>
          {!post.caption_only ? <Text style={s.title}>{post.title}</Text> : null}
          {post.post_type === "JOB" ? (
            <View style={s.listingFacts}>
              {post.job_company ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      backgroundColor: colors.surfaceElevated ?? colors.border,
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                      {(post.job_company || "?")
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() ?? "")
                        .join("") || "JB"}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>
                      {post.job_company}
                    </Text>
                    {post.job_category ? (
                      <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                        {post.job_category}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : null}

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {post.job_location ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>{post.job_location}</Text>
                  </View>
                ) : null}
                {formatJobSalary(post.job_salary_min, post.job_salary_max) ? (
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>
                    {formatJobSalary(post.job_salary_min, post.job_salary_max)}
                  </Text>
                ) : null}
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {formatEmploymentType(post.job_employment_type) ? (
                  <View style={s.typePill}>
                    <Text style={s.typePillText}>
                      {formatEmploymentType(post.job_employment_type)}
                    </Text>
                  </View>
                ) : null}
                {formatWorkMode(post.job_work_mode) ? (
                  <View style={s.typePill}>
                    <Text style={s.typePillText}>{formatWorkMode(post.job_work_mode)}</Text>
                  </View>
                ) : null}
                {formatJobExperience(post.job_experience) ? (
                  <View style={s.typePill}>
                    <Text style={s.typePillText}>{formatJobExperience(post.job_experience)}</Text>
                  </View>
                ) : null}
              </View>

              {(post.job_skills?.length ?? 0) > 0 ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textSecondary }}>
                    Skills
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {post.job_skills!.map((sk) => (
                      <View key={sk} style={s.typePill}>
                        <Text style={s.typePillText}>{sk}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  Posted {timeAgo(post.created_at)}
                </Text>
                {formatJobDeadline(post.job_application_deadline) ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color:
                        jobListingStatus === "EXPIRED" ? colors.error : colors.textMuted
                    }}
                  >
                    {formatJobDeadline(post.job_application_deadline)}
                  </Text>
                ) : null}
                {post.job_vacancies != null && post.job_vacancies > 0 ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {post.job_vacancies} {post.job_vacancies === 1 ? "vacancy" : "vacancies"}
                  </Text>
                ) : null}
                {post.job_application_status && post.job_interested_by_me ? (
                  <Text style={{ fontSize: 12, fontWeight: "600", color: colors.primary }}>
                    Your status: {formatApplicationStatus(post.job_application_status)}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
          {post.post_type === "MARKETPLACE" ? (
            <View style={s.listingFacts}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <View
                  style={[
                    s.typePill,
                    post.marketplace_status === "REJECTED" && { backgroundColor: "#FEE2E2" },
                    post.marketplace_status === "PENDING_REVIEW" && { backgroundColor: "#FEF3C7" },
                    post.marketplace_status === "SOLD" && { backgroundColor: colors.border }
                  ]}
                >
                  <Text style={s.typePillText}>
                    {formatMarketplaceStatus(post.marketplace_status)}
                  </Text>
                </View>
                {formatMarketplacePrice(
                  post.marketplace_intent,
                  post.marketplace_price,
                  post.marketplace_negotiable
                ) ? (
                  <Text style={{ fontSize: 14, fontWeight: "700", color: colors.primary }}>
                    {formatMarketplacePrice(
                      post.marketplace_intent,
                      post.marketplace_price,
                      post.marketplace_negotiable
                    )}
                  </Text>
                ) : null}
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {formatMarketplaceCategory(post.marketplace_category) ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {formatMarketplaceCategory(post.marketplace_category)}
                  </Text>
                ) : null}
                {formatMarketplaceCondition(post.marketplace_condition) ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {formatMarketplaceCondition(post.marketplace_condition)}
                  </Text>
                ) : null}
                {post.marketplace_district ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {post.marketplace_district}
                    </Text>
                  </View>
                ) : null}
              </View>
              {isOwnListing && post.marketplace_admin_note ? (
                <Text style={{ fontSize: 12, color: colors.error, marginTop: 4 }}>
                  Admin note: {post.marketplace_admin_note}
                </Text>
              ) : null}
            </View>
          ) : null}
          {post.post_type === "HELP_REQUEST" ? (
            <View style={{ gap: 8, marginBottom: spacing.md }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <View style={[s.typePill, { backgroundColor: helpLifecycle.bg }]}>
                  <Text style={[s.typePillText, { color: helpLifecycle.text }]}>
                    {helpLifecycle.label}
                  </Text>
                </View>
                <View style={s.typePill}>
                  <Text style={s.typePillText}>{formatHelpUrgency(post.help_urgency)}</Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  {formatHelpCategory(post.help_category)}
                </Text>
              </View>
              {helpExpiresLabel && helpOpen ? (
                <Text style={{ fontSize: 12, color: colors.textMuted }}>{helpExpiresLabel}</Text>
              ) : null}
              {post.help_location ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>{post.help_location}</Text>
                </View>
              ) : null}
              {post.help_contact_phone ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="call-outline" size={14} color={colors.textMuted} />
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {post.help_contact_phone}
                  </Text>
                </View>
              ) : null}
              {(post.help_helper_count ?? helpHelpers.length) > 0 ? (
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  {post.help_helper_count ?? helpHelpers.length} people helping
                </Text>
              ) : null}
            </View>
          ) : null}
          {post.description ? (
            <View style={{ gap: 6 }}>
              {post.post_type === "JOB" ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textSecondary }}>
                  Job Description
                </Text>
              ) : null}
              <Text style={s.description}>{post.description}</Text>
            </View>
          ) : null}
          {post.post_type === "HELP_REQUEST" &&
          (post.help_gallery?.length ?? 0) > 1 ? (
            <View style={{ marginTop: spacing.md }}>
              <MarketplaceGallery urls={post.help_gallery ?? []} />
            </View>
          ) : null}
        </View>

        {isOwnJob ? (
          <View
            style={{
              marginHorizontal: spacing.md,
              marginBottom: spacing.lg,
              padding: spacing.md,
              borderRadius: radius.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              gap: spacing.sm
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginBottom: 2 }}>
              Manage listing
            </Text>
            <PrimaryButton
              title="View Applicants"
              onPress={() =>
                navigation.navigate("JobApplicants", {
                  postId: post.id,
                  jobTitle: post.title
                })
              }
              style={s.listingOwnerButton}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <PrimaryButton
                title="Edit"
                onPress={() =>
                  navigation.navigate("CreatePost", {
                    initialPostType: "JOB",
                    editPostId: postId
                  })
                }
                variant="secondary"
                style={s.listingOwnerButton}
              />
              <PrimaryButton
                title={jobListingStatus === "OPEN" ? "Close" : "Reopen"}
                onPress={handleToggleJobStatus}
                loading={updatingJob}
                variant="secondary"
                style={s.listingOwnerButton}
              />
            </View>
            <Pressable
              onPress={handleDeleteJob}
              disabled={updatingJob}
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                opacity: pressed || updatingJob ? 0.6 : 1
              })}
              accessibilityRole="button"
              accessibilityLabel="Delete job"
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.error }}>Delete job</Text>
            </Pressable>
          </View>
        ) : null}

        {isOwnListing &&
        (listingLive ||
          post.marketplace_status === "CHANGES_REQUESTED" ||
          post.marketplace_status === "PENDING_REVIEW" ||
          post.marketplace_status === "EXPIRED" ||
          post.marketplace_status === "SOLD") ? (
          <View style={s.listingOwnerActions}>
            {listingLive ||
            post.marketplace_status === "CHANGES_REQUESTED" ||
            post.marketplace_status === "PENDING_REVIEW" ? (
              <PrimaryButton
                style={s.listingOwnerButton}
                textStyle={typography.buttonSmall}
                title={
                  post.marketplace_status === "CHANGES_REQUESTED"
                    ? "Edit & resubmit"
                    : "Edit listing"
                }
                onPress={() =>
                  navigation.navigate("CreatePost", {
                    initialPostType: "MARKETPLACE",
                    editPostId: post.id
                  })
                }
                variant="secondary"
              />
            ) : null}
            {listingLive ? (
              <PrimaryButton
                style={s.listingOwnerButton}
                textStyle={typography.buttonSmall}
                title="Mark as sold"
                onPress={handleMarkSold}
                loading={updatingJob}
                variant="secondary"
              />
            ) : null}
            {post.marketplace_status === "EXPIRED" ? (
              <PrimaryButton
                style={s.listingOwnerButton}
                textStyle={typography.buttonSmall}
                title="Renew listing"
                onPress={() => {
                  appAlert(
                    "Renew listing?",
                    "Your listing will go back to admin review. After approval it stays live for 30 more days.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Renew",
                        onPress: async () => {
                          setUpdatingJob(true);
                          try {
                            const updated = await updatePost(postId!, {
                              marketplace_status: "PENDING_REVIEW"
                            });
                            setPost(updated);
                            appAlert("Submitted", "Renewal sent for admin review.");
                          } catch (e) {
                            appAlert(
                              "Error",
                              (e as any)?.response?.data?.message ?? "Could not renew."
                            );
                          } finally {
                            setUpdatingJob(false);
                          }
                        }
                      }
                    ]
                  );
                }}
                loading={updatingJob}
              />
            ) : null}
            {post.marketplace_status === "EXPIRED" || post.marketplace_status === "SOLD" ? (
              <PrimaryButton
                style={s.listingOwnerButton}
                textStyle={typography.buttonSmall}
                title="Archive"
                onPress={() => {
                  appAlert("Archive listing?", "It will move to Archived in My listings.", [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Archive",
                      style: "destructive",
                      onPress: async () => {
                        setUpdatingJob(true);
                        try {
                          const updated = await updatePost(postId!, {
                            marketplace_status: "ARCHIVED"
                          });
                          setPost(updated);
                          appAlert("Archived", "Listing archived.");
                        } catch (e) {
                          appAlert(
                            "Error",
                            (e as any)?.response?.data?.message ?? "Could not archive."
                          );
                        } finally {
                          setUpdatingJob(false);
                        }
                      }
                    }
                  ]);
                }}
                loading={updatingJob}
                variant="secondary"
              />
            ) : null}
            {post.marketplace_expires_at && listingLive ? (
              <Text
                style={s.listingOwnerNotice}
              >
                {formatMarketplaceExpiry(post.marketplace_expires_at) ??
                  `Expires ${new Date(post.marketplace_expires_at).toLocaleDateString()}`}
              </Text>
            ) : null}
            {post.marketplace_featured ? (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: "#B45309",
                  textAlign: "center"
                }}
              >
                Featured listing
              </Text>
            ) : null}
          </View>
        ) : null}

        {post.post_type === "MARKETPLACE" && !isOwnListing && listingLive ? (
          <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.md }}>
            <PrimaryButton title="Contact seller" onPress={handleContactSeller} style={s.listingContact} />
            <Text
              style={{
                marginTop: 8,
                fontSize: 12,
                color: colors.textMuted,
                textAlign: "left"
              }}
            >
              Negotiate offline. No in-app payments or delivery.
            </Text>
          </View>
        ) : null}

        {post.post_type === "JOB" && !isOwnJob ? (
          <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.md, gap: 8 }}>
            {post.job_contact_phone ? (
              <Pressable
                onPress={handleCallEmployer}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  paddingVertical: 8,
                  borderRadius: radius.md,
                  backgroundColor: colors.surfaceElevated ?? colors.border,
                  opacity: pressed ? 0.88 : 1
                })}
                accessibilityRole="button"
                accessibilityLabel={`Call employer ${post.job_contact_phone}`}
              >
                <Ionicons name="call" size={18} color={colors.primary} />
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.primary }}>
                  Call
                </Text>
                <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>
                  {post.job_contact_phone}
                </Text>
              </Pressable>
            ) : null}
            {post.job_interested_by_me || jobAccepting ? (
              <>
                {post.job_interested_by_me ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      paddingVertical: 8
                    }}
                  >
                    <Ionicons name="checkmark-circle" size={20} color="#15803D" />
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#15803D" }}>
                      Applied
                      {post.job_application_status
                        ? ` · ${formatApplicationStatus(post.job_application_status)}`
                        : ""}
                    </Text>
                  </View>
                ) : null}
                {!post.job_interested_by_me && !jobAccepting ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color: colors.textMuted,
                      textAlign: "center",
                      marginBottom: 4
                    }}
                  >
                    Applications are closed for this listing.
                  </Text>
                ) : null}
                <PrimaryButton
              style={s.listingOwnerButton}
                  title={
                    post.job_interested_by_me
                      ? post.job_can_message_poster
                        ? "Message poster"
                        : "Already applied"
                      : "Apply"
                  }
                  onPress={handleExpressInterest}
                  loading={interestBusy}
                  variant={post.job_interested_by_me ? "secondary" : "primary"}
                  disabled={!post.job_interested_by_me && !jobAccepting}
                />
                {(post.job_interest_count ?? 0) > 0 ? (
                  <Text
                    style={{
                      marginTop: 4,
                      fontSize: 12,
                      color: colors.textMuted,
                      textAlign: "center"
                    }}
                  >
                    {post.job_interest_count} member
                    {post.job_interest_count === 1 ? "" : "s"} interested
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}

        {post.post_type === "HELP_REQUEST" && !isOwnHelp && helpOpen ? (
          <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.md }}>
            <PrimaryButton
              style={s.listingOwnerButton}
              title={post.help_offered_by_me ? "Contact requester" : "I'm Ready to Help"}
              onPress={handleOfferHelp}
              loading={helpBusy}
              variant={post.help_offered_by_me ? "secondary" : "primary"}
            />
          </View>
        ) : null}

        {isOwnHelp ? (
          <View
            style={{
              marginHorizontal: spacing.md,
              marginBottom: spacing.lg,
              padding: spacing.md,
              borderRadius: radius.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              gap: spacing.sm
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: colors.textSecondary,
                marginBottom: 2
              }}
            >
              Manage request
            </Text>
            {helpOpen ? (
              <>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <PrimaryButton
                    title="Edit"
                    onPress={() =>
                      navigation.navigate("CreateHelpRequest", { editPostId: post.id })
                    }
                    variant="secondary"
                    style={{ flex: 1, minHeight: 44, paddingVertical: spacing.sm }}
                  />
                  <PrimaryButton
                    title="Extend"
                    onPress={handleExtendHelp}
                    loading={helpBusy}
                    variant="secondary"
                    style={{ flex: 1, minHeight: 44, paddingVertical: spacing.sm }}
                  />
                </View>
                <PrimaryButton
                  title="Mark as resolved"
                  onPress={handleCompleteHelp}
                  loading={helpBusy}
                  variant="secondary"
                  style={{ minHeight: 48, paddingVertical: spacing.md }}
                />
                <PrimaryButton
                  title="Cancel request"
                  onPress={handleCancelHelp}
                  loading={helpBusy}
                  variant="secondary"
                  style={{ minHeight: 44, paddingVertical: spacing.sm }}
                />
              </>
            ) : (
              <Text style={{ fontSize: 12, color: colors.textMuted, lineHeight: 17 }}>
                This request is {String(post.help_status || "closed").toLowerCase()}. You can
                delete it permanently below.
              </Text>
            )}
            <Pressable
              onPress={handleDeleteHelp}
              disabled={helpBusy}
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                opacity: pressed || helpBusy ? 0.6 : 1
              })}
              accessibilityRole="button"
              accessibilityLabel="Delete help request"
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.error }}>
                Delete request
              </Text>
            </Pressable>
          </View>
        ) : null}

        {post.post_type === "HELP_REQUEST" && helpHelpers.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.md }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text, marginBottom: 8 }}>
              Current volunteers ({helpHelpersTotal || helpHelpers.length})
            </Text>
            {helpHelpers.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  openChatSharingPost({
                    userId: item.from_user_id,
                    name: item.author.name,
                    profileImage: item.author.profile_image
                  })
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingVertical: 8,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: colors.border
                }}
              >
                <AvatarImage
                  uri={item.author.profile_image}
                  name={item.author.name}
                  size={36}
                />
                <Text style={{ flex: 1, fontWeight: "600", color: colors.text }}>
                  {item.author.name}
                </Text>
                <Ionicons name="chatbubble-outline" size={18} color={colors.textMuted} />
              </Pressable>
            ))}
            {helpHelpersNextOffset != null ? (
              <Pressable
                onPress={() => void loadMoreHelpHelpers()}
                disabled={helpHelpersLoadingMore}
                style={({ pressed }) => ({
                  alignItems: "center",
                  paddingVertical: 12,
                  opacity: pressed || helpHelpersLoadingMore ? 0.7 : 1
                })}
              >
                {helpHelpersLoadingMore ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>
                    Load more volunteers
                  </Text>
                )}
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {isOwnJob && interestItems.length > 0 ? (
          <View
            style={{
              marginHorizontal: spacing.md,
              marginBottom: spacing.lg,
              padding: spacing.md,
              borderRadius: radius.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: colors.surface
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: spacing.sm
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
                Interested members ({interestTotal || interestItems.length})
              </Text>
              <Pressable
                onPress={() =>
                  navigation.navigate("JobApplicants", {
                    postId: post.id,
                    jobTitle: post.title
                  })
                }
                hitSlop={8}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>See all</Text>
              </Pressable>
            </View>
            {interestItems.map((item, index) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  navigation.navigate("MemberProfile", { userId: item.author.id })
                }
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  paddingVertical: 10,
                  borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: colors.border
                }}
              >
                <AvatarImage
                  uri={item.author.profile_image}
                  name={item.author.name}
                  size={40}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontWeight: "700", color: colors.text }} numberOfLines={1}>
                    {item.author.name}
                  </Text>
                  {item.message ? (
                    <Text
                      style={{ marginTop: 2, fontSize: 12, lineHeight: 17, color: colors.textSecondary }}
                      numberOfLines={2}
                    >
                      {item.message}
                    </Text>
                  ) : (
                    <Text style={{ marginTop: 2, fontSize: 12, color: colors.textMuted }}>Applied</Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} style={{ marginTop: 4 }} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {post.media_attachments && post.media_attachments.length > 1 ? (
          <View style={s.mediaWrap} onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            mediaBounds.current = { top: y, height };
            checkCarouselVisibility();
          }}>
            <PostAttachmentCarousel items={post.media_attachments} active={carouselVisible} />
          </View>
        ) : post.post_type === "MARKETPLACE" &&
        ((post.marketplace_gallery && post.marketplace_gallery.length > 0) || post.media_url) ? (
          <View style={s.mediaWrap}>
            <MarketplaceGallery
              urls={
                post.marketplace_gallery && post.marketplace_gallery.length > 0
                  ? post.marketplace_gallery
                  : post.media_url
                    ? [post.media_url]
                    : []
              }
            />
          </View>
        ) : post.media_url ? (
          <View style={s.mediaWrap}>
            <PostMedia
              mediaUrl={post.media_url}
              mediaType={post.media_type}
              thumbnailUrl={post.thumbnail_url}
              videoDuration={post.video_duration}
              isActive
              feedMode
            />
          </View>
        ) : null}

        <View style={s.actions}>
          <View style={s.actionGroup}>
            <Pressable
              style={({ pressed }) => [s.actionBtn, pressed && s.actionBtnPressed]}
              onPress={handleLike}
              disabled={liking}
              accessibilityRole="button"
              accessibilityLabel={post.liked_by_me ? "Unlike" : "Like"}
            >
              <Ionicons
                name={post.liked_by_me ? "heart" : "heart-outline"}
                size={20}
                color={post.liked_by_me ? HEART_COLOR : colors.textSecondary}
              />
            </Pressable>
            <Pressable
              style={({ pressed }) => [s.actionBtn, pressed && s.actionBtnPressed]}
              onPress={() => {
                if (post.like_count > 0) setLikesOpen(true);
                else void handleLike();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${post.like_count} likes`}
            >
              <Text style={[s.actionCount, post.liked_by_me && s.actionCountActive]}>
                {post.like_count}
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [s.actionBtn, pressed && s.actionBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel={`${post.comment_count} comments`}
            onPress={() => setCommentsOpen(true)}
          >
            <Ionicons name="chatbubble-outline" size={20} color={colors.textSecondary} />
            <Text style={s.actionCount}>{post.comment_count}</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [s.actionBtn, s.actionEnd, pressed && s.actionBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel={saved ? "Remove bookmark" : "Bookmark"}
            onPress={handleSave}
            disabled={saving}
          >
            <Ionicons
              name={saved ? "bookmark" : "bookmark-outline"}
              size={20}
              color={saved ? colors.primary : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [s.actionBtn, pressed && s.actionBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Share post"
            onPress={openShareSheet}
          >
            <Ionicons name="share-outline" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [s.commentsTeaser, pressed && s.commentsTeaserPressed]}
          onPress={() => setCommentsOpen(true)}
          accessibilityRole="button"
        >
          <Text style={s.commentsTeaserText}>
            {post.comment_count > 0
              ? `View all ${post.comment_count} comment${post.comment_count === 1 ? "" : "s"}`
              : "Be the first to comment"}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      </ScrollView>

      <CommentSheet
        visible={commentsOpen}
        postId={postId}
        postTitle={post.title}
        onClose={() => setCommentsOpen(false)}
        onCommentCountChange={handleCommentCountChange}
      />

      <LikesBottomSheet
        visible={likesOpen}
        target={{ type: "post", id: postId }}
        title="Likes"
        onClose={() => setLikesOpen(false)}
        onUserPress={(liker: PostLiker) => {
          setLikesOpen(false);
          if (liker.isCurrentUser) {
            openMainTab(navigation, { screen: "Profile" });
            return;
          }
          navigation.navigate("MemberProfile", { userId: liker.userId });
        }}
      />

      <PostActionsBottomSheet
        visible={shareOpen != null}
        post={shareOpen}
        onClose={() => setShareOpen(null)}
        onReposted={() => {
          setPost((p) => (p ? { ...p, reposted_by_me: true } : p));
        }}
        onUndoRepost={() => {
          const wasWrapper = Boolean(post?.is_repost);
          setPost((p) => (p ? { ...p, reposted_by_me: false } : p));
          if (wasWrapper) navigation.goBack();
        }}
        onNavigateFindMembers={() => navigation.navigate("SearchMembers")}
      />

      <AnimatedPopup
        popup={applyPopup}
        visible={applyModalOpen}
        onRequestClose={() => { if (!interestBusy) applyPopup.dismiss(() => setApplyModalOpen(false)); }}
        statusBarTranslucent
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => { if (!interestBusy) applyPopup.dismiss(() => setApplyModalOpen(false)); }}
            accessibilityLabel="Dismiss apply form"
          />
          <ModalKeyboardAvoiding>
            <Animated.View
              style={[{
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.lg,
                borderTopRightRadius: radius.lg,
                paddingTop: spacing.md,
                paddingHorizontal: spacing.lg,
                paddingBottom: spacing.xl,
                maxHeight: "88%"
              }, applyPopup.surfaceStyle]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  gap: spacing.sm,
                  paddingBottom: keyboardOpen
                    ? Math.max(keyboardHeight * 0.08, spacing.sm)
                    : spacing.sm
                }}
              >
                <Text style={{ fontSize: 17, fontWeight: "800", color: colors.text }}>
                  Apply for this job
                </Text>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>
                  {post.title}
                </Text>
                {post.job_company ? (
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>{post.job_company}</Text>
                ) : null}
                <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
                  Share a mobile number so the employer can reach you. Required.
                </Text>
                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.textSecondary,
                      marginBottom: 6
                    }}
                  >
                    Mobile number *
                  </Text>
                  <TextInput
                    value={applyMobile}
                    onChangeText={(t) => {
                      setApplyMobile(t);
                      if (applyMobileError) setApplyMobileError(null);
                    }}
                    placeholder="10-digit mobile"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    maxLength={14}
                    editable={!interestBusy}
                    style={{
                      borderWidth: 1,
                      borderColor: applyMobileError ? colors.error : colors.border,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.md,
                      ...textField,
                      minHeight: 44,
                      paddingVertical: 6,
                      color: colors.text,
                      backgroundColor: colors.surfaceElevated
                    }}
                  />
                  {applyMobileError ? (
                    <Text style={{ marginTop: 6, fontSize: 12, color: colors.error }}>
                      {applyMobileError}
                    </Text>
                  ) : null}
                </View>
                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.textSecondary,
                      marginBottom: 6
                    }}
                  >
                    Note (optional)
                  </Text>
                  <TextInput
                    value={applyMessage}
                    onChangeText={setApplyMessage}
                    placeholder="Brief note to the employer"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={3}
                    editable={!interestBusy}
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.md,
                      ...textFieldMultiline,
                      color: colors.text,
                      minHeight: 68,
                      backgroundColor: colors.surfaceElevated
                    }}
                  />
                </View>
                <PrimaryButton
                  title="Submit application"
                  style={s.listingOwnerButton}
                  onPress={handleConfirmApply}
                  loading={interestBusy}
                />
                <PrimaryButton
                  title="Cancel"
                  style={s.listingOwnerButton}
                  onPress={() => applyPopup.dismiss(() => setApplyModalOpen(false))}
                  variant="secondary"
                  disabled={interestBusy}
                />
              </ScrollView>
            </Animated.View>
          </ModalKeyboardAvoiding>
        </View>
      </AnimatedPopup>

      <AnimatedPopup
        popup={resolvePopup}
        visible={resolveModalOpen}
        onRequestClose={() => { if (!helpBusy) resolvePopup.dismiss(() => setResolveModalOpen(false)); }}
        statusBarTranslucent
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => { if (!helpBusy) resolvePopup.dismiss(() => setResolveModalOpen(false)); }}
            accessibilityLabel="Dismiss resolve form"
          />
          <ModalKeyboardAvoiding>
            <Animated.View
              style={[{
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.lg,
                borderTopRightRadius: radius.lg,
                paddingTop: spacing.md,
                paddingHorizontal: spacing.lg,
                paddingBottom: spacing.xl,
                maxHeight: "88%"
              }, resolvePopup.surfaceStyle]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  gap: spacing.md,
                  paddingBottom: keyboardOpen
                    ? Math.max(keyboardHeight * 0.08, spacing.sm)
                    : spacing.sm
                }}
              >
                <Text style={{ fontSize: 17, fontWeight: "800", color: colors.text }}>
                  Resolved by
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
                  Select the people who actually helped. Only they get Heroes credit.
                </Text>
                {(() => {
                  const seen = new Set<number>();
                  const uniqueHelpers = helpHelpers.filter((h) => {
                    if (seen.has(h.from_user_id)) return false;
                    seen.add(h.from_user_id);
                    return true;
                  });
                  return (
                    <>
                      {uniqueHelpers.map((h) => {
                        const selected = resolveSelectedIds.includes(h.from_user_id);
                        return (
                          <Pressable
                            key={h.from_user_id}
                            onPress={() => toggleResolveHelper(h.from_user_id)}
                            disabled={helpBusy}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: spacing.sm,
                              paddingVertical: spacing.sm,
                              paddingHorizontal: spacing.sm,
                              borderRadius: radius.md,
                              borderWidth: 1,
                              borderColor: selected ? colors.primary : colors.border,
                              backgroundColor: colors.surfaceElevated
                            }}
                          >
                            <AvatarImage
                              uri={h.author.profile_image}
                              name={h.author.name}
                              size={40}
                            />
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>
                                {h.author.name}
                              </Text>
                              {h.message ? (
                                <Text
                                  numberOfLines={2}
                                  style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}
                                >
                                  {h.message}
                                </Text>
                              ) : null}
                            </View>
                            <Ionicons
                              name={selected ? "checkbox" : "square-outline"}
                              size={24}
                              color={selected ? colors.primary : colors.textSecondary}
                            />
                          </Pressable>
                        );
                      })}
                      {helpHelpersNextOffset != null ? (
                        <Pressable
                          onPress={() => void loadMoreHelpHelpers()}
                          disabled={helpBusy || helpHelpersLoadingMore}
                          style={({ pressed }) => ({
                            alignItems: "center",
                            paddingVertical: spacing.sm,
                            opacity: pressed || helpHelpersLoadingMore ? 0.7 : 1
                          })}
                        >
                          {helpHelpersLoadingMore ? (
                            <ActivityIndicator color={colors.primary} />
                          ) : (
                            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>
                              Load more helpers
                            </Text>
                          )}
                        </Pressable>
                      ) : null}
                    </>
                  );
                })()}
                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.textSecondary,
                      marginBottom: 6
                    }}
                  >
                    Appreciation (optional)
                  </Text>
                  <TextInput
                    value={resolveAppreciation}
                    onChangeText={setResolveAppreciation}
                    placeholder="Short thank-you note"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={3}
                    editable={!helpBusy}
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.md,
                      ...textFieldMultiline,
                      color: colors.text,
                      minHeight: 80,
                      backgroundColor: colors.surfaceElevated
                    }}
                  />
                </View>
                <PrimaryButton
                  title={
                    resolveSelectedIds.length > 0
                      ? `Resolve · credit ${resolveSelectedIds.length}`
                      : "Mark as resolved"
                  }
                  onPress={() => void submitResolveHelp()}
                  loading={helpBusy}
                />
                <PrimaryButton
                  title="Cancel"
                  onPress={() => resolvePopup.dismiss(() => setResolveModalOpen(false))}
                  variant="secondary"
                  disabled={helpBusy}
                />
              </ScrollView>
            </Animated.View>
          </ModalKeyboardAvoiding>
        </View>
      </AnimatedPopup>
    </>
  );
}
