import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, Text } from "react-native";
import { useRoute, RouteProp, useNavigation, useIsFocused } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../theme/ThemeContext";
import { spacing } from "../../theme/spacing";
import { getImageUrl } from "../../api/client";
import { hapticSendMessage } from "../../utils/chatHaptics";
import { ChatMessagesSkeleton } from "../../components/messages/ChatSkeleton";
import { ChatHeader } from "../../components/messages/ChatHeader";
import {
  deleteMessage,
  deleteConversation,
  getHistory,
  getMessageAccess,
  getThreadPreference,
  markRead,
  updateThreadPreference,
  type MessageAccess,
  type MessageItem
} from "../../api/messages.api";
import {
  blockMember,
  unblockMember,
  listBlockedMembers,
  reportMember,
  MEMBER_REPORT_REASONS
} from "../../api/users.api";
import { getSocketInstance } from "../../realtime/socket";
import { sendChatMessage } from "../../realtime/sendChatMessage";
import {
  subscribePresence,
  watchPresence,
  isUserOnlineCached,
  isPresenceHidden,
  hasPresenceSynced,
  formatLastSeen,
  getCachedLastSeenAt
} from "../../realtime/presenceRealtime";
import { ackUndeliveredMessages } from "../../realtime/deliveryRealtime";
import { useChatSocket } from "../../hooks/useChatSocket";
import { useChatTyping } from "../../hooks/useChatTyping";
import { useAppResume } from "../../hooks/useAppResume";
import { useNotifications } from "../../context/NotificationContext";
import { useChatLayout } from "../../hooks/useChatLayout";
import { ChatPanel } from "../../components/messages/ChatPanel";
import { HeaderBackButton } from "../../components/ui/HeaderBackButton";
import type { ChatMessageListHandle } from "../../components/messages/ChatMessageList";
import { appAlert } from "../../utils/appAlert";
import { mergeChatMessages } from "../../utils/mergeChatMessages";
import { openSharedStoryInViewer } from "../../utils/openSharedStory";
import { useAuth } from "../../context/AuthContext";
import type { RootStackParamList } from "../../navigation/types";
import { sharedPostFromDraft, type ChatShareDraft } from "../../navigation/chatShare";
import { openMessagesInbox } from "../../navigation/openMessages";

type ChatParams = RootStackParamList["Chat"];

const SHARED_POST_FALLBACK_BODY = "Shared a post with you";

const HISTORY_LIMIT = 30;

