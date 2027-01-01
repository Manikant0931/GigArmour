import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/react";
import toast from "react-hot-toast";

import api, {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
  setActivityHandler,
  setAuthFailureHandler,
  setAuthTokenGetter,
  setRefreshHandler
} from "../services/api";

export const AUTH_CHANNEL_NAME = "gigarmour_auth";
export const ADMIN_IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes
export const ADMIN_WARNING_LEAD_MS = 60 * 1000; // 60s countdown at minute 19
export const ADMIN_WARNING_AT_MS = ADMIN_IDLE_TIMEOUT_MS - ADMIN_WARNING_LEAD_MS;
const ADMIN_ACTIVITY_BROADCAST_THROTTLE_MS = 15 * 1000;
const ADMIN_SERVER_PING_THROTTLE_MS = 60 * 1000;
const IDLE_CHECK_INTERVAL_MS = 1000;
const SIGNED_OUT_FLAG_KEY = "gigarmour_signed_out";

const readSignedOutFlag = () => {
  try {
    return localStorage.getItem(SIGNED_OUT_FLAG_KEY) === "1";
  } catch {
    return false;
  }
};

const writeSignedOutFlag = (signedOut) => {
  try {
    if (signedOut) localStorage.setItem(SIGNED_OUT_FLAG_KEY, "1");
    else localStorage.removeItem(SIGNED_OUT_FLAG_KEY);
  } catch {
    // Ignore storage errors
  }
};

const EXPIRY_TOAST_MESSAGE =
  "Your session expired for security. Sign in to continue where you left off.";

