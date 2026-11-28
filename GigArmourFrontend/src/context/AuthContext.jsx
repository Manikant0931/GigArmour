import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/react";
import toast from "react-hot-toast";

import api, { setAuthTokenGetter, setSessionExpiredHandler } from "../api/axios";

const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const CHECK_INTERVAL_MS = 10 * 1000; // Check every 10s
const LOCAL_TOUCH_THROTTLE_MS = 10 * 1000; // Write localStorage at most every 10s
const SERVER_HEARTBEAT_INTERVAL_MS = 60 * 1000; // Sync activity to backend at most every 60s
const TAB_HEARTBEAT_INTERVAL_MS = 3 * 1000; // Track open browser tabs
const TAB_STALE_MS = 10 * 1000; // Consider a tab closed if heartbeat > 10s old

const SESSION_ID_KEY = "gigarmour_session_id";
const LAST_ACTIVE_KEY = "gigarmour_last_active_at";
const HIDDEN_AT_KEY = "gigarmour_hidden_at";
const OPEN_TABS_KEY = "gigarmour_open_tabs";
const TAB_ALIVE_KEY = "gigarmour_tab_alive"; // sessionStorage (cleared on tab/browser close, preserved on F5 refresh)

const readNumber = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const val = raw ? Number(raw) : NaN;
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
};

const writeValue = (key, val) => {
  try {
    if (val == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(val));
  } catch {
    // Ignore storage failures
  }
};