export function ChatScreen() {
  const navigation = useNavigation<any>();
  const { refreshUnreadMessages } = useNotifications();
  const isFocused = useIsFocused();
  const route = useRoute<RouteProp<{ Chat: ChatParams }, "Chat">>();
  const leaveChat = useCallback(() => {
    if (!navigation.isFocused()) return;
    if (navigation.canGoBack()) navigation.goBack();
    else openMessagesInbox(navigation);
  }, [navigation]);
  const { colors } = useTheme();
  const layout = useChatLayout();
  const { user: authUser } = useAuth();
  const { otherUserId, name, profileImage } = route.params;
  const otherAvatarUri = getImageUrl(profileImage);

  const listRef = useRef<ChatMessageListHandle>(null);
  const [meId, setMeId] = useState<number | null>(() => authUser?.id ?? null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [historyNextCursor, setHistoryNextCursor] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const historyNextCursorRef = useRef<number | null>(null);
  const loadingOlderRef = useRef(false);
  historyNextCursorRef.current = historyNextCursor;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [shareDraft, setShareDraft] = useState<ChatShareDraft | null>(null);
  const [otherOnline, setOtherOnline] = useState(
    () => !isPresenceHidden(otherUserId) && (!!route.params.online || isUserOnlineCached(otherUserId))
  );
  const [otherLastSeen, setOtherLastSeen] = useState<string | null>(() =>
    getCachedLastSeenAt(otherUserId)
  );
  const [otherHidden, setOtherHidden] = useState(() => isPresenceHidden(otherUserId));

  const pendingClientIdsRef = useRef<Set<string>>(new Set());
  const forgottenMessageIdsRef = useRef<Set<number>>(new Set());
  const deletingMessageIdsRef = useRef<Set<number>>(new Set());
  const handledShareNonceRef = useRef<number | null>(null);
  const [chatAccess, setChatAccess] = useState<MessageAccess | null>(null);
  const [threadMuted, setThreadMuted] = useState(() => !!route.params.muted);
  const [threadArchived, setThreadArchived] = useState(() => !!route.params.archived);
  const [threadLeft, setThreadLeft] = useState(() => !!route.params.left);
  /** True when *I* blocked the other user (Unblock is available). */
  const [blockedByMe, setBlockedByMe] = useState(false);
  const chatLocked = !!chatAccess && (!chatAccess.allowed || chatAccess.readOnly);
  const chatLockMessage = chatAccess?.message ?? null;
  const isBlocked =
    chatAccess?.reason === "blocked" || chatAccess?.code === "BLOCKED";
  const canRestoreMessaging =
    !blockedByMe &&
    !isBlocked &&
    !!chatAccess &&
    (chatAccess.readOnly || !chatAccess.allowed) &&
    (chatAccess.reason === "legacy_thread" || chatAccess.code === "READ_ONLY_LEGACY");

  const scrollToBottomIfNeeded = useCallback((animated = true) => {
    if (listRef.current?.shouldAutoScroll() !== false) {
      listRef.current?.scrollToBottom(animated);
    }
  }, []);

  const mergeIncomingMessage = useCallback(
    (incoming: MessageItem) => {
      if (incoming.id > 0 && forgottenMessageIdsRef.current.has(incoming.id)) {
        return;
      }
      const incomingClientId =
        typeof incoming.clientId === "string" && incoming.clientId
          ? incoming.clientId
          : null;
      if (incomingClientId) {
        pendingClientIdsRef.current.delete(incomingClientId);
      }
      setMessages((prev) =>
        mergeChatMessages(prev, [incoming], {
          forgottenIds: forgottenMessageIdsRef.current
        })
      );
      scrollToBottomIfNeeded(true);
    },
    [scrollToBottomIfNeeded]
  );

  const loadInitial = useCallback(async () => {
    setLoadError(null);
    const id = authUser?.id ?? meId;
    if (id == null) {
      setLoadError("Not signed in");
      return;
    }
    setMeId(id);
    const hist = await getHistory(otherUserId, HISTORY_LIMIT);
    setHistoryNextCursor(hist.nextCursorId);
    setMessages((prev) =>
      mergeChatMessages(prev, hist.messages, {
        forgottenIds: forgottenMessageIdsRef.current,
        clearConfirmedIfEmpty: true
      })
    );
    void ackUndeliveredMessages(hist.messages, id);
  }, [otherUserId, authUser?.id, meId]);

  const loadOlderMessages = useCallback(async () => {
    const cursor = historyNextCursorRef.current;
    if (cursor == null || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const hist = await getHistory(otherUserId, HISTORY_LIMIT, cursor);
      setHistoryNextCursor(hist.nextCursorId);
      if (hist.messages.length === 0) return;
      setMessages((prev) =>
        mergeChatMessages(prev, hist.messages, {
          forgottenIds: forgottenMessageIdsRef.current,
          preserveExistingOutsideWindow: true
        })
      );
    } catch {
      /* keep current */
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [otherUserId]);

  /** Soft catch-up after reconnect — merge only, never wipe live state. */
  const syncRecent = useCallback(async () => {
    try {
      const hist = await getHistory(otherUserId, HISTORY_LIMIT);
      // Soft sync refreshes the newest page only — keep older pages already loaded.
      setMessages((prev) =>
        mergeChatMessages(prev, hist.messages, {
          forgottenIds: forgottenMessageIdsRef.current,
          preserveExistingOutsideWindow: true
        })
      );
      if (meId != null) void ackUndeliveredMessages(hist.messages, meId);
    } catch {
      // offline
    }
  }, [meId, otherUserId]);

  const removeMessageLocally = useCallback((messageId: number) => {
    forgottenMessageIdsRef.current.add(messageId);
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  const handleDeleteMessage = useCallback(
    async (item: MessageItem) => {
      const messageId = Number(item.id);
      if (!messageId || messageId < 1 || deletingMessageIdsRef.current.has(messageId)) {
        return;
      }
      deletingMessageIdsRef.current.add(messageId);
      const snapshot = item;
      removeMessageLocally(messageId);
      try {
        await deleteMessage(messageId);
      } catch (e) {
        forgottenMessageIdsRef.current.delete(messageId);
        setMessages((prev) => {
          if (prev.some((m) => m.id === messageId)) return prev;
          return mergeChatMessages(prev, [snapshot], {
            forgottenIds: forgottenMessageIdsRef.current
          });
        });
        appAlert("Couldn't delete", e instanceof Error ? e.message : "Please try again.");
      } finally {
        deletingMessageIdsRef.current.delete(messageId);
      }
    },
    [removeMessageLocally]
  );

  const refreshChatAccess = useCallback(async () => {
    const access = await getMessageAccess(otherUserId);
    setChatAccess(access);
    const accessBlocked = access.reason === "blocked" || access.code === "BLOCKED";
    if (accessBlocked) {
      const blocked = await listBlockedMembers().catch(() => []);
      setBlockedByMe(blocked.some((b) => b.id === otherUserId));
    } else {
      setBlockedByMe(false);
    }
    if (!access.canViewHistory) {
      setLoadError(access.message ?? "You cannot view this conversation.");
      setMessages([]);
      return access;
    }
    setLoadError(null);
    await loadInitial();
    return access;
  }, [loadInitial, otherUserId]);

  useEffect(() => {
    navigation.setOptions?.({ title: name });
  }, [navigation, name]);

  const presenceWatchId = useRef(Symbol("chat-presence"));

  useEffect(() => {
    setOtherHidden(isPresenceHidden(otherUserId));
    setOtherOnline(
      !isPresenceHidden(otherUserId) &&
        (!!route.params.online || isUserOnlineCached(otherUserId))
    );
    setOtherLastSeen(getCachedLastSeenAt(otherUserId));
    // Join this peer's presence watch room so transitions reach us regardless
    // of whether we share a community with them.
    watchPresence(presenceWatchId.current, [otherUserId]);
    const unsubscribe = subscribePresence({
      onUpdate: (uid, online, lastSeenAt, hidden) => {
        if (uid !== otherUserId) return;
        setOtherHidden(!!hidden);
        if (hidden) {
          setOtherOnline(false);
          setOtherLastSeen(null);
          return;
        }
        setOtherOnline(online);
        if (!online) setOtherLastSeen(lastSeenAt ?? getCachedLastSeenAt(otherUserId));
        else setOtherLastSeen(null);
      },
      onSnapshot: (ids) => {
        if (isPresenceHidden(otherUserId)) {
          setOtherHidden(true);
          setOtherOnline(false);
          setOtherLastSeen(null);
          return;
        }
        setOtherHidden(false);
        const online = ids.includes(otherUserId);
        setOtherOnline(online);
        if (!online) setOtherLastSeen(getCachedLastSeenAt(otherUserId));
        else setOtherLastSeen(null);
      }
    });

    const watchId = presenceWatchId.current;
    return () => {
      unsubscribe();
      watchPresence(watchId, null);
    };
  }, [otherUserId, route.params.online]);

  useEffect(() => {
    let cancelled = false;
    // Clear previous chat's lock banner immediately when switching users
    setChatAccess(null);
    setLoadError(null);
    const hasRoutePrefs =
      route.params.muted != null || route.params.archived != null || route.params.left != null;
    setThreadMuted(!!route.params.muted);
    setThreadArchived(!!route.params.archived);
    setThreadLeft(!!route.params.left);
    setBlockedByMe(false);
    setMessages([]);
    setHistoryNextCursor(null);
    forgottenMessageIdsRef.current.clear();
    deletingMessageIdsRef.current.clear();
    setSendError(null);
    setInput("");
    if (authUser?.id != null) setMeId(authUser.id);

    (async () => {
      try {
        setLoading(true);
        const access = await getMessageAccess(otherUserId);
        if (cancelled) return;
        setChatAccess(access);
        const accessBlocked = access.reason === "blocked" || access.code === "BLOCKED";
        if (accessBlocked) {
          const blocked = await listBlockedMembers().catch(() => []);
          if (cancelled) return;
          setBlockedByMe(blocked.some((b) => b.id === otherUserId));
        } else {
          setBlockedByMe(false);
        }
        // Prefer route params from hub; otherwise peer-scoped preference (never full inbox).
        if (!hasRoutePrefs) {
          const pref = await getThreadPreference(otherUserId).catch(() => null);
          if (cancelled) return;
          if (pref) {
            setThreadMuted(!!pref.muted);
            setThreadArchived(!!pref.archived);
            setThreadLeft(!!pref.leftAt);
          }
        }
        if (hasPresenceSynced()) {
          setOtherHidden(isPresenceHidden(otherUserId));
          setOtherOnline(
            !isPresenceHidden(otherUserId) && isUserOnlineCached(otherUserId)
          );
          setOtherLastSeen(getCachedLastSeenAt(otherUserId));
        }
        if (!access.canViewHistory) {
          setLoadError(access.message ?? "You cannot view this conversation.");
          setMessages([]);
          return;
        }
        await loadInitial();
        if (cancelled) return;
        listRef.current?.scrollToBottom(false);
      } catch (e: unknown) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Failed to load chat");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadInitial, otherUserId, authUser?.id, route.params.muted, route.params.archived, route.params.left]);

  useEffect(() => {
    setShareDraft(null);
  }, [otherUserId]);

  const clearShareParams = useCallback(() => {
    if (
      route.params.sharePostId == null &&
      route.params.shareForUserId == null &&
      route.params.shareNonce == null &&
      route.params.sharePreview == null &&
      route.params.initialMessage == null
    ) {
      return;
    }
    navigation.setParams({
      sharePostId: undefined,
      shareForUserId: undefined,
      shareNonce: undefined,
      sharePreview: undefined,
      initialMessage: undefined
    });
  }, [
    navigation,
    route.params.initialMessage,
    route.params.shareForUserId,
    route.params.shareNonce,
    route.params.sharePostId,
    route.params.sharePreview
  ]);

  useEffect(() => {
    const postId = route.params.sharePostId;
    const forUserId = route.params.shareForUserId;
    const nonce = route.params.shareNonce;
    if (postId == null || !Number.isFinite(Number(postId)) || Number(postId) < 1) return;
    if (forUserId != null && Number(forUserId) !== Number(otherUserId)) return;
    if (nonce != null && handledShareNonceRef.current === Number(nonce)) return;
    setShareDraft({
      postId: Number(postId),
      preview: route.params.sharePreview ?? { title: "Shared post" }
    });
    const note = route.params.initialMessage?.trim();
    if (note) setInput(note);
  }, [
    otherUserId,
    route.params.initialMessage,
    route.params.shareForUserId,
    route.params.shareNonce,
    route.params.sharePostId,
    route.params.sharePreview
  ]);

  const typing = useChatTyping(otherUserId, !chatLocked);
  const { onInputChange, stopTyping, applyPeerTyping } = typing;

  const onChangeText = useCallback(
    (t: string) => {
      if (chatLocked) return;
      setInput(t);
      setSendError(null);
      onInputChange(t);
    },
    [chatLocked, onInputChange]
  );

  /** Socket-first; REST covers the offline case and emits the same event server-side. */
  const markReadNow = useCallback(async () => {
    const sock = getSocketInstance();
    if (sock?.connected) {
      sock.emit("message:read", { withUserId: otherUserId }, (response?: { ok: boolean }) => {
        if (response?.ok) void refreshUnreadMessages();
      });
      return;
    }
    await markRead(otherUserId).then(refreshUnreadMessages).catch(() => {});
  }, [otherUserId, refreshUnreadMessages]);

  useEffect(() => {
    if (!isFocused) return;
    markReadNow().catch(() => {});
  }, [isFocused, markReadNow]);

  const markReadNowRef = useRef(markReadNow);
  markReadNowRef.current = markReadNow;
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const syncRecentRef = useRef(syncRecent);
  syncRecentRef.current = syncRecent;

  /**
   * Nothing is replayed after a drop and no events arrive while backgrounded,
   * so reconcile on both transitions instead of polling.
   */
  useAppResume(() => {
    void syncRecentRef.current();
    if (isFocusedRef.current) markReadNowRef.current().catch(() => {});
  });

  useChatSocket(otherUserId, true, {
    onMessage: mergeIncomingMessage,
    onDelivered: ({ messageId, deliveredAt }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, deliveredAt } : m))
      );
    },
    onRead: ({ readAt }) => {
      setMessages((prev) =>
        prev.map((m) =>
          Number(m.recipientId) === Number(otherUserId) ? { ...m, readAt } : m
        )
      );
    },
    onDeleted: ({ messageId }) => {
      removeMessageLocally(messageId);
    },
    onConversationDeleted: ({ deletedByUserId }) => {
      // Deleter already navigates after the REST call succeeds.
      if (Number(deletedByUserId) === Number(meId)) return;
      appAlert("Chat deleted", "This conversation was deleted.");
      leaveChat();
    },
    onTyping: applyPeerTyping,
    onIncomingFromOther: (_m, _sock) => {
      if (!isFocusedRef.current) return;
      markReadNowRef.current().catch(() => {});
    },
    onReconnect: () => {
      void syncRecentRef.current();
      if (isFocusedRef.current) markReadNowRef.current().catch(() => {});
    }
  });

  const send = useCallback(async () => {
    const note = input.trim();
    const pendingDraft = shareDraft;
    const sharePostId = pendingDraft?.postId ?? null;
    if ((!note && !sharePostId) || !meId || sending || chatLocked) return;
    const body = note || (sharePostId ? SHARED_POST_FALLBACK_BODY : "");
    setSending(true);
    setSendError(null);
    setInput("");
    setShareDraft(null);
    stopTyping();

    const clientId = `m_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    pendingClientIdsRef.current.add(clientId);
    const optimistic: MessageItem = {
      id: -Date.now(),
      senderId: meId,
      recipientId: otherUserId,
      body,
      sharedPostId: sharePostId,
      sharedPost: pendingDraft ? sharedPostFromDraft(pendingDraft) : null,
      clientId,
      deliveredAt: null,
      readAt: null,
      createdAt: new Date().toISOString()
    };

    setMessages((prev) => [...prev, optimistic]);
    listRef.current?.scrollToBottom(true);
    hapticSendMessage().catch(() => {});
    // Unlock composer immediately — WhatsApp-like feel; failures roll back below.
    setSending(false);

    const removeOptimistic = () => {
      pendingClientIdsRef.current.delete(clientId);
      setMessages((prev) => prev.filter((x) => x.clientId !== clientId));
    };

    try {
      const saved = await sendChatMessage({
        senderId: meId,
        recipientId: otherUserId,
        body,
        clientId,
        sharedPostId: sharePostId
      });
      pendingClientIdsRef.current.delete(clientId);
      const withPreview: MessageItem =
        sharePostId && !saved.sharedPost && optimistic.sharedPost
          ? {
              ...saved,
              sharedPostId: saved.sharedPostId ?? sharePostId,
              sharedPost: optimistic.sharedPost
            }
          : saved;
      setMessages((prev) =>
        mergeChatMessages(prev, [withPreview], {
          forgottenIds: forgottenMessageIdsRef.current
        })
      );
      listRef.current?.scrollToBottom(true);
      if (route.params.shareNonce != null) {
        handledShareNonceRef.current = Number(route.params.shareNonce);
      }
      clearShareParams();
    } catch (e: unknown) {
      removeOptimistic();
      setInput(note);
      setShareDraft(pendingDraft);
      setSendError(
        e instanceof Error
          ? e.message
          : "Could not send message. Check your connection and try again."
      );
    }
  }, [
    chatLocked,
    clearShareParams,
    input,
    meId,
    otherUserId,
    route.params.shareNonce,
    sending,
    shareDraft,
    stopTyping
  ]);

  const handleSharedPostPress = useCallback(
    (sharedPostId: number) => {
      navigation.navigate("PostDetail", { postId: sharedPostId });
    },
    [navigation]
  );

  const handleSharedStoryPress = useCallback(
    (sharedStoryId: number) => {
      void openSharedStoryInViewer({
        sharedStoryId,
        meId,
        peer: { name, profileImage },
        navigation
      });
    },
    [navigation, name, profileImage, meId]
  );

  const openPeerProfile = useCallback(() => {
    navigation.navigate("MemberProfile", { userId: otherUserId });
  }, [navigation, otherUserId]);

  const submitReport = async (reasonCode: string) => {
    try {
      await reportMember(otherUserId, reasonCode);
      appAlert("Thank you", "Report submitted. Our team will review it.");
    } catch (e: unknown) {
      appAlert("Report", e instanceof Error ? e.message : "Failed");
    }
  };

  const confirmBlock = () => {
    appAlert(
      "Block member?",
      "They will be hidden from search, messaging, and connections. Unblock anytime from Messages → Blocked.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            void (async () => {
              try {
                await blockMember(otherUserId);
                setBlockedByMe(true);
                await refreshChatAccess();
              } catch (e: unknown) {
                appAlert("Error", e instanceof Error ? e.message : "Failed to block");
              }
            })()
        }
      ]
    );
  };

  const confirmUnblock = () => {
    appAlert(
      "Unblock member?",
      "Your previous connection or matrimony match will be restored so you can message again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          onPress: () =>
            void (async () => {
              try {
                setLoading(true);
                await unblockMember(otherUserId);
                await refreshChatAccess();
              } catch (e: unknown) {
                appAlert("Error", e instanceof Error ? e.message : "Failed to unblock");
              } finally {
                setLoading(false);
              }
            })()
        }
      ]
    );
  };

  const restoreMessaging = () => {
    appAlert(
      "Restore messaging?",
      "This reconnects you with this member so you can send messages again (used after an earlier block).",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          onPress: () =>
            void (async () => {
              try {
                setLoading(true);
                // Unblock is idempotent: also restores cancelled connection / match.
                await unblockMember(otherUserId);
                await refreshChatAccess();
              } catch (e: unknown) {
                appAlert("Error", e instanceof Error ? e.message : "Failed to restore messaging");
              } finally {
                setLoading(false);
              }
            })()
        }
      ]
    );
  };

  const openChatOptions = () => {
    appAlert("Chat options", undefined, [
      {
        text: threadMuted ? "Unmute notifications" : "Mute notifications",
        onPress: () =>
          void (async () => {
            try {
              const pref = await updateThreadPreference(otherUserId, { muted: !threadMuted });
              setThreadMuted(pref.muted);
            } catch (e: unknown) {
              appAlert("Error", e instanceof Error ? e.message : "Failed to update");
            }
          })()
      },
      ...(threadLeft
        ? [
            {
              text: "Restore chat",
              onPress: () =>
                void (async () => {
                  try {
                    const pref = await updateThreadPreference(otherUserId, { left: false });
                    setThreadLeft(!!pref.leftAt);
                    setThreadArchived(pref.archived);
                    appAlert("Restored", "This chat is back in your Inbox.");
                  } catch (e: unknown) {
                    appAlert("Error", e instanceof Error ? e.message : "Failed to restore chat");
                  }
                })()
            }
          ]
        : [
            {
              text: threadArchived ? "Unarchive chat" : "Archive chat",
              onPress: () =>
                void (async () => {
                  try {
                    const pref = await updateThreadPreference(otherUserId, {
                      archived: !threadArchived
                    });
                    setThreadArchived(pref.archived);
                    setThreadLeft(!!pref.leftAt);
                    if (pref.archived) {
                      appAlert(
                        "Archived",
                        "This chat moved to Messages → Archived. You can unarchive it anytime."
                      );
                      leaveChat();
                    } else {
                      appAlert("Unarchived", "This chat is back in your Inbox.");
                    }
                  } catch (e: unknown) {
                    appAlert("Error", e instanceof Error ? e.message : "Failed to update archive");
                  }
                })()
            },
            {
              text: "Delete Chat",
              style: "destructive" as const,
              icon: "trash-outline" as const,
              onPress: () =>
                appAlert(
                  "Delete Chat?",
                  "Are you sure you want to delete this chat? This action cannot be undone.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () =>
                        void (async () => {
                          try {
                            await deleteConversation(otherUserId);
                            appAlert("Deleted", "Chat deleted successfully.");
                            leaveChat();
                          } catch (e: unknown) {
                            appAlert(
                              "Error",
                              e instanceof Error ? e.message : "Failed to delete chat"
                            );
                          }
                        })()
                    }
                  ]
                )
            }
          ]),
      {
        text: "Report member",
        onPress: () =>
          appAlert("Report member", "Why are you reporting this member?", [
            ...MEMBER_REPORT_REASONS.map((r) => ({
              text: r.label,
              onPress: () => void submitReport(r.code)
            })),
            { text: "Cancel", style: "cancel" }
          ])
      },
      isBlocked && blockedByMe
        ? { text: "Unblock member", onPress: confirmUnblock }
        : { text: "Block member", style: "destructive", onPress: confirmBlock },
      { text: "Cancel", style: "cancel" }
    ]);
  };

  // Memoized: a fresh object every render defeats memo() on the panel, which
  // cascades into re-rendering every message bubble on each keystroke.
  const panelColors = useMemo(
    () => ({
      background: colors.background,
      surface: colors.surface,
      border: colors.border,
      surfaceElevated: colors.surfaceElevated,
      text: colors.text,
      textSecondary: colors.textSecondary,
      textMuted: colors.textMuted,
      primary: colors.primary,
      white: colors.white,
      error: colors.error
    }),
    [colors]
  );

  const backButton = <HeaderBackButton onPress={leaveChat} />;

  const optionsButton = (
    <Pressable style={styles.optionsBtn} onPress={openChatOptions} hitSlop={8}>
      <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
    </Pressable>
  );

  if (loading) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]} onLayout={layout.onLayout}>
        <ChatHeader
          title={name}
          avatarUri={otherAvatarUri}
          onAvatarPress={openPeerProfile}
          left={backButton}
          right={optionsButton}
          backgroundColor={colors.surface}
          borderColor={colors.border}
          textColor={colors.text}
          textSecondary={colors.textSecondary}
          placeholderColor={colors.surfaceElevated}
        />
        <ChatMessagesSkeleton />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]} onLayout={layout.onLayout}>
        <ChatHeader
          title={name}
          avatarUri={otherAvatarUri}
          onAvatarPress={openPeerProfile}
          left={backButton}
          right={optionsButton}
          backgroundColor={colors.surface}
          borderColor={colors.border}
          textColor={colors.text}
          textSecondary={colors.textSecondary}
          placeholderColor={colors.surfaceElevated}
        />
        <View style={styles.centered}>
          <Ionicons
            name={blockedByMe ? "hand-left-outline" : "cloud-offline-outline"}
            size={44}
            color={colors.textSecondary}
          />
          <Text style={{ color: colors.text, fontWeight: "800", marginTop: spacing.md }}>
            {blockedByMe ? "Member blocked" : "Couldn’t load chat"}
          </Text>
          <Text style={{ color: colors.textSecondary, marginTop: spacing.sm, textAlign: "center" }}>
            {blockedByMe
              ? "You blocked this member. Unblock to message them again if messaging is allowed."
              : loadError}
          </Text>
          {blockedByMe ? (
            <Pressable
              style={{ marginTop: spacing.lg, padding: spacing.md }}
              onPress={confirmUnblock}
            >
              <Text style={{ color: colors.primary, fontWeight: "700" }}>Unblock member</Text>
            </Pressable>
          ) : (
            <Pressable
              style={{ marginTop: spacing.lg, padding: spacing.md }}
              onPress={() => {
                setLoading(true);
                void refreshChatAccess()
                  .catch((e: unknown) =>
                    setLoadError(e instanceof Error ? e.message : "Failed to load chat")
                  )
                  .finally(() => setLoading(false));
              }}
            >
              <Text style={{ color: colors.primary, fontWeight: "700" }}>Retry</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  const chatLockBanner = (
    <>
      {threadLeft || threadArchived ? (
        <View style={[styles.lockBanner, { backgroundColor: colors.surfaceElevated }]}>
          <Ionicons name={threadLeft ? "exit-outline" : "archive-outline"} size={16} color={colors.textSecondary} />
          <Text style={[styles.lockBannerText, { color: colors.textSecondary }]}>
            {threadLeft
              ? "This chat is hidden from Inbox. Open ⋮ → Restore chat to bring it back."
              : "This chat is in your Archived folder. Open ⋮ → Unarchive to move it back to Inbox."}
          </Text>
        </View>
      ) : null}
      {chatLockMessage ? (
        <View style={[styles.lockBanner, { backgroundColor: colors.surfaceElevated }]}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textSecondary} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.lockBannerText, { color: colors.textSecondary }]}>
              {chatLockMessage}
            </Text>
            {canRestoreMessaging ? (
              <Pressable onPress={restoreMessaging} hitSlop={6}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>
                  Restore messaging
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </>
  );

  const lastSeenLabel = formatLastSeen(otherLastSeen);
  const presenceSubtitle = otherHidden
    ? "Last seen hidden"
    : otherOnline
      ? "Online"
      : lastSeenLabel
        ? `Last seen ${lastSeenLabel}`
        : " ";

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]} onLayout={layout.onLayout}>
      <ChatPanel
        title={name}
        subtitle={presenceSubtitle}
        messages={messages}
        meId={meId}
        sendError={sendError}
        input={chatLocked ? "" : input}
        sending={sending}
        onChangeText={chatLocked ? () => {} : onChangeText}
        onSend={chatLocked ? () => {} : send}
        listRef={listRef}
        bubbleMaxWidth={layout.bubbleMaxWidth}
        fontSize={layout.fontSize}
        horizontalPadding={layout.horizontalPadding}
        composerPaddingBottom={layout.composerPaddingBottom}
        chatKeyboardInset={layout.chatKeyboardInset}
        nativePhoneResize={layout.nativePhoneResize}
        peerTyping={typing.peerTyping}
        loadingOlder={loadingOlder}
        onLoadOlder={loadOlderMessages}
        otherAvatarUri={otherAvatarUri}
        headerAvatarUri={otherAvatarUri}
        colors={panelColors}
        headerLeft={backButton}
        headerRight={optionsButton}
        headerBanner={threadLeft || threadArchived || chatLockMessage ? chatLockBanner : undefined}
        onAvatarPress={openPeerProfile}
        onSharedPostPress={handleSharedPostPress}
        onSharedStoryPress={handleSharedStoryPress}
        onDeleteMessage={handleDeleteMessage}
        shareDraft={chatLocked ? null : shareDraft}
        onDismissShareDraft={() => {
          if (route.params.shareNonce != null) {
            handledShareNonceRef.current = Number(route.params.shareNonce);
          }
          setShareDraft(null);
          clearShareParams();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lockBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10
  },
  lockBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl
  },
  optionsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center"
  }
});
