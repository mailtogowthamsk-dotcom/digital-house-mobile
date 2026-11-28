import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import { getMe, type MeUser } from "../api/auth.api";
import { getErrorStatus } from "../api/client";
import { clearAllRequestCaches, setRequestCacheUserId } from "../api/requestCache";
import { clearStickySignedMediaUrls } from "../utils/stickySignedUrlCache";
import {
  clearAllStoryMediaCache,
  setStoryMediaCacheUserId
} from "../utils/storyMediaCache";
import {
  registerAuthSignOut,
  setAllowAutoClearOn401,
  invokeAuthSignOut
} from "../auth/authSession";
import { getTokenReliable, setToken, clearToken } from "../storage/token.storage";
import { setUserSnapshot, getUserSnapshot, clearUserSnapshot } from "../storage/user.storage";
import { disconnectSocket, getSocket } from "../realtime/socket";
import { startDeliveryRealtime, stopDeliveryRealtime, resetDeliveryRealtime } from "../realtime/deliveryRealtime";
import { ensurePresenceRealtime, resetPresenceRealtime, refreshPresenceSnapshot } from "../realtime/presenceRealtime";
import { resetChatRealtime } from "../realtime/chatRealtime";
import { resetNotificationsRealtime } from "../realtime/notificationsRealtime";
import { beginWelcomeSession, clearWelcomeSession } from "../session/welcomeSession";
import {
  authStatusForRegistrationUser,
  isWaitingAuthStatus,
  routeForRegistrationUser,
  shouldReauthAfterApproval,
  type RegistrationAuthStatus,
  type RegistrationRootRoute
} from "../auth/registrationStatusGuard";
import { markApprovalReauthRequired } from "../auth/approvalReauth";

function hardResetRealtime() {
  resetChatRealtime();
  resetDeliveryRealtime();
  resetPresenceRealtime();
  resetNotificationsRealtime();
  disconnectSocket();
}

export type AuthStatus = "loading" | RegistrationAuthStatus;

export type RootAuthRoute = RegistrationRootRoute;