const readOpenTabs = () => {
  try {
    const raw = localStorage.getItem(OPEN_TABS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const writeOpenTabs = (tabs) => {
  try {
    localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(tabs));
  } catch {
    // Ignore storage failures
  }
};

const pruneStaleTabs = (tabs, nowMs) => {
  const fresh = {};
  for (const [id, ts] of Object.entries(tabs)) {
    if (Number.isFinite(Number(ts)) && nowMs - Number(ts) < TAB_STALE_MS) {
      fresh[id] = Number(ts);
    }
  }
  return fresh;
};

const clearSessionStorageKeys = () => {
  writeValue(SESSION_ID_KEY, null);
  writeValue(LAST_ACTIVE_KEY, null);
  writeValue(HIDDEN_AT_KEY, null);
  writeValue(OPEN_TABS_KEY, null);
  try {
    sessionStorage.removeItem(TAB_ALIVE_KEY);
  } catch {
    // Ignore
  }
};

const generateTabId = () =>
  `tab_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const { isLoaded, isSignedIn, sessionId, getToken, signOut } = useClerkAuth();
  const { user: clerkUser } = useUser();

  const [user, setUser] = useState(null);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  const trackedSessionRef = useRef(null);
  const expiringRef = useRef(false);
  const tabIdRef = useRef(generateTabId());
  const lastLocalTouchRef = useRef(0);
  const lastServerHeartbeatRef = useRef(0);

  useEffect(() => {
    setAuthTokenGetter(async () => getToken());
  }, [getToken]);

  const expireSession = useCallback(
    async (reason = "session_expired") => {
      if (expiringRef.current) return;
      expiringRef.current = true;

      // Best-effort revoke current Clerk session ID on the backend
      api.post("/auth/logout").catch(() => {});

      clearSessionStorageKeys();
      trackedSessionRef.current = null;
      setUser(null);
      setIsOnboarded(false);
      setIsAdmin(false);

      const message =
        reason === "browser_closed"
          ? "Your session expired when the browser was closed. Please sign in again."
          : "Session expired after 5 minutes away. Please sign in again.";

      toast.error(message, {
        id: "session-expired",
        duration: 5000
      });

      const redirectUrl = `/login?reason=${encodeURIComponent(reason)}`;
      try {
        await signOut({ redirectUrl });
      } catch {
        if (!window.location.pathname.startsWith("/login")) {
          window.location.assign(redirectUrl);
        }
      } finally {
        setTimeout(() => {
          expiringRef.current = false;
        }, 2000);
      }
    },
    [signOut]
  );

  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (isSignedIn) {
        expireSession("session_expired");
      }
    });
    return () => setSessionExpiredHandler(null);
  }, [isSignedIn, expireSession]);

  // Enforce browser-close expiry AND 5-minute continuous absence / inactivity expiry
  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      if (isLoaded && !isSignedIn) {
        clearSessionStorageKeys();
      }
      return undefined;
    }

    const activeSessionKey = sessionId || "clerk-session";
    const tabId = tabIdRef.current;
    const now = Date.now();

    let storedSessionKey = null;
    let tabAlreadyAlive = false;
    try {
      storedSessionKey = localStorage.getItem(SESSION_ID_KEY);
      tabAlreadyAlive = sessionStorage.getItem(TAB_ALIVE_KEY) === "1";
    } catch {
      storedSessionKey = null;
      tabAlreadyAlive = false;
    }

    const existingOpenTabs = pruneStaleTabs(readOpenTabs(), now);
    const hasAnotherLiveTab = Object.keys(existingOpenTabs).some((id) => id !== tabId);

    if (storedSessionKey === activeSessionKey) {
      // Same Clerk session: check if browser/tab was closed and reopened
      if (!tabAlreadyAlive && !hasAnotherLiveTab) {
        expireSession("browser_closed");
        return undefined;
      }

      // Check 5-minute idle / away timeout
      const lastActive = readNumber(LAST_ACTIVE_KEY);
      const hiddenAt = readNumber(HIDDEN_AT_KEY);
      if (
        (hiddenAt && now - hiddenAt >= IDLE_TIMEOUT_MS) ||
        (lastActive && now - lastActive >= IDLE_TIMEOUT_MS)
      ) {
        expireSession("session_expired");
        return undefined;
      }

      // Clear hidden marker after valid reload / tab return
      if (!document.hidden) {
        writeValue(HIDDEN_AT_KEY, null);
        writeValue(LAST_ACTIVE_KEY, now);
        lastLocalTouchRef.current = now;
      }
    } else {
      // Fresh login session — initialize clean markers
      writeValue(SESSION_ID_KEY, activeSessionKey);
      writeValue(LAST_ACTIVE_KEY, now);
      writeValue(HIDDEN_AT_KEY, document.hidden ? now : null);
      lastLocalTouchRef.current = now;
      lastServerHeartbeatRef.current = now;
    }

    // Mark this tab alive in sessionStorage (survives F5 refresh, cleared on browser/tab close)
    try {
      sessionStorage.setItem(TAB_ALIVE_KEY, "1");
    } catch {
      // Ignore
    }

    const touchOpenTab = () => {
      const ts = Date.now();
      const tabs = pruneStaleTabs(readOpenTabs(), ts);
      tabs[tabId] = ts;
      writeOpenTabs(tabs);
    };

    const removeOpenTab = () => {
      const ts = Date.now();
      const tabs = pruneStaleTabs(readOpenTabs(), ts);
      delete tabs[tabId];
      writeOpenTabs(tabs);
    };

    touchOpenTab();

    const checkExpiry = () => {
      const ts = Date.now();
      const lastActive = readNumber(LAST_ACTIVE_KEY);
      const hiddenAt = readNumber(HIDDEN_AT_KEY);
      if (
        (hiddenAt && ts - hiddenAt >= IDLE_TIMEOUT_MS) ||
        (lastActive && ts - lastActive >= IDLE_TIMEOUT_MS)
      ) {
        expireSession("session_expired");
        return true;
      }
      return false;
    };

    const recordActivity = (forceCheck = false) => {
      if (document.hidden) return;
      if (checkExpiry()) return;
      const ts = Date.now();
      if (forceCheck || ts - lastLocalTouchRef.current >= LOCAL_TOUCH_THROTTLE_MS) {
        lastLocalTouchRef.current = ts;
        writeValue(LAST_ACTIVE_KEY, ts);
        writeValue(HIDDEN_AT_KEY, null);
      }
      if (ts - lastServerHeartbeatRef.current >= SERVER_HEARTBEAT_INTERVAL_MS) {
        lastServerHeartbeatRef.current = ts;
        api.post("/auth/heartbeat").catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        writeValue(HIDDEN_AT_KEY, Date.now());
      } else {
        if (!checkExpiry()) {
          writeValue(HIDDEN_AT_KEY, null);
          touchOpenTab();
          recordActivity(true);
        }
      }
    };

    const handlePageHide = () => {
      writeValue(HIDDEN_AT_KEY, Date.now());
      removeOpenTab();
    };

    const handleStorage = (event) => {
      if (event.key === SESSION_ID_KEY && event.newValue === null && isSignedIn) {
        expireSession("session_expired");
      }
    };

    const onActivity = () => recordActivity(false);
    const activityEvents = [
      "pointerdown",
      "keydown",
      "scroll",
      "touchstart",
      "click",
      "focus"
    ];
    activityEvents.forEach((evt) => {
      window.addEventListener(evt, onActivity, { passive: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);
    window.addEventListener("storage", handleStorage);

    const idleIntervalId = window.setInterval(checkExpiry, CHECK_INTERVAL_MS);
    const tabIntervalId = window.setInterval(touchOpenTab, TAB_HEARTBEAT_INTERVAL_MS);

    return () => {
      window.clearInterval(idleIntervalId);
      window.clearInterval(tabIntervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      window.removeEventListener("storage", handleStorage);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, onActivity);
      });
    };
  }, [isLoaded, isSignedIn, sessionId, expireSession]);

  const refreshProfile = useCallback(async () => {
    if (!isSignedIn || !isLoaded || expiringRef.current) {
      return;
    }

    setProfileLoading(true);
    try {
      const response = await api.get("/auth/me");
      const { user: mongoUser, isOnboarded: onboarded } = response.data || {};
      setUser(mongoUser || null);
      setIsOnboarded(Boolean(onboarded));
      setIsAdmin(mongoUser?.role === "admin");

      const trackingKey = sessionId || mongoUser?.clerkId || "signed-in";
      if (!expiringRef.current && trackedSessionRef.current !== trackingKey) {
        trackedSessionRef.current = trackingKey;
        api.post("/auth/session-event").catch(() => {});
      }
    } catch {
      setUser(null);
      setIsOnboarded(false);
      setIsAdmin(false);
    } finally {
      setProfileLoading(false);
    }
  }, [isSignedIn, isLoaded, sessionId]);

  useEffect(() => {
    if (isLoaded && isSignedIn && !expiringRef.current) {
      refreshProfile();
    } else if (!isSignedIn) {
      trackedSessionRef.current = null;
      setUser(null);
      setIsOnboarded(false);
      setIsAdmin(false);
    }
  }, [isLoaded, isSignedIn, refreshProfile]);

  const handleSignOut = useCallback(
    async (...args) => {
      api.post("/auth/logout").catch(() => {});
      clearSessionStorageKeys();
      trackedSessionRef.current = null;
      return signOut(...args);
    },
    [signOut]
  );

  const value = {
    clerkUser,
    user,
    isLoaded,
    isSignedIn,
    isOnboarded,
    isAdmin,
    profileLoading,
    refreshProfile,
    getToken,
    signOut: handleSignOut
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
