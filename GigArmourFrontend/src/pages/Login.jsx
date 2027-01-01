import { useEffect } from "react";
import { SignIn } from "@clerk/react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock } from "lucide-react";

import { useAuth } from "../context/AuthContext";
import BrandLogo from "../components/BrandLogo";
import ThemeToggle from "../components/ThemeToggle";
import { useTheme } from "../context/ThemeContext";
import usePolicyMeta from "../hooks/usePolicyMeta";

const getSafeRedirect = (rawRedirect) => {
  if (!rawRedirect || typeof rawRedirect !== "string") return null;
  if (!rawRedirect.startsWith("/") || rawRedirect.startsWith("//")) return null;
  if (rawRedirect.startsWith("/login") || rawRedirect.startsWith("/register")) return null;
  return rawRedirect;
};

const Login = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { status, isAdmin, isOnboarded } = useAuth();
  const { isDark } = useTheme();
  const { meta, error: metaError, retry: retryMeta } = usePolicyMeta();
  const redirectTarget = getSafeRedirect(searchParams.get("redirect"));
  const reason = searchParams.get("reason");
  const sessionExpiredMessage =
    reason === "expired" || reason === "session_expired"
      ? "Your session expired for security. Sign in to continue where you left off."
      : reason === "browser_closed"
        ? "Your session expired when the browser was closed. Please sign in again."
        : null;
  const platforms = meta?.platforms || [];

  useEffect(() => {
    if (status !== "authenticated") return;
    if (redirectTarget) {
      navigate(redirectTarget, { replace: true });
      return;
    }
    if (isAdmin) {
      navigate("/admin", { replace: true });
    } else if (isOnboarded) {
      navigate("/dashboard", { replace: true });
    } else {
      navigate("/onboarding", { replace: true });
    }
  }, [status, isAdmin, isOnboarded, redirectTarget, navigate]);

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="card-dark hidden flex-col justify-between rounded-none border-0 p-10 lg:flex xl:p-14">
        <Link to="/" className="relative z-10 inline-flex items-center">
          <BrandLogo size="h-10 w-10" textClass="text-xl text-white" />
        </Link>

        <div className="relative z-10 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#fb923c]">
            Welcome Back
          </p>
          <h1 className="font-display mt-3 text-4xl font-bold leading-tight text-white">
            Your earnings shield is always on watch.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            Track weekly cover, live triggers, and payouts.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-zinc-200">
            {[
              "Real-time Tomorrow.io disruption monitoring",
              "Instant claim tracking & transparent timelines",
              platforms.length > 0
                ? `Supporting ${platforms.join(", ")}`
                : "Manual UPI or bank payouts after admin approval"
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#fb923c]" />
                {item}
              </li>
            ))}
          </ul>
          {metaError && (
            <button type="button" onClick={retryMeta} className="mt-2 text-xs underline">
              Couldn’t load supported platforms. Retry
            </button>
          )}
        </div>

        <p className="relative z-10 text-xs text-zinc-400">
          © {new Date().getFullYear()} GigArmour · Built by Manikant
        </p>
      </aside>

      <div className="relative flex flex-col items-center justify-center px-5 py-10">
        <div className="absolute right-5 top-5">
          <ThemeToggle />
        </div>
        <Link to="/" className="mb-8 inline-flex items-center lg:hidden">
          <BrandLogo size="h-9 w-9" textClass="text-lg text-zinc-950 dark:text-white" />
        </Link>
        {status === "authenticated" ? (
          <div className="flex flex-col items-center gap-3 text-sm text-zinc-500 dark:text-zinc-400">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#ea580c] border-t-transparent" />
            <span>Redirecting to your dashboard...</span>
          </div>
        ) : (
        <div className="w-full max-w-md space-y-4">
          {sessionExpiredMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-xs font-medium text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
              <span>{sessionExpiredMessage}</span>
            </div>
          )}
          <SignIn
            routing="path"
            path="/login"
            signUpUrl="/register"
            fallbackRedirectUrl={redirectTarget || "/dashboard"}
            appearance={{
              variables: {
                colorPrimary: "#ea580c",
                colorText: isDark ? "#FAFAFA" : "#18181b",
                colorTextSecondary: isDark ? "#A1A1AA" : "#71717a",
                colorBackground: isDark ? "#111114" : "#ffffff",
                colorInputBackground: isDark ? "#09090b" : "#ffffff",
                colorInputText: isDark ? "#FAFAFA" : "#18181b",
                borderRadius: "16px",
                fontFamily: "Inter, system-ui, sans-serif"
              },
              elements: {
                cardBox: "shadow-none",
                card: isDark
                  ? "border border-white/10 rounded-2xl bg-[#111114] shadow-[0_24px_70px_-38px_rgba(0,0,0,0.9)]"
                  : "border border-zinc-200 rounded-2xl shadow-[0_16px_40px_-24px_rgba(24,24,27,0.35)]",
                headerTitle: "font-bold",
                formButtonPrimary: isDark ? "bg-[#f97316] hover:bg-[#ea580c] text-white" : "bg-[#ea580c] hover:bg-[#c2410c]",
                footerActionLink: isDark ? "text-orange-300" : "text-[#c2410c]",
                socialButtonsBlockButton: isDark ? "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]" : "border-zinc-300"
              }
            }}
          />
        </div>
        )}
      </div>
    </div>
  );
};

export default Login;
