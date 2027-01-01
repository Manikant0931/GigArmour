import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bike,
  CheckCircle2,
  CheckSquare,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileText,
  History,
  LogIn,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
  Zap
} from "lucide-react";

import api from "../api/axios";
import { useTheme } from "../context/ThemeContext";
import Navbar from "../components/Navbar";
import ClaimDetailDrawer from "../components/ClaimDetailDrawer";
import UserDetailDrawer from "../components/UserDetailDrawer";
import usePolicyMeta from "../hooks/usePolicyMeta";

const TriggerSimulator = lazy(() => import("../components/TriggerSimulator"));

const PIE_COLORS = ["#ea580c", "#18181b", "#71717a", "#f97316", "#a1a1aa"];

const statusLabels = {
  approved: "Approved",
  pending_approval: "Pending",
  under_review: "Review",
  provisional: "Provisional",
  held: "Held",
  rejected: "Rejected",
  paid: "Paid",
  pending: "Pending"
};

const statusBadges = {
  approved: "bg-orange-50 text-[#c2410c] border-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:border-orange-500/30",
  pending_approval: "bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700",
  under_review: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  provisional: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  held: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  rejected: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  paid: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  pending: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
};

const formatLabel = (key) =>
  String(key || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const formatDateTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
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

const downloadCsv = (filename, headers, rows) => {
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const UserAvatar = ({ name, avatarUrl }) => {
  const [imgFailed, setImgFailed] = useState(false);
  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name || "User"}
        onError={() => setImgFailed(true)}
        className="h-8 w-8 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
      {(name || "U").slice(0, 1).toUpperCase()}
    </div>
  );
};

