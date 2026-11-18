import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import { useAuth } from "./context/AuthContext";
import { useTheme } from "./context/ThemeContext";
import ClaimsPage from "./pages/ClaimsPage";
import Dashboard from "./pages/Dashboard";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Onboarding from "./pages/Onboarding";
import PolicyPage from "./pages/PolicyPage";
import Register from "./pages/Register";

const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));

const Loading = () => (
  <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-[#0b0c0e]">
    <div className="h-11 w-11 animate-spin rounded-full border-2 border-zinc-200 border-t-zinc-950 dark:border-white/10 dark:border-t-[#f97316]" />
  </div>
);

const RiderRoute = ({ children }) => {
  const { isLoaded, isSignedIn, isOnboarded, isAdmin, profileLoading } = useAuth();

  if (!isLoaded || (isSignedIn && profileLoading && !isAdmin && !isOnboarded)) {
    return <Loading />;
  }

  if (!isSignedIn) {
    return <Navigate to="/login" replace />;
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
  const { isLoaded, isSignedIn, isAdmin, profileLoading } = useAuth();

  if (!isLoaded || (isSignedIn && profileLoading)) {
    return <Loading />;
  }

  if (!isSignedIn) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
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
              <Suspense fallback={<Loading />}>
                <AdminDashboard />
              </Suspense>
            </AdminRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
