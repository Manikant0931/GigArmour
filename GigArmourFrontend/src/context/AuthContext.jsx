import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/react";

import api from "../api/axios";
import { setAuthTokenGetter } from "../api/axios";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const { isLoaded, isSignedIn, getToken, signOut } = useClerkAuth();
  const { user: clerkUser } = useUser();

  const [user, setUser] = useState(null);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  // Wire Clerk's getToken into the axios interceptor so every API request
  // carries a fresh Clerk session JWT as a Bearer token.
  useEffect(() => {
    setAuthTokenGetter(async () => getToken());
  }, [getToken]);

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
    } catch {
      setUser(null);
      setIsOnboarded(false);
      setIsAdmin(false);
    } finally {
      setProfileLoading(false);
    }
  }, [isSignedIn, isLoaded]);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      refreshProfile();
    } else if (!isSignedIn) {
      setUser(null);
      setIsOnboarded(false);
      setIsAdmin(false);
    }
  }, [isLoaded, isSignedIn, refreshProfile]);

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
    signOut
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