const AdminDashboard = () => {
  const { isDark } = useTheme();
  const { meta, loading: metaLoading, error: metaError, retry: retryMeta } = usePolicyMeta();
  const [searchParams, setSearchParams] = useSearchParams();
  const readParam = (key, fallback) => searchParams.get(key) ?? fallback;
  const readPageParam = (key) => Math.max(1, parseInt(searchParams.get(key) || "1", 10) || 1);

  const [activeTab, setActiveTab] = useState(() => readParam("tab", "analytics"));
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const triggerMap = meta?.triggers || {};
  const platforms = meta?.platforms || [];
  const [refreshing, setRefreshing] = useState(false);

  // Claims tab state
  const [claims, setClaims] = useState([]);
  const [claimsPagination, setClaimsPagination] = useState(() => ({
    page: readPageParam("c_page"),
    limit: 15,
    total: 0,
    totalPages: 0
  }));
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState(null);
  const [filters, setFilters] = useState(() => ({
    search: readParam("c_q", ""),
    status: readParam("c_status", "all"),
    triggerType: readParam("c_trigger", "all"),
    city: readParam("c_city", ""),
    riskBand: readParam("c_risk", "all"),
    appealedOnly: readParam("c_appealed", ""),
    sortBy: readParam("c_sort", "newest")
  }));
  const [actionLoading, setActionLoading] = useState(new Set());
  const [selectedClaimIds, setSelectedClaimIds] = useState(new Set());
  const [bulkNote, setBulkNote] = useState("");
  const [inspectClaimId, setInspectClaimId] = useState(null);

  // Users tab state
  const [users, setUsers] = useState([]);
  const [usersPagination, setUsersPagination] = useState(() => ({
    page: readPageParam("u_page"),
    limit: 25,
    total: 0,
    totalPages: 0
  }));
  const [usersLoading, setUsersLoading] = useState(false);
  const [userFilters, setUserFilters] = useState(() => ({
    search: readParam("u_q", ""),
    role: readParam("u_role", "all"),
    onboarding: readParam("u_onboard", "all"),
    platform: readParam("u_platform", "all"),
    city: readParam("u_city", ""),
    hasActivePolicy: readParam("u_policy", "all"),
    sortBy: readParam("u_sort", "last_login")
  }));
  const [inspectUserId, setInspectUserId] = useState(null);

  // Logins tab state
  const [loginLogs, setLoginLogs] = useState([]);
  const [loginPagination, setLoginPagination] = useState(() => ({
    page: readPageParam("l_page"),
    limit: 30,
    total: 0,
    totalPages: 0
  }));
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginFilters, setLoginFilters] = useState(() => ({
    search: readParam("l_q", ""),
    role: readParam("l_role", "all")
  }));

  // Policies & Razorpay Payments tab state
  const [policies, setPolicies] = useState([]);
  const [policySummary, setPolicySummary] = useState(null);
  const [policiesPagination, setPoliciesPagination] = useState(() => ({
    page: readPageParam("p_page"),
    limit: 25,
    total: 0,
    totalPages: 0
  }));
  const [policiesLoading, setPoliciesLoading] = useState(false);
  const [policyActionId, setPolicyActionId] = useState(null);
  const [policyRejectReasons, setPolicyRejectReasons] = useState({});
  const [policyFilters, setPolicyFilters] = useState(() => ({
    search: readParam("p_q", ""),
    plan: readParam("p_plan", "all"),
    status: readParam("p_status", "all")
  }));

  // Audit logs tab state
  const [auditLogs, setAuditLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Sync tab, filters, and pagination to URL search params so F5 preserves the exact view
  useEffect(() => {
    const next = new URLSearchParams();
    if (activeTab && activeTab !== "analytics") next.set("tab", activeTab);
    if (filters.search) next.set("c_q", filters.search);
    if (filters.status !== "all") next.set("c_status", filters.status);
    if (filters.triggerType !== "all") next.set("c_trigger", filters.triggerType);
    if (filters.city) next.set("c_city", filters.city);
    if (filters.riskBand !== "all") next.set("c_risk", filters.riskBand);
    if (filters.appealedOnly) next.set("c_appealed", filters.appealedOnly);
    if (filters.sortBy !== "newest") next.set("c_sort", filters.sortBy);
    if (claimsPagination.page > 1) next.set("c_page", String(claimsPagination.page));

    if (userFilters.search) next.set("u_q", userFilters.search);
    if (userFilters.role !== "all") next.set("u_role", userFilters.role);
    if (userFilters.onboarding !== "all") next.set("u_onboard", userFilters.onboarding);
    if (userFilters.platform !== "all") next.set("u_platform", userFilters.platform);
    if (userFilters.city) next.set("u_city", userFilters.city);
    if (userFilters.hasActivePolicy !== "all") next.set("u_policy", userFilters.hasActivePolicy);
    if (userFilters.sortBy !== "last_login") next.set("u_sort", userFilters.sortBy);
    if (usersPagination.page > 1) next.set("u_page", String(usersPagination.page));

    if (loginFilters.search) next.set("l_q", loginFilters.search);
    if (loginFilters.role !== "all") next.set("l_role", loginFilters.role);
    if (loginPagination.page > 1) next.set("l_page", String(loginPagination.page));

    if (policyFilters.search) next.set("p_q", policyFilters.search);
    if (policyFilters.plan !== "all") next.set("p_plan", policyFilters.plan);
    if (policyFilters.status !== "all") next.set("p_status", policyFilters.status);
    if (policiesPagination.page > 1) next.set("p_page", String(policiesPagination.page));

    const nextStr = next.toString();
    const curStr = searchParams.toString();
    if (nextStr !== curStr) {
      setSearchParams(next, { replace: true });
    }
  }, [
    activeTab,
    filters,
    claimsPagination.page,
    userFilters,
    usersPagination.page,
    loginFilters,
    loginPagination.page,
    policyFilters,
    policiesPagination.page,
    searchParams,
    setSearchParams
  ]);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const ovRes = await api.get("/admin/overview");
      setOverview(ovRes.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Unable to load admin analytics");
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const fetchClaims = useCallback(async () => {
    setClaimsLoading(true);
    setClaimsError(null);
    try {
      const cleanParams = Object.fromEntries(
        Object.entries({
          ...filters,
          page: claimsPagination.page,
          limit: claimsPagination.limit
        }).filter(([, v]) => v !== "" && v !== null && v !== undefined)
      );
      const response = await api.get("/claims/all", { params: cleanParams });
      setClaims(response.data?.claims || []);
      setClaimsPagination((prev) => ({
        ...prev,
        total: response.data?.pagination?.total || 0,
        totalPages: response.data?.pagination?.totalPages || 0
      }));
    } catch (err) {
      setClaimsError(err.response?.data?.message || "Unable to load claims.");
    } finally {
      setClaimsLoading(false);
    }
  }, [filters, claimsPagination.page, claimsPagination.limit]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const params = Object.fromEntries(
        Object.entries({
          ...userFilters,
          page: usersPagination.page,
          limit: usersPagination.limit
        }).filter(([, v]) => v !== "" && v !== null && v !== undefined)
      );
      const res = await api.get("/admin/users", { params });
      setUsers(res.data?.users || []);
      setUsersPagination((prev) => ({
        ...prev,
        total: res.data?.pagination?.total || 0,
        totalPages: res.data?.pagination?.totalPages || 0
      }));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load users");
    } finally {
      setUsersLoading(false);
    }
  }, [userFilters, usersPagination.page, usersPagination.limit]);

  const fetchLogins = useCallback(async () => {
    setLoginLoading(true);
    try {
      const res = await api.get("/admin/logins", {
        params: {
          ...loginFilters,
          page: loginPagination.page,
          limit: loginPagination.limit
        }
      });
      setLoginLogs(res.data?.logs || []);
      setLoginPagination((prev) => ({
        ...prev,
        total: res.data?.pagination?.total || 0,
        totalPages: res.data?.pagination?.totalPages || 0
      }));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load login activity");
    } finally {
      setLoginLoading(false);
    }
  }, [loginFilters, loginPagination.page, loginPagination.limit]);

  const fetchPolicies = useCallback(async () => {
    setPoliciesLoading(true);
    try {
      const res = await api.get("/admin/policies", {
        params: {
          ...policyFilters,
          page: policiesPagination.page,
          limit: policiesPagination.limit
        }
      });
      setPolicies(res.data?.policies || []);
      setPolicySummary(res.data?.summary || null);
      setPoliciesPagination((prev) => ({
        ...prev,
        total: res.data?.pagination?.total || 0,
        totalPages: res.data?.pagination?.totalPages || 0
      }));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load policies ledger");
    } finally {
      setPoliciesLoading(false);
    }
  }, [policyFilters, policiesPagination.page, policiesPagination.limit]);

  const handlePolicyPaymentDecision = async (policyId, decision) => {
    const reason = policyRejectReasons[policyId]?.trim() || "";
    if (decision === "rejected" && reason.length < 5) {
      toast.error("Add a rejection reason (minimum 5 characters)");
      return;
    }
    setPolicyActionId(policyId);
    try {
      const response = await api.patch(`/policies/admin/${policyId}/payment-decision`, {
        decision,
        ...(decision === "rejected" ? { reason } : {})
      });
      toast.success(response.data?.message || `Payment ${decision}`);
      setPolicyRejectReasons((current) => {
        const next = { ...current };
        delete next[policyId];
        return next;
      });
      await Promise.all([fetchPolicies(), fetchOverview()]);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to review policy payment");
    } finally {
      setPolicyActionId(null);
    }
  };

  const fetchAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await api.get("/claims/audit-logs", { params: { limit: 75 } });
      setAuditLogs(res.data?.logs || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load audit logs");
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (activeTab === "users") fetchUsers();
    else if (activeTab === "logins") fetchLogins();
    else if (activeTab === "claims") fetchClaims();
    else if (activeTab === "policies") fetchPolicies();
    else if (activeTab === "audit") fetchAuditLogs();
  }, [activeTab, fetchUsers, fetchLogins, fetchClaims, fetchPolicies, fetchAuditLogs]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchOverview(),
        activeTab === "users" ? fetchUsers() : Promise.resolve(),
        activeTab === "logins" ? fetchLogins() : Promise.resolve(),
        activeTab === "claims" ? fetchClaims() : Promise.resolve(),
        activeTab === "policies" ? fetchPolicies() : Promise.resolve(),
        activeTab === "audit" ? fetchAuditLogs() : Promise.resolve()
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleQuickApprove = async (claim) => {
    setActionLoading((prev) => new Set([...prev, claim._id]));
    try {
      const res = await api.patch(`/claims/${claim._id}/approve-fund`, {
        decision: "approved",
        approvedAmount: claim.claimAmount,
        adminNote: "Approved for manual payout from operations queue"
      });
      toast.success(res.data?.message || "Claim approved");
      await Promise.all([fetchClaims(), fetchOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Approval failed");
    } finally {
      setActionLoading((prev) => {
        const next = new Set(prev);
        next.delete(claim._id);
        return next;
      });
    }
  };

  const handleQuickReject = async (claim) => {
    setActionLoading((prev) => new Set([...prev, claim._id]));
    try {
      await api.patch(`/claims/${claim._id}/approve-fund`, {
        decision: "rejected",
        adminNote: "Rejected during admin queue review"
      });
      toast.success("Claim rejected");
      await Promise.all([fetchClaims(), fetchOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Rejection failed");
    } finally {
      setActionLoading((prev) => {
        const next = new Set(prev);
        next.delete(claim._id);
        return next;
      });
    }
  };

  const eligibleForBulk = useMemo(
    () =>
      claims.filter(
        (c) =>
          c.status === "pending_approval" &&
          c.fraudRiskScore >= 0 &&
          c.fraudRiskScore <= 30
      ),
    [claims]
  );

  const toggleSelectClaim = (claimId) => {
    setSelectedClaimIds((prev) => {
      const next = new Set(prev);
      if (next.has(claimId)) next.delete(claimId);
      else next.add(claimId);
      return next;
    });
  };

  const toggleSelectAllEligible = () => {
    if (selectedClaimIds.size === eligibleForBulk.length && eligibleForBulk.length > 0) {
      setSelectedClaimIds(new Set());
    } else {
      setSelectedClaimIds(new Set(eligibleForBulk.map((c) => c._id)));
    }
  };

  const handleBulkApprove = async () => {
    if (selectedClaimIds.size === 0) return;
    setRefreshing(true);
    try {
      const res = await api.post("/claims/bulk-approve-funds", {
        claimIds: Array.from(selectedClaimIds),
        adminNote: bulkNote.trim() || "Bulk low-risk approval via Admin Console"
      });
      const { approvedCount = 0, failedItems = [] } = res.data || {};
      toast.success(
        failedItems.length > 0
          ? `Approved ${approvedCount}; ${failedItems.length} skipped/failed`
          : `Bulk approved ${approvedCount} claim(s)`
      );
      setSelectedClaimIds(new Set());
      setBulkNote("");
      await Promise.all([fetchClaims(), fetchOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Bulk approval failed");
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === "admin" ? "rider" : "admin";
    try {
      await api.patch(`/admin/users/${targetUser._id}/role`, { role: nextRole });
      toast.success(`${targetUser.name || targetUser.email} is now ${nextRole}`);
      await Promise.all([fetchUsers(), fetchOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Role update failed");
    }
  };

  const handleExportUsersCsv = () => {
    if (users.length === 0) return toast.error("No users to export");
    downloadCsv(
      `gigarmour-users-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Name", "Email", "Phone", "Role", "Onboarded", "Platform", "City", "Pincode",
        "Deliveries/Day", "Work Hrs/Day", "Risk Tier", "Risk Score", "Active Plan",
        "Total Policies", "Premium Paid (INR)", "Total Claims", "Paid Out (INR)",
        "Logins", "Last Login", "Last IP", "Payout Setup"
      ],
      users.map((u) => [
        u.name, u.email, u.phone, u.role, u.isOnboarded ? "Yes" : "No",
        u.platform, u.city, u.pincode, u.averageDailyDeliveries, u.workHoursPerDay,
        u.riskProfile?.riskTier, u.riskProfile?.riskScore, u.activePolicy?.plan || "None",
        u.stats?.totalPolicies, u.stats?.totalPremiumPaid, u.stats?.totalClaims,
        u.stats?.totalPaidOut, u.loginCount, u.lastLoginAt || "", u.lastLoginIp || "",
        u.upiId || u.bankDetails?.accountNumberMasked || "Not set"
      ])
    );
    toast.success("Users directory CSV downloaded");
  };

  const handleExportClaimsCsv = () => {
    if (claims.length === 0) return toast.error("No claims to export");
    downloadCsv(
      `gigarmour-claims-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Claim ID", "Worker", "Email", "City", "Trigger", "Amount (INR)", "Fraud Score", "Status", "Payment Status"],
      claims.map((c) => [
        c._id, c.userId?.name, c.userId?.email, c.userId?.city,
        c.triggerType, c.claimAmount || 0, c.fraudRiskScore ?? 0, c.status, c.paymentStatus
      ])
    );
    toast.success("Claims CSV downloaded");
  };

  const s = overview?.summary || {};
  const b = overview?.breakdowns || {};
  const trend = overview?.trend || [];
  const recentLogins = overview?.recentLogins || [];
  const triggerKeys = Object.keys(triggerMap);
  const getTriggerLabel = (key) => triggerMap[key]?.label || formatLabel(key);

  const tabs = [
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "users", label: "Riders", icon: Users },
    { id: "logins", label: "Logins", icon: LogIn },
    { id: "claims", label: "Claims", icon: FileText, badge: (s.pendingApprovalCount || 0) + (s.underReviewCount || 0) + (s.approvedCount || 0) },
    { id: "policies", label: "Policies", icon: CreditCard },
    { id: "audit", label: "Audit Log", icon: History },
    { id: "simulator", label: "Trigger Simulator", icon: Zap }
  ];

  return (
    <div className={`${isDark ? "precision-shell" : ""} min-h-screen text-zinc-900 dark:text-zinc-100`}>
      <Navbar />
      <main className="mx-auto w-full max-w-7xl space-y-6 px-5 py-8 sm:px-6">
        {metaLoading && (
          <p className="text-sm text-zinc-500">Loading policy metadata…</p>
        )}
        {metaError && (
          <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>Unable to load policy metadata.</span>
            <button type="button" onClick={retryMeta} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div className="animate-command-title">
            <h1 className="text-3xl font-extrabold tracking-tight text-zinc-950 dark:text-white sm:text-4xl lg:text-[2.6rem]">
              <span className="animate-command-accent">Command center</span>
            </h1>
            <div className="animate-command-line mt-2 h-1 w-20 rounded-full bg-gradient-to-r from-[#ea580c] to-[#fb923c]" />
          </div>
          <div className="flex items-center gap-2.5">
            {activeTab === "users" && (
              <button type="button" onClick={handleExportUsersCsv} className="btn-secondary">
                <Download className="h-4 w-4" />
                Export Riders CSV
              </button>
            )}
            {activeTab === "claims" && (
              <button type="button" onClick={handleExportClaimsCsv} className="btn-secondary">
                <Download className="h-4 w-4" />
                Export Claims CSV
              </button>
            )}
            <button type="button" onClick={handleRefresh} disabled={refreshing} className="btn-secondary">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
                  active
                    ? "border-[var(--brand-primary)] text-[var(--brand-primary-hover)]"
                    : "border-transparent text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {tab.badge > 0 && (
                  <span className="rounded-full bg-[#ea580c] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ============ ANALYTICS TAB ============ */}
        {activeTab === "analytics" && (
          overviewLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl bg-white dark:bg-zinc-900" />
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Primary KPI Grid */}
              <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Users"
                  value={s.totalUsers || 0}
                  icon={Users}
                />
                <StatCard
                  label="Logins"
                  value={s.activeLogins24h || 0}
                  icon={Activity}
                />
                <StatCard
                  label="Revenue"
                  value={`₹${s.totalPremiumRevenue || 0}`}
                  icon={Wallet}
                />
                <StatCard
                  label="Paid out"
                  value={`₹${s.totalPaidOut || 0}`}
                  icon={TrendingUp}
                />
                <StatCard
                  label="Policy rate"
                  value={`${s.policyConversionRate || 0}%`}
                  icon={ShieldCheck}
                />
                <StatCard
                  label="Payout setup"
                  value={`${s.payoutSetupRate || 0}%`}
                  icon={CreditCard}
                />
                <StatCard
                  label="Pending"
                  value={s.pendingApprovalCount || 0}
                  icon={CheckSquare}
                />
                <StatCard
                  label="Approval rate"
                  value={`${s.approvalRate || 0}%`}
                  icon={AlertTriangle}
                />
              </section>

              {/* Trend Charts */}
              <section className="grid gap-5 lg:grid-cols-2">
                <ChartCard title="Revenue">
                  {trend.length === 0 ? (
                    <div className="flex h-[260px] items-center justify-center text-xs text-zinc-500">No revenue trend data yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <AreaChart data={trend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <YAxis tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? { backgroundColor: "#18181b", borderColor: "#27272a", color: "#f4f4f5", borderRadius: 10 }
                              : { borderRadius: 10 }
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 12, color: isDark ? "#d4d4d8" : "#3f3f46" }} />
                        <Area type="monotone" dataKey="revenue" name="Revenue (₹)" stroke="#ea580c" fill="#ea580c" fillOpacity={0.18} strokeWidth={2} />
                        <Area type="monotone" dataKey="payouts" name="Payouts (₹)" stroke={isDark ? "#a1a1aa" : "#3f3f46"} fill="#71717a" fillOpacity={0.18} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard title="Logins">
                  {trend.length === 0 ? (
                    <div className="flex h-[260px] items-center justify-center text-xs text-zinc-500">No login trend data yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <AreaChart data={trend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? { backgroundColor: "#18181b", borderColor: "#27272a", color: "#f4f4f5", borderRadius: 10 }
                              : { borderRadius: 10 }
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 12, color: isDark ? "#d4d4d8" : "#3f3f46" }} />
                        <Area type="monotone" dataKey="logins" name="Logins" stroke="#ea580c" fill="#ea580c" fillOpacity={0.16} strokeWidth={2} />
                        <Area type="monotone" dataKey="signups" name="New Users" stroke={isDark ? "#a1a1aa" : "#52525b"} fill="#71717a" fillOpacity={0.16} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
              </section>

              {/* Rider Breakdown Charts */}
              <section className="grid gap-5 lg:grid-cols-3">
                <ChartCard title="Platforms">
                  {(b.usersByPlatform || []).length === 0 ? (
                    <div className="flex h-[230px] items-center justify-center text-xs text-zinc-500">No rider platform data yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={230}>
                      <BarChart data={b.usersByPlatform || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                        <XAxis dataKey="platform" tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? { backgroundColor: "#18181b", borderColor: "#27272a", color: "#f4f4f5", borderRadius: 10 }
                              : { borderRadius: 10 }
                          }
                        />
                        <Bar dataKey="riders" name="Riders" fill="#ea580c" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard title="Plans">
                  {(b.policiesByPlan || []).length === 0 ? (
                    <div className="flex h-[230px] items-center justify-center text-xs text-zinc-500">No policy plan data yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={230}>
                      <PieChart>
                        <Pie
                          data={(b.policiesByPlan || []).map((p) => ({ name: formatLabel(p.plan), value: p.count, revenue: p.revenue }))}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={80}
                          paddingAngle={3}
                        >
                          {(b.policiesByPlan || []).map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val, name, props) => [`${val} policies (₹${props?.payload?.revenue || 0})`, name]}
                          contentStyle={
                            isDark
                              ? { backgroundColor: "#18181b", borderColor: "#27272a", color: "#f4f4f5", borderRadius: 10 }
                              : { borderRadius: 10 }
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 12, color: isDark ? "#d4d4d8" : "#3f3f46" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>

                <ChartCard title="Triggers">
                  {(b.claimsByTrigger || []).length === 0 ? (
                    <div className="flex h-[230px] items-center justify-center text-xs text-zinc-500">No trigger claims yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={230}>
                      <BarChart data={(b.claimsByTrigger || []).map((t) => ({ ...t, name: getTriggerLabel(t.triggerType) }))} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <YAxis type="category" dataKey="name" width={95} tick={{ fontSize: 11, fill: isDark ? "#a1a1aa" : "#52525b" }} />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? { backgroundColor: "#18181b", borderColor: "#27272a", color: "#f4f4f5", borderRadius: 10 }
                              : { borderRadius: 10 }
                          }
                        />
                        <Bar dataKey="count" name="Claims" fill={isDark ? "#a1a1aa" : "#18181b"} radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
              </section>

              {/* Top Cities & Recent Logins */}
              <section className="grid items-start gap-5 lg:grid-cols-[1.3fr_0.7fr]">
                <div className="card-premium overflow-hidden">
                  <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
                    <div>
                      <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Cities</h3>
                    </div>
                    <button type="button" onClick={() => setActiveTab("users")} className="text-xs font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]">
                      Riders →
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:bg-[#0b0c0e]">
                        <tr>
                          <th className="px-5 py-3">City</th>
                          <th className="px-5 py-3">Riders</th>
                          <th className="px-5 py-3">Active Policies</th>
                          <th className="px-5 py-3">Revenue</th>
                          <th className="px-5 py-3">Claims</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {(b.usersByCity || []).length === 0 ? (
                          <tr>
                            <td colSpan="5" className="px-5 py-6 text-center text-zinc-500">No city data yet.</td>
                          </tr>
                        ) : (
                          (b.usersByCity || []).map((c) => (
                            <tr key={c.city} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                              <td className="px-5 py-3 font-semibold text-zinc-900 dark:text-white">{c.city}</td>
                              <td className="tabular-nums px-5 py-3">{c.riders}</td>
                              <td className="tabular-nums px-5 py-3">{c.activePolicies}</td>
                              <td className="tabular-nums px-5 py-3 font-semibold">₹{c.revenue}</td>
                              <td className="tabular-nums px-5 py-3">{c.claims}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card-premium overflow-hidden">
                  <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
                    <div>
                      <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Logins</h3>
                    </div>
                    <button type="button" onClick={() => setActiveTab("logins")} className="text-xs font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]">
                      Full log →
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {recentLogins.length === 0 ? (
                      <p className="px-5 py-6 text-center text-xs text-zinc-500">No login events recorded yet.</p>
                    ) : (
                      recentLogins.map((l) => (
                        <button
                          key={l._id}
                          type="button"
                          onClick={() => l.userId && setInspectUserId(l.userId)}
                          className="flex w-full items-start justify-between gap-2 px-5 py-3 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-zinc-900 dark:text-white">
                              {l.name || l.email || "User"}
                            </p>
                            <p className="truncate text-[11px] text-zinc-500">
                              {l.role} · {l.deviceSummary}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                            {formatDateTime(l.createdAt)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </section>

              {/* Risk Tier Summary */}
              <section className="grid gap-3.5 sm:grid-cols-3">
                {(b.riskTiers || []).map((rt) => (
                  <div key={rt.tier} className="card-premium p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{rt.tier} Risk Riders</p>
                      <p className="tabular-nums mt-1 text-2xl font-bold text-zinc-950 dark:text-white">{rt.count}</p>
                    </div>
                    <span className="rounded-lg bg-zinc-100 px-3 py-1.5 font-mono text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Avg score {rt.avgScore}
                    </span>
                  </div>
                ))}
              </section>
            </div>
          )
        )}

        {/* ============ RIDERS & USERS DIRECTORY TAB ============ */}
        {activeTab === "users" && (
          <div className="space-y-4">
            <div className="card-premium p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FilterGroup
                  label="Search"
                  type="text"
                  value={userFilters.search}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, search: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="Name, email, phone, city, Clerk ID..."
                />
                <FilterGroup
                  label="Role"
                  type="select"
                  value={userFilters.role}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, role: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All roles", value: "all" },
                    { label: "Riders", value: "rider" },
                    { label: "Admins", value: "admin" }
                  ]}
                />
                <FilterGroup
                  label="Onboarding"
                  type="select"
                  value={userFilters.onboarding}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, onboarding: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All users", value: "all" },
                    { label: "Onboarded", value: "onboarded" },
                    { label: "Pending Onboarding", value: "pending" }
                  ]}
                />
                <FilterGroup
                  label="Platform"
                  type="select"
                  value={userFilters.platform}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, platform: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All platforms", value: "all" },
                    ...platforms.map((p) => ({ label: p, value: p }))
                  ]}
                />
                <FilterGroup
                  label="City"
                  type="text"
                  value={userFilters.city}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, city: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="Filter by city"
                />
                <FilterGroup
                  label="Active Policy"
                  type="select"
                  value={userFilters.hasActivePolicy}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, hasActivePolicy: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All users", value: "all" },
                    { label: "Has active policy", value: "yes" },
                    { label: "No active policy", value: "no" }
                  ]}
                />
                <FilterGroup
                  label="Sort By"
                  type="select"
                  value={userFilters.sortBy}
                  onChange={(e) => {
                    setUserFilters((p) => ({ ...p, sortBy: e.target.value }));
                    setUsersPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "Last login", value: "last_login" },
                    { label: "Newest joined", value: "newest" },
                    { label: "Highest premium paid", value: "highest_premium" },
                    { label: "Most claims", value: "most_claims" },
                    { label: "Highest payout received", value: "highest_paid" }
                  ]}
                />
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setUserFilters({
                        search: "", role: "all", onboarding: "all", platform: "all",
                        city: "", hasActivePolicy: "all", sortBy: "last_login"
                      });
                      setUsersPagination((p) => ({ ...p, page: 1 }));
                    }}
                    className="btn-secondary w-full py-2.5"
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            </div>

            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">User / Identity</th>
                      <th className="px-4 py-3">Role &amp; Status</th>
                      <th className="px-4 py-3">Last Login &amp; IP</th>
                      <th className="px-4 py-3">Work Profile</th>
                      <th className="px-4 py-3">Risk</th>
                      <th className="px-4 py-3">Policy &amp; Spend</th>
                      <th className="px-4 py-3">Claims / Paid</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {usersLoading ? (
                      <tr><td colSpan="8" className="px-5 py-12 text-center text-sm text-zinc-500">Loading users...</td></tr>
                    ) : users.length === 0 ? (
                      <tr><td colSpan="8" className="px-5 py-12 text-center text-sm text-zinc-500">No users match your filters.</td></tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar name={u.name} avatarUrl={u.avatarUrl} />
                              <div className="min-w-0">
                                <p className="font-semibold text-zinc-950 dark:text-white truncate">{u.name}</p>
                                <p className="text-[11px] text-zinc-500 truncate">{u.email || "No email"}</p>
                                {u.phone && <p className="font-mono text-[10px] text-zinc-400">{u.phone}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 space-y-1">
                            <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                              u.role === "admin"
                                ? "bg-zinc-900 text-white dark:bg-[#ea580c]/20 dark:text-[#fb923c]"
                                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                            }`}>
                              {u.role === "admin" ? (
                                <ShieldCheck className="h-3 w-3" />
                              ) : (
                                <Bike className="h-3 w-3" />
                              )}
                              {u.role}
                            </span>
                            {u.role !== "admin" && (
                              <div>
                                <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  u.isOnboarded
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                    : "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                }`}>
                                  {u.isOnboarded ? "Onboarded" : "Pending"}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-zinc-900 dark:text-zinc-100">
                              {formatDateTime(u.lastLoginAt)}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500">
                              {u.loginCount || 0} {(u.loginCount || 0) === 1 ? "login" : "logins"} · {u.authProvider || "clerk"}
                            </p>
                            {u.lastLoginIp && <p className="font-mono text-[10px] text-zinc-400">{u.lastLoginIp}</p>}
                          </td>
                          <td className="px-4 py-3.5">
                            {u.role === "admin" ? (
                              <span className="text-zinc-400">---</span>
                            ) : (
                              <>
                                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                  {u.platform || "—"}
                                </p>
                                <p className="text-[11px] text-zinc-500">
                                  {u.city || "—"}{u.pincode ? ` · ${u.pincode}` : ""}
                                </p>
                                {(u.averageDailyDeliveries || u.workHoursPerDay) && (
                                  <p className="text-[10px] text-zinc-400">
                                    {u.averageDailyDeliveries || 0}/day · {u.workHoursPerDay || 0}h
                                  </p>
                                )}
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {u.role === "admin" ? (
                              <span className="text-zinc-400">---</span>
                            ) : u.riskProfile ? (
                              <div>
                                <p className="tabular-nums font-bold text-zinc-950 dark:text-white">
                                  {u.riskProfile.riskScore}/100
                                </p>
                                <p className="text-[10px] capitalize text-zinc-500">{u.riskProfile.riskTier}</p>
                              </div>
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {u.role === "admin" ? (
                              <span className="text-zinc-400">---</span>
                            ) : (
                              <>
                                {u.activePolicy ? (
                                  <span className="inline-flex rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#c2410c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]">
                                    {u.activePolicy.plan} active
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">No active plan</span>
                                )}
                                <p className="tabular-nums mt-0.5 font-semibold text-zinc-900 dark:text-zinc-100">
                                  ₹{u.stats?.totalPremiumPaid || 0} ({u.stats?.totalPolicies || 0})
                                </p>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {u.role === "admin" ? (
                              <span className="text-zinc-400">---</span>
                            ) : (
                              <>
                                <p className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                                  {u.stats?.totalClaims || 0} claims
                                </p>
                                <p className="tabular-nums text-[11px] text-zinc-500">
                                  ₹{u.stats?.totalPaidOut || 0} paid
                                </p>
                                <p className="text-[10px] text-zinc-400">
                                  {u.upiId || u.bankDetails ? "Payout set" : "No UPI/Bank"}
                                </p>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectUserId(u._id)}
                                title="Inspect complete user dossier"
                                className="rounded-lg border border-zinc-300 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleRole(u)}
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                Make {u.role === "admin" ? "Rider" : "Admin"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={usersPagination}
                label="users"
                onPage={(page) => setUsersPagination((p) => ({ ...p, page }))}
              />
            </div>
          </div>
        )}

        {/* ============ LOGIN ACTIVITY TAB ============ */}
        {activeTab === "logins" && (
          <div className="space-y-4">
            <div className="card-premium flex flex-wrap items-center gap-3 p-4">
              <div className="relative w-full max-w-md flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={loginFilters.search}
                  onChange={(e) => {
                    setLoginFilters((p) => ({ ...p, search: e.target.value }));
                    setLoginPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="Search by name, email, IP, device, or provider..."
                  className="input-premium py-2 pl-9"
                />
              </div>
              <select
                value={loginFilters.role}
                onChange={(e) => {
                  setLoginFilters((p) => ({ ...p, role: e.target.value }));
                  setLoginPagination((p) => ({ ...p, page: 1 }));
                }}
                className="input-premium w-36 py-2"
              >
                <option value="all">All roles</option>
                <option value="rider">Riders</option>
                <option value="admin">Admins</option>
              </select>
            </div>

            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-5 py-3">User</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3">Onboarding</th>
                      <th className="px-5 py-3">Auth Provider</th>
                      <th className="px-5 py-3">Device / Browser</th>
                      <th className="px-5 py-3">IP Address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {loginLoading ? (
                      <tr><td colSpan="7" className="px-5 py-10 text-center text-zinc-500">Loading login activity...</td></tr>
                    ) : loginLogs.length === 0 ? (
                      <tr><td colSpan="7" className="px-5 py-10 text-center text-zinc-500">No login events recorded yet.</td></tr>
                    ) : (
                      loginLogs.map((l) => (
                        <tr
                          key={l._id}
                          onClick={() => (l.userId?._id || l.userId) && setInspectUserId(l.userId?._id || l.userId)}
                          className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                        >
                          <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                            {formatDateTime(l.createdAt)}
                          </td>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-zinc-950 dark:text-white">
                              {l.userId?.name || l.name || "Unnamed User"}
                            </p>
                            <p className="text-xs text-zinc-500">{l.userId?.email || l.email || "—"}</p>
                          </td>
                          <td className="px-5 py-3 capitalize text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            {l.userId?.role || l.role}
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <span className={`inline-flex rounded px-2 py-0.5 font-medium ${
                              (l.userId?.isOnboarded ?? l.isOnboarded)
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                : "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                            }`}>
                              {(l.userId?.isOnboarded ?? l.isOnboarded) ? "Onboarded" : "Pending"}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-xs capitalize text-zinc-600 dark:text-zinc-300">
                            {l.authProvider || "clerk"}
                          </td>
                          <td className="px-5 py-3 text-xs text-zinc-700 dark:text-zinc-300">
                            {l.deviceSummary || "Unknown"}
                          </td>
                          <td className="px-5 py-3 font-mono text-xs text-zinc-500">
                            {l.ipAddress || "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={loginPagination}
                label="login events"
                onPage={(page) => setLoginPagination((p) => ({ ...p, page }))}
              />
            </div>
          </div>
        )}

        {/* ============ CLAIMS QUEUE TAB ============ */}
        {activeTab === "claims" && (
          <div className="space-y-4">
            {claimsError && (
              <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <span>{claimsError}</span>
                <button type="button" onClick={fetchClaims} className="underline">Retry</button>
              </div>
            )}

            <div className="card-premium p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FilterGroup
                  label="Search"
                  type="text"
                  value={filters.search}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, search: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="ID, name, email, city, phone..."
                />
                <FilterGroup
                  label="Status"
                  type="select"
                  value={filters.status}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, status: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All statuses", value: "all" },
                    { label: "Awaiting Approval", value: "pending_approval" },
                    { label: "Under Review", value: "under_review" },
                    { label: "Provisional", value: "provisional" },
                    { label: "Held", value: "held" },
                    { label: "Approved", value: "approved" },
                    { label: "Rejected", value: "rejected" },
                    { label: "Paid", value: "paid" }
                  ]}
                />
                <FilterGroup
                  label="Trigger"
                  type="select"
                  value={filters.triggerType}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, triggerType: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All triggers", value: "all" },
                    ...triggerKeys.map((k) => ({ label: getTriggerLabel(k), value: k }))
                  ]}
                />
                <FilterGroup
                  label="Risk Band"
                  type="select"
                  value={filters.riskBand}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, riskBand: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All bands", value: "all" },
                    { label: "Low (0–30)", value: "low" },
                    { label: "Medium (31–60)", value: "medium" },
                    { label: "High (61–100)", value: "high" }
                  ]}
                />
                <FilterGroup
                  label="City"
                  type="text"
                  value={filters.city}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, city: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="Filter by city"
                />
                <FilterGroup
                  label="Appealed Only"
                  type="select"
                  value={filters.appealedOnly}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, appealedOnly: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "All claims", value: "" },
                    { label: "Appealed only", value: "true" },
                    { label: "Non-appealed", value: "false" }
                  ]}
                />
                <FilterGroup
                  label="Sort By"
                  type="select"
                  value={filters.sortBy}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, sortBy: e.target.value }));
                    setClaimsPagination((p) => ({ ...p, page: 1 }));
                  }}
                  options={[
                    { label: "Newest first", value: "newest" },
                    { label: "Oldest first", value: "oldest" },
                    { label: "Highest fraud score", value: "highest_fraud" },
                    { label: "Highest amount", value: "highest_amount" }
                  ]}
                />
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setFilters({
                        search: "", status: "all", triggerType: "all", city: "",
                        riskBand: "all", appealedOnly: "", sortBy: "newest"
                      });
                      setClaimsPagination((p) => ({ ...p, page: 1 }));
                      setSelectedClaimIds(new Set());
                    }}
                    className="btn-secondary w-full py-2.5"
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            </div>

            {selectedClaimIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 dark:border-orange-500/30 dark:bg-[#ea580c]/10">
                <span className="text-sm font-semibold text-[#c2410c] dark:text-[#fb923c]">
                  {selectedClaimIds.size} low-risk claim(s) selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={bulkNote}
                    onChange={(e) => setBulkNote(e.target.value)}
                    placeholder="Approval note (optional)"
                    className="input-premium w-56 py-1.5 text-xs"
                  />
                  <button type="button" onClick={handleBulkApprove} disabled={refreshing} className="btn-primary py-1.5 text-xs">
                    <CheckCircle2 className="h-4 w-4" />
                    Bulk approve funds
                  </button>
                </div>
              </div>
            )}

            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={eligibleForBulk.length > 0 && selectedClaimIds.size === eligibleForBulk.length}
                          disabled={eligibleForBulk.length === 0}
                          onChange={toggleSelectAllEligible}
                          className="h-4 w-4 rounded accent-zinc-900 dark:accent-[#f97316]"
                        />
                      </th>
                      <th className="px-4 py-3">Claim</th>
                      <th className="px-4 py-3">Rider</th>
                      <th className="px-4 py-3">City</th>
                      <th className="px-4 py-3">Trigger</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Fraud</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {claimsLoading ? (
                      <tr><td colSpan="9" className="px-6 py-12 text-center text-sm text-zinc-500">Loading claims...</td></tr>
                    ) : claims.length === 0 ? (
                      <tr><td colSpan="9" className="px-6 py-12 text-center text-sm text-zinc-500">No claims match your current filters.</td></tr>
                    ) : (
                      claims.map((claim) => {
                        const bulkEligible = claim.status === "pending_approval" && claim.fraudRiskScore >= 0 && claim.fraudRiskScore <= 30;
                        const linkedAccountCounts = (claim.riskBreakdown || [])
                          .map((entry) => entry?.linkedAccountCount)
                          .filter((count) => typeof count === "number" && Number.isFinite(count));
                        return (
                          <tr key={claim._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                            <td className="px-4 py-3.5">
                              <input
                                type="checkbox"
                                disabled={!bulkEligible}
                                checked={selectedClaimIds.has(claim._id)}
                                onChange={() => toggleSelectClaim(claim._id)}
                                className="h-4 w-4 rounded accent-zinc-900 disabled:opacity-30 dark:accent-[#f97316]"
                              />
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                              #{claim._id?.slice(-8)}
                            </td>
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => claim.userId?._id && setInspectUserId(claim.userId._id)}
                                className="text-left hover:underline"
                              >
                                <div className="font-semibold text-zinc-950 dark:text-white">{claim.userId?.name || "Unknown"}</div>
                                <div className="text-xs text-zinc-500">{claim.userId?.email || "—"}</div>
                              </button>
                            </td>
                            <td className="px-4 py-3.5 text-zinc-700 dark:text-zinc-300">{claim.userId?.city || "—"}</td>
                            <td className="px-4 py-3.5 font-medium text-zinc-800 dark:text-zinc-200">{getTriggerLabel(claim.triggerType)}</td>
                            <td className="tabular-nums px-4 py-3.5 font-bold text-zinc-950 dark:text-white">₹{claim.claimAmount || 0}</td>
                            <td className="px-4 py-3.5">
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold">
                                <span className={`h-2 w-2 rounded-full ${
                                  claim.fraudRiskScore >= 61 ? "bg-rose-500" : claim.fraudRiskScore >= 31 ? "bg-zinc-500" : "bg-[#ea580c]"
                                }`} />
                                {claim.fraudRiskScore ?? 0}
                              </span>
                              {linkedAccountCounts.length > 0 && (
                                <div className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                                  Linked-account rings: {linkedAccountCounts.join(", ")}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadges[claim.status] || statusBadges.pending}`}>
                                {statusLabels[claim.status] || claim.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectClaimId(claim._id)}
                                  className="rounded-lg border border-zinc-300 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                {["under_review", "pending_approval", "provisional", "held"].includes(claim.status) && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickApprove(claim)}
                                      disabled={actionLoading.has(claim._id)}
                                      className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-[#c2410c] disabled:opacity-50 dark:border-orange-500/30 dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickReject(claim)}
                                      disabled={actionLoading.has(claim._id)}
                                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                {claim.status === "approved" && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectClaimId(claim._id)}
                                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                                  >
                                    Mark Paid
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={claimsPagination}
                label="claims"
                onPage={(page) => setClaimsPagination((p) => ({ ...p, page }))}
              />
            </div>
          </div>
        )}

        {/* ============ POLICIES & RAZORPAY PAYMENTS TAB ============ */}
        {activeTab === "policies" && (
          <div className="space-y-4">
            {policySummary && (
              <div className="grid gap-3.5 sm:grid-cols-4">
                <StatCard label="Total Revenue" value={`₹${Math.round(policySummary.totalRevenue || 0)}`} icon={Wallet} />
                <StatCard label="Total Policies" value={policySummary.totalPolicies || 0} icon={FileText} />
                <StatCard label="Active Now" value={policySummary.activePolicies || 0} icon={ShieldCheck} />
                <StatCard label="Payments Verified" value={policySummary.verifiedPayments || 0} icon={CreditCard} />
              </div>
            )}

            <div className="card-premium flex flex-wrap items-center gap-3 p-4">
              <div className="relative w-full max-w-sm flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={policyFilters.search}
                  onChange={(e) => {
                    setPolicyFilters((p) => ({ ...p, search: e.target.value }));
                    setPoliciesPagination((p) => ({ ...p, page: 1 }));
                  }}
                  placeholder="Search rider, email, city, or Razorpay ID..."
                  className="input-premium py-2 pl-9"
                />
              </div>
              <select
                value={policyFilters.plan}
                onChange={(e) => {
                  setPolicyFilters((p) => ({ ...p, plan: e.target.value }));
                  setPoliciesPagination((p) => ({ ...p, page: 1 }));
                }}
                className="input-premium w-36 py-2"
              >
                <option value="all">All plans</option>
                <option value="bronze">Bronze</option>
                <option value="silver">Silver</option>
                <option value="diamond">Diamond</option>
              </select>
              <select
                value={policyFilters.status}
                onChange={(e) => {
                  setPolicyFilters((p) => ({ ...p, status: e.target.value }));
                  setPoliciesPagination((p) => ({ ...p, page: 1 }));
                }}
                className="input-premium w-36 py-2"
              >
                <option value="all">All statuses</option>
                <option value="pending_verification">Pending verification</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">Rider</th>
                      <th className="px-4 py-3">City / Platform</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Premium</th>
                      <th className="px-4 py-3">Payment Reference</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {policiesLoading ? (
                      <tr><td colSpan="8" className="px-5 py-10 text-center text-zinc-500">Loading policies...</td></tr>
                    ) : policies.length === 0 ? (
                      <tr><td colSpan="8" className="px-5 py-10 text-center text-zinc-500">No policies found.</td></tr>
                    ) : (
                      policies.map((p) => (
                        <tr key={p._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => p.userId?._id && setInspectUserId(p.userId._id)}
                              className="text-left hover:underline"
                            >
                              <p className="font-semibold text-zinc-950 dark:text-white">{p.userId?.name || "Unknown"}</p>
                              <p className="text-[11px] text-zinc-500">{p.userId?.email || "—"}</p>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                            {p.userId?.city || "—"} · {p.userId?.platform || "—"}
                          </td>
                          <td className="px-4 py-3 font-semibold capitalize text-zinc-950 dark:text-white">{p.plan}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-300">
                            {formatDate(p.weekStartDate)} – {formatDate(p.weekEndDate)}
                          </td>
                          <td className="tabular-nums px-4 py-3 font-bold text-zinc-950 dark:text-white">₹{p.premium}</td>
                          <td className="px-4 py-3 font-mono text-[10px] text-zinc-500">
                            {p.manualUtr || p.razorpayPaymentId ? (
                              <div>
                                <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                                  {p.manualUtr ? `UPI · ${p.manualUtr}` : p.razorpayPaymentId}
                                </p>
                                {p.razorpayOrderId && <p>Order · {p.razorpayOrderId}</p>}
                              </div>
                            ) : (
                              <span className="text-zinc-400">Legacy / Pre-Razorpay</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded px-2 py-0.5 font-semibold capitalize ${
                              p.isCurrentlyActive
                                ? "bg-orange-50 text-[#c2410c] dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                            }`}>
                            {p.isCurrentlyActive ? "Active" : formatLabel(p.status)}
                            </span>
                          </td>
                          <td className="min-w-64 px-4 py-3">
                            {p.status === "pending_verification" && p.paymentMethod === "manual_upi" ? (
                            <div className="space-y-2">
                              <p className="text-[11px] text-zinc-500">
                                Verify UTR against the payment receipt before approval.
                              </p>
                              <input
                                value={policyRejectReasons[p._id] || ""}
                                onChange={(event) =>
                                  setPolicyRejectReasons((current) => ({
                                    ...current,
                                    [p._id]: event.target.value
                                  }))
                                }
                                placeholder="Rejection reason"
                                aria-label={`Rejection reason for ${p.userId?.name || "rider"}`}
                                className="input-premium w-full py-1.5 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={policyActionId === p._id}
                                  onClick={() => handlePolicyPaymentDecision(p._id, "approved")}
                                  className="btn-primary flex-1 justify-center px-2 py-1.5 text-xs"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={policyActionId === p._id}
                                  onClick={() => handlePolicyPaymentDecision(p._id, "rejected")}
                                  className="btn-secondary flex-1 justify-center px-2 py-1.5 text-xs"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Reject
                                </button>
                              </div>
                            </div>
                            ) : p.paymentRejectionReason ? (
                            <span className="text-xs text-rose-600 dark:text-rose-300">{p.paymentRejectionReason}</span>
                            ) : (
                            <span className="text-xs text-zinc-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={policiesPagination}
                label="policies"
                onPage={(page) => setPoliciesPagination((p) => ({ ...p, page }))}
              />
            </div>
          </div>
        )}

        {/* ============ AUDIT LOG TAB ============ */}
        {activeTab === "audit" && (
          <div className="card-premium overflow-hidden">
            <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">Audit log</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-5 py-3">Admin</th>
                    <th className="px-5 py-3">Action</th>
                    <th className="px-5 py-3">Target</th>
                    <th className="px-5 py-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {logsLoading ? (
                    <tr><td colSpan="5" className="px-5 py-10 text-center text-zinc-500">Loading audit logs...</td></tr>
                  ) : auditLogs.length === 0 ? (
                    <tr><td colSpan="5" className="px-5 py-10 text-center text-zinc-500">No admin actions recorded yet.</td></tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-medium text-zinc-900 dark:text-white">{log.adminName || "Admin"}</div>
                          <div className="text-xs text-zinc-500">{log.adminEmail}</div>
                        </td>
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-[#c2410c] dark:text-[#fb923c]">
                          {log.action}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                          {log.targetType}{log.targetId ? ` #${String(log.targetId).slice(-8)}` : ""}
                        </td>
                        <td className="max-w-xs truncate px-5 py-3 text-zinc-700 dark:text-zinc-300">
                          {log.note || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============ TRIGGER SIMULATOR TAB ============ */}
        {activeTab === "simulator" && (
          <Suspense
            fallback={<div className="h-64 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/60" />}
          >
            <TriggerSimulator />
          </Suspense>
        )}
      </main>

      {inspectClaimId && (
        <ClaimDetailDrawer
          claimId={inspectClaimId}
          onClose={() => setInspectClaimId(null)}
          onActionComplete={() => {
            fetchClaims();
            fetchOverview();
          }}
        />
      )}

      {inspectUserId && (
        <UserDetailDrawer
          userId={inspectUserId}
          onClose={() => setInspectUserId(null)}
          onRoleUpdated={() => {
            fetchUsers();
            fetchOverview();
          }}
        />
      )}
    </div>
  );
};

const StatCard = ({ label, value, icon: Icon }) => (
  <div className="card-premium p-4">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</span>
      {Icon && <Icon className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />}
    </div>
    <p className="tabular-nums mt-2 text-2xl font-bold text-zinc-950 dark:text-white">{value}</p>
  </div>
);

const ChartCard = ({ title, children }) => (
  <div className="card-premium p-5">
    <h3 className="text-sm font-bold text-zinc-950 dark:text-white">{title}</h3>
    <div className="mt-4">{children}</div>
  </div>
);

const FilterGroup = ({ label, type, value, onChange, placeholder, options }) => (
  <div className="flex flex-col gap-1">
    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{label}</label>
    {type === "select" ? (
      <select className="input-premium py-2" value={value} onChange={onChange}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    ) : (
      <input
        type="text"
        className="input-premium py-2"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
    )}
  </div>
);

const PaginationBar = ({ pagination, label, onPage }) => {
  if (!pagination || pagination.total <= 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
        Showing{" "}
        <span className="tabular-nums font-bold text-zinc-950 dark:text-white">
          {(pagination.page - 1) * pagination.limit + 1}–
          {Math.min(pagination.page * pagination.limit, pagination.total)}
        </span>{" "}
        of <span className="tabular-nums font-bold text-zinc-950 dark:text-white">{pagination.total}</span> {label}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPage(pagination.page - 1)}
          disabled={pagination.page <= 1}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          Previous
        </button>
        <span className="tabular-nums px-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          {pagination.page} / {Math.max(1, pagination.totalPages)}
        </span>
        <button
          type="button"
          onClick={() => onPage(pagination.page + 1)}
          disabled={pagination.page >= pagination.totalPages}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          Next
        </button>
      </div>
    </div>
  );
};

export default AdminDashboard;
