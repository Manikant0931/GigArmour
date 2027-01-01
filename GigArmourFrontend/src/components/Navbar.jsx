import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { LogOut } from "lucide-react";

import { useAuth } from "../context/AuthContext";
import BrandLogo from "./BrandLogo";
import ThemeToggle from "./ThemeToggle";

const navLinkClass = ({ isActive }) =>
  `shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 ${
    isActive
      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
  }`;

const landingSectionLinks = [
  ["how-it-works", "How it works"],
  ["payout-calculator", "Payout calculator"],
  ["live-triggers", "Live triggers"],
  ["fraud-defenses", "Fraud defenses"]
];

const Navbar = () => {
  const { isSignedIn, isAdmin, user, clerkUser, signOut } = useAuth();
  const { pathname } = useLocation();
  const [signingOut, setSigningOut] = useState(false);
  const showLandingLinks = pathname === "/" && !isSignedIn;
  const displayName = user?.name || clerkUser?.fullName || clerkUser?.firstName || "Account";
  const displayEmail =
    user?.email || clerkUser?.primaryEmailAddress?.emailAddress || "";

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur-sm dark:border-white/[0.07] dark:bg-[#09090b]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.025)] dark:backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-6">
        <div className="flex items-center gap-6">
          <NavLink to={isAdmin ? "/admin" : "/"} className="flex shrink-0 items-center">
            <BrandLogo />
          </NavLink>

          {showLandingLinks && (
            <nav
              aria-label="Landing page sections"
              className="hidden items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50/80 p-1 lg:flex dark:border-white/10 dark:bg-white/[0.03]"
            >
              {landingSectionLinks.map(([id, label]) => (
                <a
                  key={id}
                  href={`#${id}`}
                  className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:bg-orange-50 hover:text-orange-800 dark:text-zinc-300 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
                >
                  {label}
                </a>
              ))}
            </nav>
          )}

          {isSignedIn && !isAdmin && (
            <nav className="hidden items-center gap-1 md:flex">
              <NavLink to="/dashboard" className={navLinkClass}>
                Dashboard
              </NavLink>
              <NavLink to="/policy" className={navLinkClass}>
                Plans &amp; Policy
              </NavLink>
              <NavLink to="/claims" className={navLinkClass}>
                Claims
              </NavLink>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />

          {isSignedIn ? (
            <>
              <div className="hidden h-6 w-px bg-zinc-200 dark:bg-zinc-800 sm:block" />
              <div className="hidden text-right leading-tight sm:block">
                <p className="max-w-[160px] truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {displayName}
                </p>
                <p className="max-w-[160px] truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {isAdmin ? "Administrator" : user?.platform || displayEmail}
                </p>
              </div>
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "h-9 w-9 ring-1 ring-zinc-300 dark:ring-zinc-700"
                  }
                }}
              />
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                title="Sign out and close session"
                className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {signingOut ? "Signing out..." : "Sign out"}
                </span>
              </button>
            </>
          ) : (
            <NavLink to="/register" className="btn-primary px-4 py-2 text-sm">
              Protect my income
            </NavLink>
          )}
        </div>
      </div>

      {showLandingLinks && (
        <nav
          aria-label="Landing page sections"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-zinc-100 px-4 py-2 lg:hidden dark:border-white/10"
        >
          {landingSectionLinks.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="shrink-0 whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-orange-500/30 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
            >
              {label}
            </a>
          ))}
        </nav>
      )}

      {/* Compact mobile navigation row */}
      {isSignedIn && !isAdmin && (
        <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-zinc-100 px-4 py-2 dark:border-zinc-800 md:hidden">
          <NavLink to="/dashboard" className={navLinkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/policy" className={navLinkClass}>
            Plans &amp; Policy
          </NavLink>
          <NavLink to="/claims" className={navLinkClass}>
            Claims
          </NavLink>
        </nav>
      )}
    </header>
  );
};

export default Navbar;
