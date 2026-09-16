import { NavLink } from "react-router-dom";
import { UserButton } from "@clerk/react";

import { useAuth } from "../context/AuthContext";
import BrandLogo from "./BrandLogo";
import ThemeToggle from "./ThemeToggle";

const navLinkClass = ({ isActive }) =>
  `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 ${
    isActive
      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
  }`;

const Navbar = () => {
  const { isSignedIn, isAdmin, user, clerkUser } = useAuth();
  const displayName = user?.name || clerkUser?.fullName || clerkUser?.firstName || "Account";
  const displayEmail =
    user?.email || clerkUser?.primaryEmailAddress?.emailAddress || "";

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-[#0b0c0e]/95">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-6">
        <div className="flex items-center gap-6">
          <NavLink to="/" className="flex shrink-0 items-center">
            <BrandLogo />
          </NavLink>

          {isSignedIn && (
            <nav className="hidden items-center gap-1 md:flex">
              <NavLink to="/dashboard" className={navLinkClass}>
                Dashboard
              </NavLink>
              <NavLink to="/policy" className={navLinkClass}>
                Policy
              </NavLink>
              <NavLink to="/claims" className={navLinkClass}>
                Claims
              </NavLink>
              {isAdmin && (
                <NavLink to="/admin" className={navLinkClass}>
                  Admin
                </NavLink>
              )}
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
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={displayName}
                  className="h-9 w-9 rounded-full object-cover ring-1 ring-zinc-300 dark:ring-zinc-700"
                />
              ) : null}
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: user?.avatarUrl
                      ? "h-7 w-7 opacity-80 hover:opacity-100"
                      : "h-9 w-9 ring-1 ring-zinc-300 dark:ring-zinc-700"
                  }
                }}
              />
            </>
          ) : (
            <div className="flex items-center gap-2">
              <NavLink
                to="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Sign in
              </NavLink>
              <NavLink to="/register" className="btn-primary py-2">
                Get started
              </NavLink>
            </div>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      {isSignedIn && (
        <nav className="flex items-center gap-1 overflow-x-auto border-t border-zinc-100 px-4 py-2 dark:border-zinc-800 md:hidden">
          <NavLink to="/dashboard" className={navLinkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/policy" className={navLinkClass}>
            Policy
          </NavLink>
          <NavLink to="/claims" className={navLinkClass}>
            Claims
          </NavLink>
          {isAdmin && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </nav>
      )}
    </header>
  );
};

export default Navbar;
