import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import { useAuth } from "./context/AuthContext";
import { useTheme } from "./context/ThemeContext";
import AdminIdleModal from "./components/AdminIdleModal";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";

const ClaimsPage = lazy(() => import("./pages/ClaimsPage"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const PolicyPage = lazy(() => import("./pages/PolicyPage"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));

const RouteLoadingShell = () => (
  <div className="min-h-screen bg-zinc-50 px-5 py-6 dark:bg-[#0b0c0e]" aria-busy="true">
    <div className="mx-auto max-w-7xl">
      <div className="h-10 w-full animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="mt-6 h-64 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/60" />
    </div>
  </div>
);

const AuthSkeleton = () => (
  <div className="min-h-screen bg-zinc-50 px-5 py-6 dark:bg-[#0b0c0e]" aria-busy="true">
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex h-12 items-center justify-between">
        <div className="h-8 w-36 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-8 w-28 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/70" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/60" />
    </div>
  </div>
);

const buildRedirectToLogin = (location) => {
  const pathAndQuery = `${location.pathname}${location.search}`;
  return `/login?redirect=${encodeURIComponent(pathAndQuery)}`;
};

const RiderRoute = ({ children }) => {
  const location = useLocation();
  const { status, isOnboarded, isAdmin } = useAuth();

  if (status === "loading") {
    return <AuthSkeleton />;
  }

  if (status !== "authenticated") {
    return <Navigate to={buildRedirectToLogin(location)} replace />;
  }

  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  if (!isOnboarded) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
};

const AdminRoute = ({ children }) => {
  const location = useLocation();
  const { status, isAdmin } = useAuth();

  if (status === "loading") {
    return <AuthSkeleton />;
  }

  if (status !== "authenticated") {
    return <Navigate to={buildRedirectToLogin(location)} replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

const AppShell = () => {
  const {
    isAdmin,
    status,
    idleWarningOpen,
    idleSecondsLeft,
    extendingSession,
    staySignedIn,
    logoutNow
  } = useAuth();

  return (
    <>
      <Suspense fallback={<RouteLoadingShell />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login/*" element={<Login />} />
          <Route path="/register/*" element={<Register />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route
            path="/dashboard"
            element={
              <RiderRoute>
                <Dashboard />
              </RiderRoute>
            }
          />
          <Route
            path="/policy"
            element={
              <RiderRoute>
                <PolicyPage />
              </RiderRoute>
            }
          />
          <Route
            path="/claims"
            element={
              <RiderRoute>
                <ClaimsPage />
              </RiderRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <AdminRoute>
                <AdminDashboard />
              </AdminRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      {status === "authenticated" && isAdmin && (
        <AdminIdleModal
          open={idleWarningOpen}
          secondsLeft={idleSecondsLeft}
          extending={extendingSession}
          onStaySignedIn={staySignedIn}
          onLogout={logoutNow}
        />
      )}
    </>
  );
};

const App = () => {
  const { isDark } = useTheme();

  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          style: isDark
            ? {
                background: "#0f172a",
                color: "#f1f5f9",
                border: "1px solid rgba(255,255,255,0.12)"
              }
            : {
                background: "#ffffff",
                color: "#0f172a",
                border: "1px solid rgba(15,23,42,0.08)"
              }
        }}
      />
      <AppShell />
    </BrowserRouter>
  );
};

export default App;
