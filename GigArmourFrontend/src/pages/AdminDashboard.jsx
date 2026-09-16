import {
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
  Zap
} from "lucide-react";

import api from "../api/axios";
import Navbar from "../components/Navbar";
import TriggerSimulator from "../components/TriggerSimulator";
import ClaimDetailDrawer from "../components/ClaimDetailDrawer";

const statusColors = {
  approved: "#18181b",
  pending_approval: "#52525b",
  under_review: "#71717a",
  rejected: "#27272a",
  paid: "#ea580c",
  pending: "#64748b"
};

const statusLabels = {
  approved: "Approved",
  pending_approval: "Awaiting Approval",
  under_review: "Under Review",
  rejected: "Rejected",
  paid: "Paid",
  pending: "Pending"
};

const statusBadges = {
  approved: "bg-orange-50 text-[#c2410c] border-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:border-orange-500/30",
  pending_approval: "bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700",
  under_review: "bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-500/15 dark:text-zinc-200 dark:border-zinc-700",
  rejected: "bg-rose-50 text-rose-800 border-zinc-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-zinc-700",
  paid: "bg-orange-50 text-[#c2410c] border-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:border-orange-500/30",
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

const AdminDashboard = () => {
  const [activeTab, setActiveTab] = useState("claims");
  const [claims, setClaims] = useState([]);
  const [triggerMap, setTriggerMap] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 0 });
  const [queueCounts, setQueueCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const [filters, setFilters] = useState({
    search: "",
    status: "all",
    triggerType: "all",
    city: "",
    riskBand: "all",
    paymentStatus: "all",
    appealedOnly: "",
    sortBy: "newest"
  });

  const [activePolicyCount, setActivePolicyCount] = useState(0);
  const [actionLoading, setActionLoading] = useState(new Set());
  const [selectedClaimIds, setSelectedClaimIds] = useState(new Set());
  const [bulkNote, setBulkNote] = useState("");
  const [inspectClaimId, setInspectClaimId] = useState(null);

  // Users tab state
  const [users, setUsers] = useState([]);
  const [usersSearch, setUsersSearch] = useState("");
  const [usersLoading, setUsersLoading] = useState(false);

  // Audit logs tab state
  const [auditLogs, setAuditLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      const [claimsRes, policyRes, metaRes] = await Promise.all([
        api.get("/claims/all", { params: { page: 1, limit: 1 } }),
        api.get("/policies/active-count"),
        api.get("/policies/meta")
      ]);
      setQueueCounts(claimsRes.data?.queueCounts || null);
      setActivePolicyCount(policyRes.data?.count || 0);
      setTriggerMap(metaRes.data?.triggers || {});
    } catch (err) {
      console.error("[AdminDashboard] Stats fetch error:", err.message);
    }
  }, []);

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cleanParams = Object.fromEntries(
        Object.entries({
          ...filters,
          page: pagination.page,
          limit: pagination.limit
        }).filter(([, v]) => v !== "" && v !== null && v !== undefined)
      );
      const response = await api.get("/claims/all", { params: cleanParams });
      setClaims(response.data?.claims || []);
      setPagination((prev) => ({
        ...prev,
        total: response.data?.pagination?.total || 0,
        totalPages: response.data?.pagination?.totalPages || 0
      }));
    } catch (err) {
      setError("Unable to load claims. Please try again.");
      console.error("[AdminDashboard] Claims fetch error:", err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, pagination.page, pagination.limit]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await api.get("/payout/admin/users", {
        params: usersSearch ? { search: usersSearch } : {}
      });
      setUsers(res.data?.users || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load users");
    } finally {
      setUsersLoading(false);
    }
  }, [usersSearch]);

  const fetchAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await api.get("/claims/audit-logs", { params: { limit: 50 } });
      setAuditLogs(res.data?.logs || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load audit logs");
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    fetchClaims();
  }, [fetchStats, fetchClaims]);

  useEffect(() => {
    if (activeTab === "users") {
      fetchUsers();
    } else if (activeTab === "audit") {
      fetchAuditLogs();
    }
  }, [activeTab, fetchUsers, fetchAuditLogs]);

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPagination((prev) => ({ ...prev, page: 1 }));
    setSelectedClaimIds(new Set());
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchStats(),
        fetchClaims(),
        activeTab === "users" ? fetchUsers() : Promise.resolve(),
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
        adminNote: "Approved from operations queue"
      });
      toast.success(res.data?.message || "Claim approved");
      await Promise.all([fetchClaims(), fetchStats()]);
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
      await Promise.all([fetchClaims(), fetchStats()]);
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

  const handleRetryPayout = async (payoutId, claimId) => {
    setActionLoading((prev) => new Set([...prev, claimId]));
    try {
      await api.post(`/payout/retry/${payoutId}`);
      toast.success("Payout retry initiated");
      await fetchClaims();
    } catch (err) {
      toast.error(err.response?.data?.message || "Retry failed");
    } finally {
      setActionLoading((prev) => {
        const next = new Set(prev);
        next.delete(claimId);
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
      if (failedItems.length > 0) {
        toast.success(`Approved ${approvedCount} claim(s); ${failedItems.length} skipped/failed`);
      } else {
        toast.success(`Bulk approved ${approvedCount} claim(s)`);
      }
      setSelectedClaimIds(new Set());
      setBulkNote("");
      await Promise.all([fetchClaims(), fetchStats()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Bulk approval failed");
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === "admin" ? "rider" : "admin";
    try {
      await api.patch(`/payout/admin/users/${targetUser._id}/role`, { role: nextRole });
      toast.success(`${targetUser.name || targetUser.email} is now ${nextRole}`);
      await fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || "Role update failed");
    }
  };

  const handleExportCsv = () => {
    if (claims.length === 0) {
      toast.error("No claims to export");
      return;
    }
    const headers = [
      "Claim ID",
      "Worker",
      "Email",
      "City",
      "Trigger",
      "Amount (INR)",
      "Fraud Score",
      "Status",
      "Payment Status"
    ];
    const rows = claims.map((c) => [
      c._id,
      c.userId?.name || "",
      c.userId?.email || "",
      c.userId?.city || "",
      c.triggerType || "",
      c.claimAmount || 0,
      c.fraudRiskScore ?? 0,
      c.status || "",
      c.paymentStatus || ""
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gigarmour-claims-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Claims CSV downloaded");
  };

  const triggerKeys = useMemo(() => {
    const fromMeta = Object.keys(triggerMap);
    const fromClaims = claims.map((c) => c.triggerType).filter(Boolean);
    return Array.from(new Set([...fromMeta, ...fromClaims]));
  }, [triggerMap, claims]);

  const getTriggerLabel = (key) => triggerMap[key]?.label || formatLabel(key);

  const statusChartData = useMemo(() => {
    const statuses = ["pending_approval", "approved", "under_review", "rejected", "paid"];
    return statuses.map((status) => ({
      name: statusLabels[status],
      value: claims.filter((c) => c.status === status).length,
      status
    }));
  }, [claims]);

  const triggerChartData = useMemo(() => {
    return triggerKeys.map((triggerType) => {
      const filtered = claims.filter((c) => c.triggerType === triggerType);
      return {
        triggerType,
        label: triggerMap[triggerType]?.label || formatLabel(triggerType),
        count: filtered.length
      };
    });
  }, [triggerKeys, triggerMap, claims]);

  const maxTriggerCount = Math.max(1, ...triggerChartData.map((c) => c.count));
  const totalPaid = claims.reduce((sum, c) => sum + (c.payoutBreakdown?.paidAmount || 0), 0);

  const tabs = [
    { id: "claims", label: "Claims Queue", icon: FileText },
    { id: "users", label: "Users & Roles", icon: Users },
    { id: "audit", label: "Audit Log", icon: History },
    { id: "simulator", label: "Weather Simulator", icon: Zap }
  ];

  return (
    <div className="min-h-screen text-zinc-900 dark:text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl space-y-6 px-5 py-8 sm:px-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#c2410c] dark:text-[#fb923c]">
              Operations Console
            </p>
            <h1 className="mt-1 text-2xl font-bold text-zinc-950 dark:text-white sm:text-3xl">
              Admin Dashboard
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              Adjudicate claims, run bulk low-risk approvals, manage roles, inspect fraud scores, and review audit logs.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {activeTab === "claims" && (
              <button type="button" onClick={handleExportCsv} className="btn-secondary">
                <Download className="h-4 w-4" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="btn-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
          <StatCard label="Active Policies" value={activePolicyCount} icon={ShieldCheck} />
          <StatCard label="Total Claims" value={queueCounts?.totalClaims || 0} icon={FileText} />
          <StatCard label="Paid (Page)" value={`₹${totalPaid}`} icon={Wallet} />
          <StatCard label="Fund Approvals" value={queueCounts?.pendingApproval || 0} icon={CheckSquare} />
          <StatCard label="Under Review" value={queueCounts?.underReview || 0} icon={AlertTriangle} />
          <StatCard label="Pending Appeals" value={queueCounts?.pendingAppeals || 0} icon={Clock} />
        </section>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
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
                    ? "border-zinc-900 text-zinc-950 dark:border-orange-200 dark:text-white"
                    : "border-transparent text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* CLAIMS TAB */}
        {activeTab === "claims" && (
          <div className="space-y-6">
            {error && (
              <div className="flex items-center justify-between rounded-xl border border-zinc-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 dark:border-zinc-700 dark:bg-rose-500/10 dark:text-rose-300">
                <span>{error}</span>
                <button type="button" onClick={handleRefresh} className="underline">
                  Retry
                </button>
              </div>
            )}

            {/* Compact Analytics */}
            <section className="grid gap-4 lg:grid-cols-3">
              <div className="card-premium p-5">
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Claims by Status</h3>
                <div className="mt-4 space-y-2.5">
                  {statusChartData.map((entry) => (
                    <div key={entry.status} className="flex items-center gap-2.5 text-sm">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: statusColors[entry.status] }}
                      />
                      <span className="text-zinc-700 dark:text-zinc-300">{entry.name}</span>
                      <span className="tabular-nums ml-auto font-semibold text-zinc-950 dark:text-white">
                        {entry.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-premium p-5">
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Triggers by Type</h3>
                <div className="mt-4 space-y-3">
                  {triggerChartData.map((entry) => (
                    <div key={entry.triggerType} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-zinc-700 dark:text-zinc-300">{entry.label}</span>
                        <span className="tabular-nums text-zinc-950 dark:text-white">{entry.count}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-zinc-900 dark:bg-[#ea580c]"
                          style={{ width: `${Math.min((entry.count / maxTriggerCount) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-premium p-5">
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Action Queue</h3>
                <div className="mt-4 space-y-2.5 text-sm">
                  <QueueRow label="Awaiting Fund Approval" value={queueCounts?.pendingApproval || 0} />
                  <QueueRow label="High-Risk Review" value={queueCounts?.underReview || 0} />
                  <QueueRow label="Pending Worker Appeals" value={queueCounts?.pendingAppeals || 0} />
                  <QueueRow label="Failed Payouts" value={queueCounts?.failedPayouts || 0} />
                </div>
              </div>
            </section>

            {/* Filters */}
            <div className="card-premium p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FilterGroup
                  label="Search"
                  type="text"
                  value={filters.search}
                  onChange={(e) => handleFilterChange("search", e.target.value)}
                  placeholder="ID, name, email, city..."
                />
                <FilterGroup
                  label="Status"
                  type="select"
                  value={filters.status}
                  onChange={(e) => handleFilterChange("status", e.target.value)}
                  options={[
                    { label: "All statuses", value: "all" },
                    { label: "Awaiting Approval", value: "pending_approval" },
                    { label: "Under Review", value: "under_review" },
                    { label: "Approved", value: "approved" },
                    { label: "Rejected", value: "rejected" },
                    { label: "Paid", value: "paid" }
                  ]}
                />
                <FilterGroup
                  label="Trigger"
                  type="select"
                  value={filters.triggerType}
                  onChange={(e) => handleFilterChange("triggerType", e.target.value)}
                  options={[
                    { label: "All triggers", value: "all" },
                    ...triggerKeys.map((k) => ({ label: getTriggerLabel(k), value: k }))
                  ]}
                />
                <FilterGroup
                  label="Risk Band"
                  type="select"
                  value={filters.riskBand}
                  onChange={(e) => handleFilterChange("riskBand", e.target.value)}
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
                  onChange={(e) => handleFilterChange("city", e.target.value)}
                  placeholder="Filter by city"
                />
                <FilterGroup
                  label="Appealed Only"
                  type="select"
                  value={filters.appealedOnly}
                  onChange={(e) => handleFilterChange("appealedOnly", e.target.value)}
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
                  onChange={(e) => handleFilterChange("sortBy", e.target.value)}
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
                        search: "",
                        status: "all",
                        triggerType: "all",
                        city: "",
                        riskBand: "all",
                        paymentStatus: "all",
                        appealedOnly: "",
                        sortBy: "newest"
                      });
                      setPagination((prev) => ({ ...prev, page: 1 }));
                      setSelectedClaimIds(new Set());
                    }}
                    className="btn-secondary w-full py-2.5"
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            </div>

            {/* Bulk Approve Action Bar */}
            {selectedClaimIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 dark:border-orange-500/30 dark:bg-[#ea580c]/10">
                <span className="text-sm font-semibold text-[#c2410c] dark:text-[#fb923c]">
                  {selectedClaimIds.size} low-risk claim(s) selected for bulk approval
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={bulkNote}
                    onChange={(e) => setBulkNote(e.target.value)}
                    placeholder="Approval note (optional)"
                    className="input-premium w-56 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleBulkApprove}
                    disabled={refreshing}
                    className="btn-emerald py-1.5 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Bulk approve funds
                  </button>
                </div>
              </div>
            )}

            {/* Claims Table */}
            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          title="Select all eligible low-risk pending claims"
                          checked={
                            eligibleForBulk.length > 0 &&
                            selectedClaimIds.size === eligibleForBulk.length
                          }
                          disabled={eligibleForBulk.length === 0}
                          onChange={toggleSelectAllEligible}
                          className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 dark:accent-[#f97316]"
                        />
                      </th>
                      <th className="px-4 py-3">Claim</th>
                      <th className="px-4 py-3">Worker</th>
                      <th className="px-4 py-3">City</th>
                      <th className="px-4 py-3">Trigger</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Fraud</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {loading ? (
                      <tr>
                        <td colSpan="9" className="px-6 py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
                          Loading claims...
                        </td>
                      </tr>
                    ) : claims.length === 0 ? (
                      <tr>
                        <td colSpan="9" className="px-6 py-12 text-center text-sm text-zinc-600 dark:text-zinc-400">
                          No claims match your current filters.
                        </td>
                      </tr>
                    ) : (
                      claims.map((claim) => {
                        const bulkEligible =
                          claim.status === "pending_approval" &&
                          claim.fraudRiskScore >= 0 &&
                          claim.fraudRiskScore <= 30;
                        return (
                          <tr
                            key={claim._id}
                            className="transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                          >
                            <td className="px-4 py-3.5">
                              <input
                                type="checkbox"
                                disabled={!bulkEligible}
                                checked={selectedClaimIds.has(claim._id)}
                                onChange={() => toggleSelectClaim(claim._id)}
                                title={
                                  bulkEligible
                                    ? "Select for bulk approval"
                                    : "Only low-risk (0–30) pending claims are bulk-eligible"
                                }
                                className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 disabled:opacity-30 dark:accent-[#f97316]"
                              />
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs font-medium text-zinc-600 dark:text-zinc-300">
                              #{claim._id?.slice(-8)}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="font-semibold text-zinc-950 dark:text-white">
                                {claim.userId?.name || "Unknown"}
                              </div>
                              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                                {claim.userId?.email || "—"}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-zinc-700 dark:text-zinc-300">
                              {claim.userId?.city || "—"}
                            </td>
                            <td className="px-4 py-3.5 font-medium text-zinc-800 dark:text-zinc-200">
                              {getTriggerLabel(claim.triggerType)}
                            </td>
                            <td className="tabular-nums px-4 py-3.5 font-bold text-zinc-950 dark:text-white">
                              ₹{claim.claimAmount || 0}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    claim.fraudRiskScore >= 61
                                      ? "bg-rose-500"
                                      : claim.fraudRiskScore >= 31
                                        ? "bg-zinc-500"
                                        : "bg-[#ea580c]"
                                  }`}
                                />
                                {claim.fraudRiskScore ?? 0}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                                  statusBadges[claim.status] || statusBadges.pending
                                }`}
                              >
                                {statusLabels[claim.status] || claim.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectClaimId(claim._id)}
                                  title="Inspect fraud assessment & timeline"
                                  className="rounded-lg border border-zinc-300 bg-white p-1.5 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                {(claim.status === "under_review" ||
                                  claim.status === "pending_approval") && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickApprove(claim)}
                                      disabled={actionLoading.has(claim._id)}
                                      className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-[#c2410c] hover:bg-orange-50 disabled:opacity-50 dark:border-orange-500/30 dark:bg-[#ea580c]/15 dark:text-[#fb923c]"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickReject(claim)}
                                      disabled={actionLoading.has(claim._id)}
                                      className="rounded-lg border border-zinc-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-rose-500/15 dark:text-rose-300"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                {claim.payouts?.some((p) => p.status === "failed") && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const failed = claim.payouts.find((p) => p.status === "failed");
                                      handleRetryPayout(failed._id, claim._id);
                                    }}
                                    disabled={actionLoading.has(claim._id)}
                                    className="rounded-lg border border-zinc-300 bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-200"
                                  >
                                    Retry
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

              {pagination.total > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
                  <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Showing{" "}
                    <span className="tabular-nums font-bold text-zinc-950 dark:text-white">
                      {(pagination.page - 1) * pagination.limit + 1}–
                      {Math.min(pagination.page * pagination.limit, pagination.total)}
                    </span>{" "}
                    of{" "}
                    <span className="tabular-nums font-bold text-zinc-950 dark:text-white">
                      {pagination.total}
                    </span>{" "}
                    claims
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
                      disabled={pagination.page === 1}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Previous
                    </button>
                    <span className="tabular-nums px-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      {pagination.page} / {pagination.totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
                      disabled={pagination.page >= pagination.totalPages}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* USERS & ROLES TAB */}
        {activeTab === "users" && (
          <div className="space-y-4">
            <div className="card-premium flex flex-wrap items-center gap-3 p-4">
              <Search className="h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={usersSearch}
                onChange={(e) => setUsersSearch(e.target.value)}
                placeholder="Search users by name, email, or city..."
                className="input-premium max-w-md py-2"
              />
              <button type="button" onClick={fetchUsers} className="btn-secondary py-2 text-xs">
                Search
              </button>
            </div>

            <div className="card-premium overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#0b0c0e] dark:text-zinc-400">
                    <tr>
                      <th className="px-5 py-3">User</th>
                      <th className="px-5 py-3">City</th>
                      <th className="px-5 py-3">Platform</th>
                      <th className="px-5 py-3">Payout Destination</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {usersLoading ? (
                      <tr>
                        <td colSpan="6" className="px-5 py-10 text-center text-zinc-500">
                          Loading users...
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="px-5 py-10 text-center text-zinc-500">
                          No users found.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="px-5 py-3.5">
                            <div className="font-semibold text-zinc-950 dark:text-white">
                              {u.name || "Unnamed User"}
                            </div>
                            <div className="text-xs text-zinc-600 dark:text-zinc-400">
                              {u.email}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-zinc-700 dark:text-zinc-300">
                            {u.city || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-zinc-700 dark:text-zinc-300">
                            {u.platform || "—"}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                            {u.preferredPayoutMethod === "bank" && u.bankDetails ? (
                              <div>
                                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {u.bankDetails.bankName} {u.bankDetails.accountNumberMasked}
                                </div>
                                <div className="text-[11px] text-zinc-500">
                                  IFSC: {u.bankDetails.ifscCode}
                                </div>
                              </div>
                            ) : u.upiId ? (
                              <div>
                                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {u.upiId}
                                </div>
                                <div className="text-[11px] text-zinc-500">UPI</div>
                              </div>
                            ) : u.bankDetails ? (
                              <div>
                                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {u.bankDetails.bankName} {u.bankDetails.accountNumberMasked}
                                </div>
                                <div className="text-[11px] text-zinc-500">
                                  IFSC: {u.bankDetails.ifscCode}
                                </div>
                              </div>
                            ) : (
                              <span className="text-zinc-800 dark:text-zinc-200">Not set</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${
                                u.role === "admin"
                                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-orange-500/30 dark:bg-[#ea580c]/20 dark:text-[#fb923c]"
                                  : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              <Shield className="h-3 w-3" />
                              {u.role}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleRole(u)}
                              className="btn-secondary px-3 py-1.5 text-xs"
                            >
                              Make {u.role === "admin" ? "Rider" : "Admin"}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* AUDIT LOG TAB */}
        {activeTab === "audit" && (
          <div className="card-premium overflow-hidden">
            <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                Immutable Admin Audit Log
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Every fund approval, rejection, bulk action, simulation, and role update is recorded here.
              </p>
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
                    <tr>
                      <td colSpan="5" className="px-5 py-10 text-center text-zinc-500">
                        Loading audit logs...
                      </td>
                    </tr>
                  ) : auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="px-5 py-10 text-center text-zinc-600 dark:text-zinc-400">
                        No admin actions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-medium text-zinc-900 dark:text-white">
                            {log.adminName || "Admin"}
                          </div>
                          <div className="text-xs text-zinc-600 dark:text-zinc-400">
                            {log.adminEmail}
                          </div>
                        </td>
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-zinc-900 dark:text-[#fb923c]">
                          {log.action}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                          {log.targetType}
                          {log.targetId ? ` #${String(log.targetId).slice(-8)}` : ""}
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

        {/* WEATHER SIMULATOR TAB */}
        {activeTab === "simulator" && <TriggerSimulator />}
      </main>

      {inspectClaimId && (
        <ClaimDetailDrawer
          claimId={inspectClaimId}
          onClose={() => setInspectClaimId(null)}
          onActionComplete={() => {
            fetchClaims();
            fetchStats();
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
      <Icon className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
    </div>
    <p className="tabular-nums mt-2 text-2xl font-bold text-zinc-950 dark:text-white">{value}</p>
  </div>
);

const QueueRow = ({ label, value }) => (
  <div className="flex items-center justify-between border-b border-zinc-100 pb-2 last:border-0 last:pb-0 dark:border-zinc-800">
    <span className="text-zinc-700 dark:text-zinc-300">{label}</span>
    <span className="tabular-nums font-bold text-zinc-950 dark:text-white">{value}</span>
  </div>
);

const FilterGroup = ({ label, type, value, onChange, placeholder, options }) => (
  <div className="flex flex-col gap-1">
    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{label}</label>
    {type === "select" ? (
      <select className="input-premium py-2" value={value} onChange={onChange}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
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

export default AdminDashboard;