type AuthContextValue = {
  status: AuthStatus;
  user: MeUser | null;
  isRestoring: boolean;
  signIn: (accessToken: string, user: MeUser) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: (options?: { requireFresh?: boolean }) => Promise<void>;
  /** Apply an already-fetched /me user (e.g. after registration correction). */
  applyUser: (user: MeUser) => Promise<void>;
  initialRoute: RootAuthRoute;
  /**
   * Bumps whenever the auth gate flips (signed-out ↔ signed-in) or the post-login
   * destination changes. AppNavigation remounts NavigationContainer on this key.
   */
  sessionEpoch: number;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeAuthUser(user: MeUser): MeUser {
  const username = typeof user.username === "string" ? user.username.trim() : user.username;
  const profileComplete =
    user.signupProvider === "GOOGLE"
      ? user.profileComplete === true
      : user.profileComplete !== false;
  return {
    ...user,
    username: username || null,
    createdAt: user.createdAt ?? new Date().toISOString(),
    profileComplete,
    needsUsernameSetup:
      user.needsUsernameSetup ??
      (Boolean(profileComplete || user.status === "APPROVED") && !username),
    registrationRequestedFields: Array.isArray(user.registrationRequestedFields)
      ? user.registrationRequestedFields
      : [],
    legal: user.legal ?? null
  };
}

export function routeForUser(user: MeUser | null, signedOut: boolean): RootAuthRoute {
  return routeForRegistrationUser(user, signedOut);
}

function statusForUser(user: MeUser | null, signedOut: boolean): AuthStatus {
  return authStatusForRegistrationUser(user, signedOut);
}

function isSignedInStatus(status: AuthStatus): boolean {
  return (
    status === "home" ||
    status === "pending" ||
    status === "changes_requested" ||
    status === "rejected"
  );
}

async function prewarmRealtime(userId: number) {
  try {
    await getSocket();
    startDeliveryRealtime(userId);
    ensurePresenceRealtime();
    refreshPresenceSnapshot();
  } catch {
    // offline or unsigned — ignore
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<MeUser | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const bootstrapDone = useRef(false);
  const restoreRequest = useRef<Promise<boolean> | null>(null);
  /** Blocks restore/401 sign-out while OTP/Google sign-in is committing. */
  const signInLockRef = useRef(false);
  const statusRef = useRef<AuthStatus>("loading");
  const userRef = useRef<MeUser | null>(null);
  userRef.current = user;
  statusRef.current = status;

  const applySession = useCallback(
    (
      nextUser: MeUser | null,
      signedOut: boolean,
      opts?: { skipApprovalReauth?: boolean }
    ) => {
      const normalized = nextUser ? normalizeAuthUser(nextUser) : null;
      // Fresh OTP/Google credentials already replace the revoked waiting JWT —
      // never bounce that success back to Landing with "Account approved".
      if (
        !opts?.skipApprovalReauth &&
        shouldReauthAfterApproval(
          userRef.current,
          statusRef.current,
          normalized,
          signedOut
        )
      ) {
        markApprovalReauthRequired(true);
        hardResetRealtime();
        clearWelcomeSession();
        void clearToken();
        void clearUserSnapshot();
        clearAllRequestCaches();
        setRequestCacheUserId(null);
        setStoryMediaCacheUserId(null);
        clearStickySignedMediaUrls();
        void clearAllStoryMediaCache();
        setUser(null);
        setStatus("signedOut");
        statusRef.current = "signedOut";
        userRef.current = null;
        stopDeliveryRealtime();
        setSessionEpoch((n) => n + 1);
        return;
      }
      const nextStatus = statusForUser(normalized, signedOut);
      setUser(normalized);
      setStatus(nextStatus);
      statusRef.current = nextStatus;
      userRef.current = normalized;
      if (signedOut || !normalized?.id) {
        clearAllRequestCaches();
        setRequestCacheUserId(null);
        setStoryMediaCacheUserId(null);
        clearStickySignedMediaUrls();
        void clearAllStoryMediaCache();
      } else {
        setRequestCacheUserId(normalized.id);
        setStoryMediaCacheUserId(normalized.id);
      }
      if (!signedOut && normalized?.status === "APPROVED" && normalized.id) {
        void prewarmRealtime(normalized.id);
      } else {
        stopDeliveryRealtime();
      }
    },
    []
  );

  const bumpSessionEpoch = useCallback(() => {
    setSessionEpoch((n) => n + 1);
  }, []);

  const endRegistrationSession = useCallback(async (approved: boolean) => {
    markApprovalReauthRequired(approved);
    hardResetRealtime();
    clearWelcomeSession();
    await clearToken();
    await clearUserSnapshot();
    applySession(null, true);
    bumpSessionEpoch();
  }, [applySession, bumpSessionEpoch]);

  const runSessionRestore = useCallback(async (): Promise<boolean> => {
    setAllowAutoClearOn401(false);
    try {
      const { startupMark } = await import("../utils/startupTiming");
      startupMark("auth_restore_start");
    } catch {
      /* metrics */
    }

    let token: string | null = null;
    try {
      token = await getTokenReliable();
      if (!token) {
        const snapshot = await getUserSnapshot();
        if ((snapshot && isWaitingAuthStatus(statusForUser(snapshot, false))) ||
            isWaitingAuthStatus(statusRef.current)) {
          await endRegistrationSession(false);
        } else {
          if (snapshot) await clearUserSnapshot();
          applySession(null, true);
        }
        return true;
      }

      let session: Awaited<ReturnType<typeof getMe>>;
      try {
        session = await getMe();
      } catch (firstErr) {
        if (getErrorStatus(firstErr) === 401) {
          await new Promise((r) => setTimeout(r, 350));
          session = await getMe();
        } else {
          throw firstErr;
        }
      }
      try {
        const { startupMark } = await import("../utils/startupTiming");
        startupMark("auth_me_done");
      } catch {
        /* metrics */
      }
      if (signInLockRef.current || (await getTokenReliable()) !== token) return false;
      const { user: me, accessToken: upgradedToken } = session;
      const snapshot = await getUserSnapshot();
      if (session.requiresSignIn ||
          (!session.registrationUpgrade && !upgradedToken &&
            shouldReauthAfterApproval(snapshot, statusRef.current, me, false))) {
        await endRegistrationSession(true);
        return true;
      }
      if (upgradedToken) {
        await setToken(upgradedToken);
        // The server can identify this member token on the next restore even
        // if the older waiting snapshot could not be replaced.
        await setUserSnapshot(me).catch(() => {});
      } else {
        await setUserSnapshot(me);
      }
      applySession(me, false, { skipApprovalReauth: Boolean(upgradedToken || session.registrationUpgrade) });
      return true;
    } catch (err) {
      if (signInLockRef.current || (token && statusRef.current !== "loading" &&
          (await getTokenReliable()) !== token)) return false;
      const httpStatus = getErrorStatus(err);
      if (httpStatus === 401) {
        const msg =
          err && typeof err === "object" && "response" in err
            ? ((err as { response?: { data?: { message?: string } } }).response?.data?.message ?? "")
            : "";
        const snapshot = await getUserSnapshot();
        const waiting =
          isWaitingAuthStatus(statusRef.current) ||
          snapshot?.status === "PENDING" ||
          snapshot?.status === "PENDING_REVIEW" ||
          snapshot?.status === "CHANGES_REQUESTED";
        if (waiting && msg === "Invalid or expired token") {
          await endRegistrationSession(false);
          return true;
        }
        if (msg === "Unauthorized") {
          const token = await getTokenReliable();
          if (token && snapshot) {
            applySession(snapshot, false);
            return false;
          }
        }
        // Never wipe a session that was just established in-memory by signIn.
        if (!waiting && isSignedInStatus(statusRef.current) && userRef.current) {
          applySession(userRef.current, false);
          return false;
        }
        hardResetRealtime();
        await clearToken();
        await clearUserSnapshot();
        applySession(null, true);
        return true;
      } else if (httpStatus === 403) {
        const snapshot = await getUserSnapshot();
        if (snapshot) {
          applySession(snapshot, false);
        } else if (userRef.current) {
          applySession(userRef.current, false);
        } else {
          hardResetRealtime();
          await clearToken();
          applySession(null, true);
        }
      } else {
        const snapshot = await getUserSnapshot();
        const token = await getTokenReliable();
        if (token && snapshot) {
          applySession(snapshot, false);
        } else if (token && userRef.current) {
          applySession(userRef.current, false);
        } else {
          applySession(null, true);
        }
      }
      return false;
    } finally {
      setAllowAutoClearOn401(true);
      bootstrapDone.current = true;
      try {
        const { startupMark } = await import("../utils/startupTiming");
        startupMark("auth_restore_end");
      } catch {
        /* metrics */
      }
    }
  }, [applySession, endRegistrationSession]);

  const restoreSession = useCallback(() => {
    if (restoreRequest.current) return restoreRequest.current;
    if (signInLockRef.current) return Promise.resolve(false);
    const request = runSessionRestore().finally(() => {
      restoreRequest.current = null;
    });
    restoreRequest.current = request;
    return request;
  }, [runSessionRestore]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    registerAuthSignOut(async () => {
      if (signInLockRef.current) return;
      hardResetRealtime();
      await clearToken();
      await clearUserSnapshot();
      clearWelcomeSession();
      applySession(null, true);
      bumpSessionEpoch();
    });
    return () => {
      registerAuthSignOut(async () => {
        await clearToken();
        await clearUserSnapshot();
      });
    };
  }, [applySession, bumpSessionEpoch]);

  useEffect(() => {
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastResumeRestoreAt = 0;
    const RESUME_ME_MIN_MS = 45_000;
    const onAppState = (next: AppStateStatus) => {
      if (
        next === "active" &&
        bootstrapDone.current &&
        (status === "home" ||
          status === "pending" ||
          status === "changes_requested" ||
          status === "rejected")
      ) {
        // Reconnect presence / delivery sockets promptly after background.
        const uid = userRef.current?.id;
        if (uid && userRef.current?.status === "APPROVED") {
          void prewarmRealtime(uid);
        }
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          if (signInLockRef.current) return;
          const now = Date.now();
          // Throttle soft /auth/me on every foreground — focused screens soft-refresh separately.
          if (now - lastResumeRestoreAt < RESUME_ME_MIN_MS) return;
          lastResumeRestoreAt = now;
          restoreSession().catch(() => {});
        }, 400);
      }
    };
    const sub = AppState.addEventListener("change", onAppState);
    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      sub.remove();
    };
  }, [restoreSession, status]);

  /**
   * Persist token + user and flip auth status so AppNavigation remounts into the
   * authenticated tree. Soft /me refresh must not use restoreSession (that can
   * race and leave UI on OtpVerify while storage already has a valid session).
   */
  const signIn = useCallback(
    async (accessToken: string, userFromApi: MeUser) => {
      signInLockRef.current = true;
      setAllowAutoClearOn401(false);
      try {
        const normalized = normalizeAuthUser(userFromApi);
        if (!normalized.status) {
          throw new Error("Login succeeded but user status is missing. Please try again.");
        }

        beginWelcomeSession();
        await setToken(accessToken);
        await setUserSnapshot(normalized);
        applySession(normalized, false, { skipApprovalReauth: true });
        bumpSessionEpoch();

        // Soft refresh profile in background — never clear the session on failure.
        void (async () => {
          try {
            const session = await getMe();
            if ((await getTokenReliable()) !== accessToken || !isSignedInStatus(statusRef.current)) return;
            if (session.requiresSignIn ||
                (!session.registrationUpgrade && !session.accessToken &&
                  shouldReauthAfterApproval(userRef.current, statusRef.current, session.user, false))) {
              await endRegistrationSession(true);
              return;
            }
            if (session.accessToken) {
              await setToken(session.accessToken);
              await setUserSnapshot(session.user).catch(() => {});
            } else {
              await setUserSnapshot(session.user);
            }
            applySession(session.user, false, {
              skipApprovalReauth: Boolean(session.accessToken || session.registrationUpgrade)
            });
          } catch {
            /* keep the verified OTP/Google session */
          }
        })();
      } finally {
        // Keep lock briefly so concurrent restore/401 cannot undo this commit.
        setTimeout(() => {
          signInLockRef.current = false;
          setAllowAutoClearOn401(true);
        }, 800);
      }
    },
    [applySession, bumpSessionEpoch, endRegistrationSession]
  );

  const signOut = useCallback(async () => {
    signInLockRef.current = false;
    setAllowAutoClearOn401(false);
    try {
      hardResetRealtime();
      clearWelcomeSession();
      clearAllRequestCaches();
      setRequestCacheUserId(null);
      setStoryMediaCacheUserId(null);
      clearStickySignedMediaUrls();
      void clearAllStoryMediaCache();
      await clearToken();
      await clearUserSnapshot();
      applySession(null, true);
      bumpSessionEpoch();
    } finally {
      setAllowAutoClearOn401(true);
    }
  }, [applySession, bumpSessionEpoch]);

  const refreshSession = useCallback(async (options?: { requireFresh?: boolean }) => {
    const refreshed = await restoreSession();
    if (options?.requireFresh && !refreshed) {
      throw new Error("Could not verify registration status");
    }
  }, [restoreSession]);

  const applyUser = useCallback(
    async (next: MeUser) => {
      const normalized = normalizeAuthUser(next);
      await setUserSnapshot(normalized);
      applySession(normalized, false);
      bumpSessionEpoch();
    },
    [applySession, bumpSessionEpoch]
  );

  const initialRoute = useMemo(
    () => routeForUser(user, status === "signedOut"),
    [user, status]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isRestoring: status === "loading",
      signIn,
      signOut,
      refreshSession,
      applyUser,
      initialRoute,
      sessionEpoch
    }),
    [status, user, signIn, signOut, refreshSession, applyUser, initialRoute, sessionEpoch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

/** For axios interceptor — sign out without React hook */
export { invokeAuthSignOut };
