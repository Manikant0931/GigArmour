import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/react";
import toast from "react-hot-toast";

import api, { setAuthTokenGetter, setSessionExpiredHandler } from "../api/axios";

const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const CHECK_INTERVAL_MS = 10 * 1000; // Check every 10s
const LOCAL_TOUCH_THROTTLE_MS = 10 * 1000; // Write localStorage at most every 10s
const SERVER_HEARTBEAT_INTERVAL_MS = 60 * 1000; // Sync activity to backend at most every 60s

const SESSION_ID_KEY = "gigarmour_session_id";
const LAST_ACTIVE_KEY = "gigarmour_last_active_at";
const HIDDEN_AT_KEY = "gigarmour_hidden_at";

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

const clearSessionStorageKeys = () => {
  writeValue(SESSION_ID_KEY, null);
  writeValue(LAST_ACTIVE_KEY, null);
  writeValue(HIDDEN_AT_KEY, null);
};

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
  const lastLocalTouchRef = useRef(0);
  const lastServerHeartbeatRef = useRef(0);

  useEffect(() => {
    setAuthTokenGetter(async () => getToken());
  }, [getToken]);

  const expireSession = useCallback(async () => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    clearSessionStorageKeys();
    trackedSessionRef.current = null;
    setUser(null);
    setIsOnboarded(false);
    setIsAdmin(false);

    toast.error("Session expired after 5 minutes away. Please sign in again.", {
      id: "session-expired",
      duration: 5000
    });

    try {
      await signOut({ redirectUrl: "/login?reason=session_expired" });
    } catch {
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign("/login?reason=session_expired");
      }
    } finally {
      setTimeout(() => {
        expiringRef.current = false;
      }, 2000);
    }
  }, [signOut]);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (isSignedIn) {
        expireSession();
      }
    });
    return () => setSessionExpiredHandler(null);
  }, [isSignedIn, expireSession]);

  // Enforce 5-minute continuous absence / inactivity timeout for all users (riders & admins)
  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      if (isLoaded && !isSignedIn) {
        clearSessionStorageKeys();
      }
      return undefined;
    }

    const activeSessionKey = sessionId || "clerk-session";
    const storedSessionKey = (() => {
      try {
        return localStorage.getItem(SESSION_ID_KEY);
      } catch {
        return null;
      }
    })();

    const now = Date.now();
    if (storedSessionKey === activeSessionKey) {
      const lastActive = readNumber(LAST_ACTIVE_KEY);
      const hiddenAt = readNumber(HIDDEN_AT_KEY);
      if (
        (hiddenAt && now - hiddenAt >= IDLE_TIMEOUT_MS) ||
        (lastActive && now - lastActive >= IDLE_TIMEOUT_MS)
      ) {
        expireSession();
        return undefined;
      }
    } else {
      // Fresh login session — initialize clean activity markers
      writeValue(SESSION_ID_KEY, activeSessionKey);
      writeValue(LAST_ACTIVE_KEY, now);
      writeValue(HIDDEN_AT_KEY, document.hidden ? now : null);
      lastLocalTouchRef.current = now;
      lastServerHeartbeatRef.current = now;
    }

    const checkExpiry = () => {
      const ts = Date.now();
      const lastActive = readNumber(LAST_ACTIVE_KEY);
      const hiddenAt = readNumber(HIDDEN_AT_KEY);
      if (
        (hiddenAt && ts - hiddenAt >= IDLE_TIMEOUT_MS) ||
        (lastActive && ts - lastActive >= IDLE_TIMEOUT_MS)
      ) {
        expireSession();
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
          recordActivity(true);
        }
      }
    };

    const handlePageHide = () => {
      writeValue(HIDDEN_AT_KEY, Date.now());
    };

    const handleStorage = (event) => {
      if (event.key === SESSION_ID_KEY && event.newValue === null && isSignedIn) {
        // Another tab signed out or expired
        expireSession();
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
    window.addEventListener("storage", handleStorage);

    const intervalId = window.setInterval(checkExpiry, CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("storage", handleStorage);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, onActivity);
      });
    };
  }, [isLoaded, isSignedIn, sessionId, expireSession]);

  const refreshProfile = useCallback(async () => {
    if (!isSignedIn || !isLoaded) {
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
    if (isLoaded && isSignedIn) {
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
