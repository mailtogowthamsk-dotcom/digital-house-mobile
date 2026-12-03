import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { AppState } from "react-native";
import {
  getNotificationCounts,
  type NotificationItem,
  type UnreadCounts
} from "../api/notifications.api";
import { subscribeNotifications } from "../realtime/notificationsRealtime";
import {
  registerGlobalMessageHandler, registerGlobalDeletedHandler, registerGlobalConversationDeletedHandler
} from "../realtime/chatRealtime";
import { InAppNotificationBanner } from "../components/notifications/InAppNotificationBanner";
import { useAuth } from "./AuthContext";
import { setBadgeCount } from "../services/pushNotifications";
import { getUnreadMessageCount } from "../api/messages.api";
import { subscribeStartupUnreadCounts } from "../utils/startupUnreadSeed";

type BannerState = {
  notification: NotificationItem;
} | null;

type NotificationContextValue = {
  counts: UnreadCounts;
  unreadMessages: number;
  refreshUnreadMessages: () => Promise<void>;
  refreshCounts: () => Promise<void>;
  setCounts: (counts: UnreadCounts) => void;
  dismissBanner: () => void;
};

const defaultCounts: UnreadCounts = {
  total: 0,
  social: 0,
  matrimony: 0,
  messages: 0,
  community: 0,
  system: 0
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const accountId = status === "home" ? user?.id : undefined;
  const activeAccount = useRef(accountId);
  activeAccount.current = accountId;
  const [messageBadge, setMessageBadge] = useState<{ accountId: number; count: number } | null>(null);
  const unreadMessages = messageBadge && messageBadge.accountId === accountId ? messageBadge.count : 0;
  const unreadMessageRequest = useRef(0);
  const refreshUnreadMessages = useCallback(async () => {
    if (accountId == null) return;
    const request = ++unreadMessageRequest.current;
    try {
      const count = await getUnreadMessageCount();
      if (activeAccount.current === accountId && unreadMessageRequest.current === request) {
        setMessageBadge({ accountId, count });
      }
    } catch {
      // Keep the last successful count while offline.
    }
  }, [accountId]);
  useEffect(() => {
    if (accountId == null) return;
    const listener = Symbol("unread-messages");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void refreshUnreadMessages();
      }, 250);
    };
    registerGlobalMessageHandler(listener, (message) => {
      if (message.recipientId === accountId) scheduleRefresh();
    });
    registerGlobalDeletedHandler(listener, scheduleRefresh);
    registerGlobalConversationDeletedHandler(listener, scheduleRefresh);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") scheduleRefresh();
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
      registerGlobalMessageHandler(listener, null);
      registerGlobalDeletedHandler(listener, null);
      registerGlobalConversationDeletedHandler(listener, null);
    };
  }, [accountId, refreshUnreadMessages]);
  const [counts, setCounts] = useState<UnreadCounts>(defaultCounts);
  const [banner, setBanner] = useState<BannerState>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshCounts = useCallback(async () => {
    try {
      const c = await getNotificationCounts();
      setCounts(c);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    if (status !== "home") return;
    let gotSeed = false;
    const unsub = subscribeStartupUnreadCounts((next) => {
      gotSeed = true;
      setCounts(next);
    });
    // If bootstrap is slow/unavailable, fall back to dedicated counts GET.
    const t = setTimeout(() => {
      if (!gotSeed) void refreshCounts();
    }, 1500);
    return () => {
      unsub();
      clearTimeout(t);
    };
  }, [status, refreshCounts]);

  useEffect(() => {
    if (status !== "home") return;
    void setBadgeCount(counts.total);
  }, [status, counts.total]);

  useEffect(() => {
    if (status !== "home") return;

    return subscribeNotifications({
      onNew: ({ notification, counts: next }) => {
        setCounts(next);
        if (bannerTimer.current) clearTimeout(bannerTimer.current);
        setBanner({ notification });
        bannerTimer.current = setTimeout(() => setBanner(null), 4500);
      },
      onCounts: (next) => setCounts(next)
    });
  }, [status, refreshUnreadMessages]);

  const dismissBanner = useCallback(() => {
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    setBanner(null);
  }, []);

  const value = useMemo(
    () => ({ counts, unreadMessages, refreshUnreadMessages, refreshCounts, setCounts, dismissBanner }),
    [counts, unreadMessages, refreshUnreadMessages, refreshCounts, dismissBanner]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      {banner ? (
        <InAppNotificationBanner
          item={banner.notification}
          onDismiss={dismissBanner}
          onCountsUpdate={setCounts}
        />
      ) : null}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications requires NotificationProvider");
  return ctx;
}

export function useNotificationsOptional() {
  return useContext(NotificationContext);
}
