import { SignUp } from "@clerk/react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";

import BrandLogo from "../components/BrandLogo";
import ThemeToggle from "../components/ThemeToggle";
import { useTheme } from "../context/ThemeContext";
import usePolicyMeta from "../hooks/usePolicyMeta";

const Register = () => {
  const { isDark } = useTheme();
  const { meta, error: metaError, retry: retryMeta } = usePolicyMeta();
  const platforms = meta?.platforms || [];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="card-dark hidden flex-col justify-between rounded-none border-0 p-10 lg:flex xl:p-14">
        <Link to="/" className="relative z-10 inline-flex items-center">
          <BrandLogo size="h-10 w-10" textClass="text-xl text-white" />
        </Link>

        <div className="relative z-10 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#fb923c]">
            Get Insured Fast
          </p>
          <h1 className="font-display mt-3 text-4xl font-bold leading-tight text-white">
            Protect every shift against bad weather.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            Weekly weather cover for {platforms.length > 0 ? platforms.join(", ") : "delivery"} riders.
          </p>
          {metaError && (
            <button type="button" onClick={retryMeta} className="mt-2 text-xs underline">
              Couldn’t load supported platforms. Retry
            </button>
          )}
          <ul className="mt-8 space-y-3 text-sm text-zinc-200">
            {[
              "Personalized weekly premium from your city risk",
              "Automatic weather & AQI trigger detection",
              "No paperwork claims — verified automatically"
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#fb923c]" />
                {item}
              </li>
            ))}
          </ul>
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
        <div className="w-full max-w-md">
          <SignUp
            routing="path"
            path="/register"
            signInUrl="/login"
            fallbackRedirectUrl="/onboarding"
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
      </div>
    </div>
  );
};

export default Register;