const buildLoginRedirectUrl = (expired = false) => {
  const pathAndQuery = `${window.location.pathname}${window.location.search}`;
  const isAuthPage =
    window.location.pathname.startsWith("/login") ||
    window.location.pathname.startsWith("/register");
  const params = new URLSearchParams();
  if (!isAuthPage && pathAndQuery && pathAndQuery !== "/") {
    params.set("redirect", pathAndQuery);
  }
  if (expired) {
    params.set("reason", "expired");
  }
  const qs = params.toString();
  return qs ? `/login?${qs}` : "/login";
};

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const { isLoaded: clerkLoaded, isSignedIn: clerkSignedIn, sessionId: clerkSessionId, getToken, signOut: clerkSignOut } =
    useClerkAuth();
  const { user: clerkUser } = useUser();

  // status: 'loading' | 'authenticated' | 'unauthenticated'
  const [status, setStatus] = useState("loading");
  const [user, setUser] = useState(null);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [sessionMeta, setSessionMeta] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Admin idle countdown state
  const [idleWarningOpen, setIdleWarningOpen] = useState(false);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(60);
  const [extendingSession, setExtendingSession] = useState(false);

  const channelRef = useRef(null);
  const bootedRef = useRef(false);
  const lastActiveAtRef = useRef(Date.now());
  const lastActivityBroadcastRef = useRef(0);
  const lastServerPingRef = useRef(0);
  const loggingOutRef = useRef(false);
  const sessionEventSentRef = useRef(null);
  const clerkExchangedForRef = useRef(null);
  const prevClerkSignedInRef = useRef(null);

  const isAdmin = user?.role === "admin";
  const isSignedIn = status === "authenticated";

  useEffect(() => {
    setAuthTokenGetter(async () => getToken());
  }, [getToken]);

  const broadcast = useCallback((type, payload = {}) => {
    try {
      channelRef.current?.postMessage({ type, ...payload, ts: Date.now() });
    } catch {
      // BroadcastChannel unsupported or closed
    }
  }, []);

  const clearLocalAuthState = useCallback(() => {
    clearAccessToken();
    setUser(null);
    setIsOnboarded(false);
    setSessionMeta(null);
    setIdleWarningOpen(false);
    setIdleSecondsLeft(60);
    setStatus("unauthenticated");
    sessionEventSentRef.current = null;
    clerkExchangedForRef.current = null;
  }, []);

  const applyAuthenticatedPayload = useCallback((data, { emitRefresh = false } = {}) => {
    if (data?.authenticated === false) {
      clearLocalAuthState();
      return;
    }

    writeSignedOutFlag(false);
    if (data?.accessToken) {
      setAccessToken(data.accessToken);
      if (emitRefresh) {
        broadcast("TOKEN_REFRESHED", { accessToken: data.accessToken });
      }
    }
    const nextUser = data?.user || null;
    setUser(nextUser);
    setIsOnboarded(Boolean(data?.isOnboarded ?? nextUser?.isOnboarded));
    if (data?.session) {
      setSessionMeta(data.session);
    }
    setStatus("authenticated");
    lastActiveAtRef.current = Date.now();
    setIdleWarningOpen(false);
    setIdleSecondsLeft(60);

    const trackKey = data?.session?.id || nextUser?.clerkId || "active";
    if (nextUser && sessionEventSentRef.current !== trackKey) {
      sessionEventSentRef.current = trackKey;
      api.post("/auth/session-event").catch(() => {});
    }
  }, [broadcast, clearLocalAuthState]);

  const performLogout = useCallback(
    async ({ expired = false, fromBroadcast = false, redirectTo = null } = {}) => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;

      // Prevent any automatic silent refresh / auto-login until the user signs in again
      writeSignedOutFlag(true);

      if (!fromBroadcast) {
        broadcast("LOGOUT", { expired });
        try {
          await api.post("/auth/logout");
        } catch {
          // Best-effort server revocation
        }
      }

      clearLocalAuthState();

      if (expired) {
        toast(EXPIRY_TOAST_MESSAGE, { id: "session-expired", duration: 5000 });
      }

      const targetUrl = redirectTo || (expired ? buildLoginRedirectUrl(true) : "/login");
      try {
        if (clerkSignedIn) {
          await clerkSignOut({ redirectUrl: targetUrl });
        } else if (
          !fromBroadcast ||
          (!window.location.pathname.startsWith("/login") &&
            !window.location.pathname.startsWith("/register") &&
            window.location.pathname !== "/")
        ) {
          if (expired || !window.location.pathname.startsWith("/login")) {
            window.location.assign(targetUrl);
          }
        }
      } catch {
        if (expired || !window.location.pathname.startsWith("/login")) {
          window.location.assign(targetUrl);
        }
      } finally {
        setTimeout(() => {
          loggingOutRef.current = false;
        }, 1000);
      }
    },
    [broadcast, clearLocalAuthState, clerkSignedIn, clerkSignOut]
  );

  // Register BroadcastChannel for cross-tab sync
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return undefined;

    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const msg = event?.data;
      if (!msg?.type) return;

      if (msg.type === "LOGOUT") {
        performLogout({ expired: Boolean(msg.expired), fromBroadcast: true });
      } else if (msg.type === "ADMIN_ACTIVITY") {
        const ts = Number(msg.ts) || Date.now();
        if (ts > lastActiveAtRef.current) {
          lastActiveAtRef.current = ts;
        }
        setIdleWarningOpen(false);
        setIdleSecondsLeft(60);
      } else if (msg.type === "TOKEN_REFRESHED" || msg.type === "SESSION_EXTENDED") {
        if (msg.accessToken) {
          setAccessToken(msg.accessToken);
        }
        lastActiveAtRef.current = Date.now();
        setIdleWarningOpen(false);
        setIdleSecondsLeft(60);
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [performLogout]);

  // Wire single-flight refresh handler & auth failure handler into Axios client
  const refreshSessionToken = useCallback(
    async ({ extendActivity = true } = {}) => {
      const response = await api.post("/auth/refresh", { extendActivity });
      const data = response.data || {};
      if (data.authenticated === false) {
        clearLocalAuthState();
        return null;
      }

      if (data.accessToken) {
        setAccessToken(data.accessToken);
        broadcast("TOKEN_REFRESHED", { accessToken: data.accessToken });
      }
      if (data.user) {
        setUser(data.user);
        setIsOnboarded(Boolean(data.isOnboarded ?? data.user.isOnboarded));
      }
      if (data.session) {
        setSessionMeta(data.session);
      }
      setStatus("authenticated");
      if (extendActivity) {
        lastActiveAtRef.current = Date.now();
        setIdleWarningOpen(false);
        setIdleSecondsLeft(60);
      }
      return data.accessToken;
    },
    [broadcast, clearLocalAuthState]
  );

  useEffect(() => {
    setRefreshHandler(() => refreshSessionToken({ extendActivity: true }));
    setAuthFailureHandler(() => {
      performLogout({ expired: true });
    });
    return () => {
      setRefreshHandler(null);
      setAuthFailureHandler(null);
    };
  }, [refreshSessionToken, performLogout]);

  // Restore an app session only after Clerk confirms the identity session.
  useEffect(() => {
    if (!clerkLoaded || bootedRef.current) return;
    bootedRef.current = true;

    if (readSignedOutFlag() || !clerkSignedIn) {
      setStatus("unauthenticated");
      return;
    }

    let cancelled = false;
    const hydrate = async () => {
      try {
        const res = await api.post("/auth/refresh", { extendActivity: true });
        if (cancelled) return;
        applyAuthenticatedPayload(res.data, { emitRefresh: false });
      } catch {
        // Silent refresh failed — we'll check Clerk session exchange once Clerk loads
        if (!cancelled) {
          setStatus((prev) => (prev === "loading" ? "checking_clerk" : prev));
        }
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [applyAuthenticatedPayload, clerkLoaded, clerkSignedIn]);

  // Exchange Clerk session ONLY when the user has not explicitly signed out
  // (or when they actively complete a new sign-in on /login or /register)
  useEffect(() => {
    if (!clerkLoaded) return;

    const wasSignedIn = prevClerkSignedInRef.current;
    prevClerkSignedInRef.current = clerkSignedIn;
    const clerkJustSignedIn = wasSignedIn === false && clerkSignedIn === true;
    const clerkJustSignedOut = wasSignedIn === true && clerkSignedIn === false;
    const onAuthCallback =
      window.location.pathname.startsWith("/login/sso-callback") ||
      window.location.pathname.startsWith("/register/sso-callback");

    if (clerkJustSignedOut && status === "authenticated" && !loggingOutRef.current) {
      performLogout({ expired: false, redirectTo: "/login" });
      return;
    }

    if (clerkJustSignedIn || onAuthCallback) {
      writeSignedOutFlag(false);
    }

    if (status !== "checking_clerk" && status !== "unauthenticated") return;
    if (loggingOutRef.current) return;

    if (!clerkSignedIn) {
      // Once Clerk confirms signed out, clear guard so a future login proceeds normally
      if (readSignedOutFlag()) {
        writeSignedOutFlag(false);
      }
      if (status === "checking_clerk") {
        setStatus("unauthenticated");
      }
      return;
    }

    // Never silently re-login if the user explicitly signed out
    if (readSignedOutFlag()) {
      if (status === "checking_clerk") {
        setStatus("unauthenticated");
      }
      return;
    }

    const exchangeKey = clerkSessionId || "clerk-active";
    if (clerkExchangedForRef.current === exchangeKey) {
      if (status === "checking_clerk") {
        setStatus("unauthenticated");
      }
      return;
    }
    clerkExchangedForRef.current = exchangeKey;

    let cancelled = false;
    const exchangeClerkSession = async () => {
      try {
        const clerkToken = await getToken();
        if (!clerkToken) {
          if (!cancelled) setStatus("unauthenticated");
          return;
        }
        const res = await api.post(
          "/auth/session",
          {},
          {
            headers: {
              Authorization: `Bearer ${clerkToken}`,
              "X-Skip-App-Token": "1"
            }
          }
        );
        if (cancelled) return;
        applyAuthenticatedPayload(res.data, { emitRefresh: true });
      } catch {
        if (!cancelled) setStatus("unauthenticated");
      }
    };

    exchangeClerkSession();
    return () => {
      cancelled = true;
    };
  }, [status, clerkLoaded, clerkSignedIn, clerkSessionId, getToken, applyAuthenticatedPayload, performLogout]);

  // Admin-only 20-minute idle tracker (with 60s countdown modal at minute 19)
  // Riders deliberately have NO idle timer and stay logged in persistently.
  const recordAdminActivity = useCallback(() => {
    if (status !== "authenticated" || !isAdmin) return;
    const now = Date.now();
    const elapsed = now - lastActiveAtRef.current;

    // Do not auto-dismiss the warning modal on stray mousemove — only via Stay Signed In or API/click
    if (elapsed >= ADMIN_WARNING_AT_MS) {
      return;
    }

    lastActiveAtRef.current = now;

    if (now - lastActivityBroadcastRef.current >= ADMIN_ACTIVITY_BROADCAST_THROTTLE_MS) {
      lastActivityBroadcastRef.current = now;
      broadcast("ADMIN_ACTIVITY");
    }

    if (now - lastServerPingRef.current >= ADMIN_SERVER_PING_THROTTLE_MS && getAccessToken()) {
      lastServerPingRef.current = now;
      api.post("/auth/ping").catch(() => {});
    }
  }, [status, isAdmin, broadcast]);

  useEffect(() => {
    if (status === "authenticated" && isAdmin) {
      setActivityHandler(recordAdminActivity);
      return () => setActivityHandler(null);
    }
    setActivityHandler(null);
    return undefined;
  }, [status, isAdmin, recordAdminActivity]);

  useEffect(() => {
    if (status !== "authenticated" || !isAdmin) {
      setIdleWarningOpen(false);
      return undefined;
    }

    lastActiveAtRef.current = Date.now();

    const evaluateIdle = () => {
      const now = Date.now();
      const elapsed = now - lastActiveAtRef.current;

      if (elapsed >= ADMIN_IDLE_TIMEOUT_MS) {
        setIdleWarningOpen(false);
        setIdleSecondsLeft(0);
        performLogout({ expired: true });
        return;
      }

      if (elapsed >= ADMIN_WARNING_AT_MS) {
        const remaining = Math.ceil((ADMIN_IDLE_TIMEOUT_MS - elapsed) / 1000);
        setIdleWarningOpen(true);
        setIdleSecondsLeft(Math.max(1, remaining));
      } else {
        setIdleWarningOpen(false);
        setIdleSecondsLeft(60);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        evaluateIdle();
      }
    };

    const activityEvents = ["mousemove", "keydown", "click"];
    activityEvents.forEach((evt) => {
      window.addEventListener(evt, recordAdminActivity, { passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibility);

    const intervalId = window.setInterval(evaluateIdle, IDLE_CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, recordAdminActivity);
      });
    };
  }, [status, isAdmin, recordAdminActivity, performLogout]);

  const handleStaySignedIn = useCallback(async () => {
    setExtendingSession(true);
    try {
      const newToken = await refreshSessionToken({ extendActivity: true });
      if (!newToken) return;
      broadcast("SESSION_EXTENDED", { accessToken: newToken });
      lastActiveAtRef.current = Date.now();
      setIdleWarningOpen(false);
      setIdleSecondsLeft(60);
    } catch {
      performLogout({ expired: true });
    } finally {
      setExtendingSession(false);
    }
  }, [refreshSessionToken, broadcast, performLogout]);

  const refreshProfile = useCallback(async () => {
    if (status !== "authenticated") return;
    setProfileLoading(true);
    try {
      const res = await api.get("/auth/me");
      const { user: mongoUser, isOnboarded: onboarded } = res.data || {};
      if (mongoUser) {
        setUser(mongoUser);
        setIsOnboarded(Boolean(onboarded));
      }
    } catch {
      // Errors handled by Axios 401 interceptor
    } finally {
      setProfileLoading(false);
    }
  }, [status]);

  const handleSignOut = useCallback(
    async () => performLogout({ expired: false, redirectTo: "/login" }),
    [performLogout]
  );

  // Treat 'checking_clerk' as loading to prevent login flicker
  const effectiveStatus = status === "checking_clerk" ? "loading" : status;

  const value = {
    clerkUser,
    user,
    status: effectiveStatus,
    sessionMeta,
    isLoaded: effectiveStatus !== "loading",
    isSignedIn,
    isOnboarded,
    isAdmin,
    profileLoading,
    refreshProfile,
    getToken: async () => getAccessToken() || getToken(),
    signOut: handleSignOut,
    idleWarningOpen,
    idleSecondsLeft,
    extendingSession,
    staySignedIn: handleStaySignedIn,
    logoutNow: handleSignOut
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
