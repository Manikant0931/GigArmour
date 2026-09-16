import { useEffect, useState } from "react";
import { SignIn } from "@clerk/react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";

import api from "../api/axios";
import BrandLogo from "../components/BrandLogo";
import ThemeToggle from "../components/ThemeToggle";

const Login = () => {
  const [platforms, setPlatforms] = useState([]);

  useEffect(() => {
    api
      .get("/policies/meta")
      .then((res) => setPlatforms(res.data?.platforms || []))
      .catch(() => {});
  }, []);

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
          <p className="mt-4 text-sm leading-relaxed text-zinc-300">
            Monitor active weekly coverage, check live weather triggers in your
            delivery city, and track verified claim payouts in one place.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-zinc-200">
            {[
              "Real-time Tomorrow.io disruption monitoring",
              "Instant claim tracking & transparent timelines",
              platforms.length > 0
                ? `Supporting ${platforms.join(", ")}`
                : "Direct Razorpay UPI payouts after approval"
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
          <SignIn
            routing="path"
            path="/login"
            signUpUrl="/register"
            fallbackRedirectUrl="/dashboard"
          />
        </div>
      </div>
    </div>
  );
};

export default Login;
