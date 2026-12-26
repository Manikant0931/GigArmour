import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  Activity,
  Bike,
  Briefcase,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  History,
  Mail,
  MapPin,
  Monitor,
  Phone,
  Shield,
  ShieldCheck,
  Wallet,
  X
} from "lucide-react";

import api from "../api/axios";

const formatDateTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

const formatDate = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
};

const formatLabel = (key) =>
  String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const UserDetailDrawer = ({ userId, onClose, onRoleUpdated }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updatingRole, setUpdatingRole] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/users/${userId}`);
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load user dossier");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleToggleRole = async () => {
    if (!data?.user) return;
    const nextRole = data.user.role === "admin" ? "rider" : "admin";
    setUpdatingRole(true);
    try {
      await api.patch(`/payout/admin/users/${data.user._id}/role`, { role: nextRole });
      toast.success(`${data.user.name || data.user.email} is now ${nextRole}`);
      await loadDetail();
      onRoleUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || "Role update failed");
    } finally {
      setUpdatingRole(false);
    }
  };

  const u = data?.user;
  const risk = data?.riskProfile;
  const summary = data?.summary;
  const policies = data?.policies || [];
  const claims = data?.claims || [];
  const loginLogs = data?.loginLogs || [];
  const auditLogs = data?.auditLogs || [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-zinc-950/55 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 flex h-full w-full max-w-3xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#121418]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-3.5">
            {u?.avatarUrl ? (
              <img
                src={u.avatarUrl}
                alt={u.name}
                className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-zinc-300 dark:ring-zinc-700"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-base font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
                {(u?.name || "U").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-zinc-950 dark:text-white">
                  {u?.name || "Loading..."}
                </h2>
                {u && (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                        u.role === "admin"
                          ? "bg-zinc-900 text-white dark:bg-[#ea580c]/20 dark:text-[#fb923c]"
                          : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      }`}
                    >
                      {u.role === "admin" ? (
                        <ShieldCheck className="h-3 w-3" />
                      ) : (
                        <Bike className="h-3 w-3" />
                      )}
                      {u.role}
                    </span>
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        u.isOnboarded
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                      }`}
                    >
                      {u.isOnboarded ? "Onboarded" : "Pending Onboarding"}
                    </span>
                  </>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                {u?.email || "—"} {u?.clerkId ? `· Clerk: ${u.clerkId}` : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {u && (
              <button
                type="button"
                onClick={handleToggleRole}
                disabled={updatingRole}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                {updatingRole ? "Updating..." : `Make ${u.role === "admin" ? "Rider" : "Admin"}`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-40 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-40 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
            </div>
          ) : !u ? (
            <p className="text-sm text-zinc-500">User record not found.</p>
          ) : (
            <>
              {/* Financial & Activity KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <MiniKpi label="Logins" value={u.loginCount || loginLogs.length || 0} />
                <MiniKpi label="Policies" value={summary?.totalPolicies || 0} />
                <MiniKpi label="Premium Paid" value={`₹${summary?.totalPremiumPaid || 0}`} />
                <MiniKpi label="Claims" value={summary?.totalClaims || 0} />
                <MiniKpi label="Paid Out" value={`₹${summary?.totalPaidOut || 0}`} />
              </div>

              {/* Identity & Contact + Login Telemetry */}
              <div className="grid gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                  <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <Mail className="h-3.5 w-3.5" />
                    Identity &amp; Rider Profile
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <InfoRow label="Phone" value={u.phone || "Not set"} icon={Phone} />
                    <InfoRow label="Auth Method" value={u.authProvider || "Clerk"} icon={Shield} />
                    <InfoRow label="Joined" value={formatDateTime(u.createdAt)} icon={Clock} />
                    <InfoRow label="Platform" value={u.platform || "Not set"} icon={Briefcase} />
                    <InfoRow
                      label="City / Pincode"
                      value={u.city ? `${u.city}${u.pincode ? ` · ${u.pincode}` : ""}` : "Not set"}
                      icon={MapPin}
                    />
                    <InfoRow
                      label="Shift Stats"
                      value={
                        u.averageDailyDeliveries || u.workHoursPerDay
                          ? `${u.averageDailyDeliveries || 0} orders/day · ${u.workHoursPerDay || 0} hrs/day`
                          : "Not set"
                      }
                      icon={Activity}
                    />
                    {u.location?.lat != null && u.location?.lon != null && (
                      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                        <span className="text-zinc-500">GPS Coordinates</span>
                        <a
                          href={`https://maps.google.com/?q=${u.location.lat},${u.location.lon}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]"
                        >
                          {Number(u.location.lat).toFixed(4)}, {Number(u.location.lon).toFixed(4)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </dl>
                </section>

                <section className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                  <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <Wallet className="h-3.5 w-3.5" />
                    Payout, Risk &amp; Session
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <InfoRow
                      label="Last Login"
                      value={formatDateTime(u.lastLoginAt || u.clerkLastSignInAt)}
                      icon={Clock}
                    />
                    <InfoRow
                      label="Last Active"
                      value={formatDateTime(u.lastActiveAt)}
                      icon={Activity}
                    />
                    <InfoRow label="Last IP" value={u.lastLoginIp || "—"} icon={Globe} />
                    <InfoRow
                      label="Payout Account"
                      value={
                        u.upiId
                          ? `UPI: ${u.upiId}`
                          : u.bankDetails
                            ? `${u.bankDetails.bankName} (${u.bankDetails.accountNumber || u.bankDetails.accountNumberMasked})`
                            : "Not configured"
                      }
                      icon={CreditCard}
                    />
                    {u.upiId && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(u.upiId);
                            toast.success("UPI ID copied");
                          }}
                          className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                        >
                          <Copy className="h-2.5 w-2.5" />
                          Copy UPI
                        </button>
                      </div>
                    )}
                    {u.bankDetails?.accountNumber && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500">Account No.</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(u.bankDetails.accountNumber);
                            toast.success("Account number copied");
                          }}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]"
                        >
                          {u.bankDetails.accountNumber}
                          <Copy className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    )}
                    {u.bankDetails?.ifscCode && (
                      <InfoRow
                        label="IFSC"
                        value={`${u.bankDetails.ifscCode} (${u.bankDetails.accountHolderName})`}
                      />
                    )}
                    <div className="border-t border-zinc-100 pt-2 dark:border-zinc-800">
                      <InfoRow
                        label="Risk Profile"
                        value={
                          risk
                            ? `${risk.riskScore}/100 (${String(risk.riskTier).toUpperCase()}) · Base ₹${risk.weeklyPremium}/wk`
                            : "Not calculated yet"
                        }
                      />
                    </div>
                  </dl>
                </section>
              </div>

              {/* Login History */}
              <section className="rounded-xl border border-zinc-200 overflow-hidden dark:border-zinc-800">
                <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                    <Monitor className="h-3.5 w-3.5" />
                    Login History ({loginLogs.length})
                  </h3>
                </div>
                {loginLogs.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-zinc-500">
                    No recorded session login events yet.
                  </p>
                ) : (
                  <div className="max-h-52 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-white text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:bg-[#121418]">
                        <tr>
                          <th className="px-4 py-2">When</th>
                          <th className="px-4 py-2">Device / Browser</th>
                          <th className="px-4 py-2">IP</th>
                          <th className="px-4 py-2">Auth</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {loginLogs.map((l) => (
                          <tr key={l._id}>
                            <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                              {formatDateTime(l.createdAt)}
                            </td>
                            <td className="px-4 py-2 text-zinc-800 dark:text-zinc-200">
                              {l.deviceSummary || "Unknown"}
                            </td>
                            <td className="px-4 py-2 font-mono text-[11px] text-zinc-500">
                              {l.ipAddress || "—"}
                            </td>
                            <td className="px-4 py-2 capitalize text-zinc-500">
                              {l.authProvider || "clerk"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Policies & Razorpay Payments */}
              <section className="rounded-xl border border-zinc-200 overflow-hidden dark:border-zinc-800">
                <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Policies &amp; Razorpay Payments ({policies.length})
                  </h3>
                </div>
                {policies.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-zinc-500">No policies purchased yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        <tr>
                          <th className="px-4 py-2">Plan</th>
                          <th className="px-4 py-2">Period</th>
                          <th className="px-4 py-2">Premium</th>
                          <th className="px-4 py-2">Razorpay Payment ID</th>
                          <th className="px-4 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {policies.map((p) => (
                          <tr key={p._id}>
                            <td className="px-4 py-2 font-semibold capitalize text-zinc-900 dark:text-white">
                              {p.plan}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2 text-zinc-600 dark:text-zinc-300">
                              {formatDate(p.weekStartDate)} – {formatDate(p.weekEndDate)}
                            </td>
                            <td className="tabular-nums px-4 py-2 font-semibold text-zinc-950 dark:text-white">
                              ₹{p.premium}
                            </td>
                            <td className="px-4 py-2 font-mono text-[11px] text-zinc-500">
                              {p.razorpayPaymentId || "Legacy / Unlinked"}
                            </td>
                            <td className="px-4 py-2 capitalize text-zinc-700 dark:text-zinc-300">
                              {p.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Claims History */}
              <section className="rounded-xl border border-zinc-200 overflow-hidden dark:border-zinc-800">
                <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                    <FileText className="h-3.5 w-3.5" />
                    Claims History ({claims.length})
                  </h3>
                </div>
                {claims.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-zinc-500">No claims filed by this user.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        <tr>
                          <th className="px-4 py-2">Date</th>
                          <th className="px-4 py-2">Trigger</th>
                          <th className="px-4 py-2">Amount</th>
                          <th className="px-4 py-2">Fraud</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2">UTR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {claims.map((c) => (
                          <tr key={c._id}>
                            <td className="whitespace-nowrap px-4 py-2 text-zinc-600 dark:text-zinc-300">
                              {formatDate(c.createdAt)}
                            </td>
                            <td className="px-4 py-2 font-medium text-zinc-900 dark:text-white">
                              {formatLabel(c.triggerType)}
                            </td>
                            <td className="tabular-nums px-4 py-2 font-semibold text-zinc-950 dark:text-white">
                              ₹{c.claimAmount || 0}
                            </td>
                            <td className="tabular-nums px-4 py-2 font-mono">
                              {c.fraudRiskScore ?? 0}
                            </td>
                            <td className="px-4 py-2 capitalize text-zinc-700 dark:text-zinc-300">
                              {formatLabel(c.status)}
                            </td>
                            <td className="px-4 py-2 font-mono text-[11px] text-zinc-500">
                              {c.utr || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Admin Audit Logs for this user */}
              {auditLogs.length > 0 && (
                <section className="rounded-xl border border-zinc-200 overflow-hidden dark:border-zinc-800">
                  <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                      <History className="h-3.5 w-3.5" />
                      Admin Actions on This User
                    </h3>
                  </div>
                  <div className="divide-y divide-zinc-100 text-xs dark:divide-zinc-800">
                    {auditLogs.map((log) => (
                      <div key={log._id} className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#c2410c] dark:text-[#fb923c]">
                            {log.action}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">
                          {log.note} · by {log.adminName || log.adminEmail}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const MiniKpi = ({ label, value }) => (
  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
      {label}
    </p>
    <p className="tabular-nums mt-1 text-lg font-bold text-zinc-950 dark:text-white">{value}</p>
  </div>
);

const InfoRow = ({ label, value, icon: Icon }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="inline-flex shrink-0 items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
      {Icon && <Icon className="h-3 w-3" />}
      {label}
    </span>
    <span className="truncate text-right font-medium text-zinc-900 dark:text-zinc-100">
      {value}
    </span>
  </div>
);

export default UserDetailDrawer;
