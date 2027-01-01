import { useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  Bike,
  Briefcase,
  Building2,
  Camera,
  Clock,
  Edit3,
  LocateFixed,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X
} from "lucide-react";

import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import usePolicyMeta from "../hooks/usePolicyMeta";
import { readAndCompressImage } from "../utils/imageUpload";
import {
  formatAccuracy,
  formatCityIssue,
  getAccurateLocation,
  resolveSupportedCity,
  reverseGeocode
} from "../utils/location";

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "R";

const hasCompleteBank = (bank) =>
  Boolean(
    bank?.accountHolderName &&
      bank?.bankName &&
      (bank?.accountNumber || bank?.accountNumberMasked) &&
      bank?.ifscCode
  );

const maskAccount = (acct) => {
  if (!acct) return "";
  const s = String(acct);
  if (s.includes("•")) return s;
  return s.length > 4 ? `••••${s.slice(-4)}` : s;
};

const ProfileCard = ({ profileUser, onProfileUpdated }) => {
  const { clerkUser, refreshProfile } = useAuth();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showPayoutModal, setShowPayoutModal] = useState(false);

  const avatarUrl =
    profileUser?.avatarUrl || clerkUser?.imageUrl || null;
  const fullName =
    profileUser?.name || clerkUser?.fullName || clerkUser?.firstName || "Rider";
  const email =
    profileUser?.email || clerkUser?.primaryEmailAddress?.emailAddress || "—";
  const role = profileUser?.role || "rider";
  const bankReady = hasCompleteBank(profileUser?.bankDetails);
  const upiReady = Boolean(profileUser?.upiId);
  const activeMethod =
    profileUser?.preferredPayoutMethod === "bank" && bankReady
      ? "bank"
      : upiReady
        ? "upi"
        : bankReady
          ? "bank"
          : null;

  return (
    <>
      <div className="card-premium p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 sm:items-center">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-zinc-200 dark:ring-zinc-700"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
                {getInitials(fullName)}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-zinc-950 dark:text-white">
                  {fullName}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${
                    role === "admin"
                      ? "bg-zinc-900 text-white dark:bg-[#ea580c]/20 dark:text-[#fb923c]"
                      : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {role === "admin" ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : (
                    <Bike className="h-3 w-3" />
                  )}
                  {role}
                </span>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-0.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  <Edit3 className="h-3 w-3" />
                  Edit profile
                </button>
              </div>

              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-300">
                <Mail className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                <span className="min-w-0 truncate">{email}</span>
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {profileUser?.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                    {profileUser.phone}
                  </span>
                )}
                {profileUser?.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                    {profileUser.city}
                    {profileUser?.pincode ? ` · ${profileUser.pincode}` : ""}
                  </span>
                )}
                {profileUser?.platform && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                    {profileUser.platform}
                  </span>
                )}
                {(profileUser?.averageDailyDeliveries || profileUser?.workHoursPerDay) && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                    {profileUser.averageDailyDeliveries || 0} orders/day ·{" "}
                    {profileUser.workHoursPerDay || 0} hrs/day
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Payout Destination Summary */}
          <div className="w-full shrink-0 border-t border-zinc-200 pt-4 dark:border-zinc-800 lg:w-80 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                <Wallet className="h-3.5 w-3.5" />
                Payout Account
              </span>
              <button
                type="button"
                onClick={() => setShowPayoutModal(true)}
                className="text-xs font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]"
              >
                {activeMethod ? "Manage" : "Add UPI / Bank"}
              </button>
            </div>

            {activeMethod === "bank" ? (
              <div className="mt-2">
                <p className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                  {profileUser.bankDetails.bankName}{" "}
                  <span className="font-mono text-xs">
                    {maskAccount(
                      profileUser.bankDetails.accountNumberMasked ||
                        profileUser.bankDetails.accountNumber
                    )}
                  </span>
                </p>
                <p className="font-mono text-xs text-zinc-600 dark:text-zinc-400">
                  IFSC: {profileUser.bankDetails.ifscCode} · Manual bank transfer
                </p>
              </div>
            ) : activeMethod === "upi" ? (
              <div className="mt-2">
                <p className="truncate font-mono text-sm font-semibold text-zinc-950 dark:text-white">
                  {profileUser.upiId}
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Saved for manual admin UPI payout
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-zinc-800 dark:text-zinc-200">
                Add UPI or bank details to receive payouts.
              </p>
            )}
          </div>
        </div>
      </div>

      {showProfileModal && (
        <EditProfileModal
          profileUser={profileUser}
          clerkUser={clerkUser}
          onClose={() => setShowProfileModal(false)}
          onSaved={async (updatedUser) => {
            await refreshProfile();
            onProfileUpdated?.(updatedUser);
            setShowProfileModal(false);
          }}
        />
      )}

      {showPayoutModal && (
        <PayoutDetailsModal
          profileUser={profileUser}
          onClose={() => setShowPayoutModal(false)}
          onSaved={async (updatedFields) => {
            await refreshProfile();
            onProfileUpdated?.({ ...profileUser, ...updatedFields });
            setShowPayoutModal(false);
          }}
        />
      )}
    </>
  );
};

const EditProfileModal = ({ profileUser, clerkUser, onClose, onSaved }) => {
  const fileRef = useRef(null);
  const { meta, error: metaError, retry: retryMeta } = usePolicyMeta();
  const platforms = meta?.platforms || [];
  const cities = meta?.cities || [];
  const [form, setForm] = useState({
    name: profileUser?.name || clerkUser?.fullName || "",
    phone: profileUser?.phone || "",
    city: profileUser?.city || "",
    pincode: profileUser?.pincode || "",
    platform: profileUser?.platform || "",
    averageDailyDeliveries: profileUser?.averageDailyDeliveries ?? "",
    workHoursPerDay: profileUser?.workHoursPerDay ?? "",
    lat: profileUser?.location?.lat ?? null,
    lon: profileUser?.location?.lon ?? null
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(
    profileUser?.avatarUrl || clerkUser?.imageUrl || null
  );
  const [locating, setLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState(null);
  const [saving, setSaving] = useState(false);

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file);
      setAvatarFile(file);
      setAvatarPreview(dataUrl);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDetectLocation = async () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setLocating(true);
    try {
      const coords = await getAccurateLocation();
      const lat = coords.latitude;
      const lon = coords.longitude;
      setLocationAccuracy(coords.accuracy ?? null);
      const geo = await reverseGeocode(lat, lon).catch(() => ({ city: "", pincode: "" }));
      const resolved = resolveSupportedCity({
        detectedCity: geo.city,
        lat,
        lon,
        cities
      });
      const resolvedCityName = resolved.city?.name || geo.city;
      setForm((prev) => ({
        ...prev,
        lat,
        lon,
        city: resolvedCityName || prev.city,
        pincode: geo.pincode || prev.pincode
      }));
      const accLabel = formatAccuracy(coords.accuracy);
      if (cities.length > 0 && resolvedCityName && !resolved.city) {
        const issue = formatCityIssue({
          cityName: resolvedCityName,
          lat,
          lon,
          cities
        });
        toast.error(issue || `"${resolvedCityName}" is not a supported city`);
      } else {
        toast.success(
          resolvedCityName
            ? `Location updated (${resolvedCityName}${accLabel ? ` · ${accLabel}` : ""})`
            : accLabel
              ? `Location updated (${accLabel})`
              : "Location updated"
        );
      }
    } catch (err) {
      toast.error(
        err?.message?.includes("denied")
          ? "Allow location permission to auto-detect your work zone"
          : "Unable to get accurate location. Enable GPS/Wi-Fi and retry."
      );
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (avatarFile && clerkUser?.setProfileImage) {
        try {
          await clerkUser.setProfileImage({ file: avatarFile });
        } catch {
          // MongoDB avatarUrl fallback still saves
        }
      }

      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        city: form.city.trim(),
        pincode: form.pincode.trim(),
        platform: form.platform,
        averageDailyDeliveries: Number(form.averageDailyDeliveries),
        workHoursPerDay: Number(form.workHoursPerDay),
        ...(avatarPreview?.startsWith("data:image/") ? { avatarUrl: avatarPreview } : {}),
        ...(form.lat != null && form.lon != null
          ? { location: { lat: Number(form.lat), lon: Number(form.lon) } }
          : {})
      };

      const res = await api.put("/auth/profile", payload);
      toast.success("Profile updated");
      await onSaved(res.data?.user);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-zinc-950/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card-premium relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <h3 className="text-base font-bold text-zinc-950 dark:text-white">Edit Rider Profile</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-6">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Avatar"
                  className="h-16 w-16 rounded-full object-cover ring-2 ring-zinc-200 dark:ring-zinc-700"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-900 text-lg font-bold text-white">
                  {getInitials(form.name)}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-800 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input ref={fileRef} type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </div>
            <div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Upload profile photo
              </button>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                JPG, PNG, or WebP. Automatically resized.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Full Name
              </label>
              <input
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="input-premium"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Phone Number
              </label>
              <input
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="input-premium"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Platform
              </label>
              <select
                value={form.platform}
                onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value }))}
                className="input-premium"
                required
              >
                <option value="">Select platform</option>
                {platforms.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                City
              </label>
              <input
                list="edit-profile-cities"
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                className="input-premium"
                required
              />
              <datalist id="edit-profile-cities">
                {cities.map((c) => {
                  const name = typeof c === "string" ? c : c?.name;
                  return name ? <option key={name} value={name} /> : null;
                })}
              </datalist>
              {metaError && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  Couldn’t load supported cities.{" "}
                  <button type="button" onClick={retryMeta} className="font-semibold underline">
                    Retry
                  </button>
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Pincode
              </label>
              <input
                value={form.pincode}
                onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value }))}
                className="input-premium"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Daily Deliveries
              </label>
              <input
                type="number"
                min="1"
                value={form.averageDailyDeliveries}
                onChange={(e) => setForm((p) => ({ ...p, averageDailyDeliveries: e.target.value }))}
                className="input-premium tabular-nums"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Work Hours / Day
              </label>
              <input
                type="number"
                min="1"
                value={form.workHoursPerDay}
                onChange={(e) => setForm((p) => ({ ...p, workHoursPerDay: e.target.value }))}
                className="input-premium tabular-nums"
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0b0c0e]">
            <div className="text-xs">
              <p className="font-semibold text-zinc-800 dark:text-zinc-200">GPS Coordinates (Auto)</p>
              <p className="font-mono text-zinc-600 dark:text-zinc-400">
                {form.lat != null && form.lon != null
                  ? `${Number(form.lat).toFixed(5)}, ${Number(form.lon).toFixed(5)}${locationAccuracy != null ? ` · ${formatAccuracy(locationAccuracy)}` : ""}`
                  : "Not captured"}
              </p>
              {locationAccuracy > 2000 && (
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Approximate IP/desktop fix — enable Wi-Fi or use a phone for exact GPS.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleDetectLocation}
              disabled={locating}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <LocateFixed className="h-3.5 w-3.5 text-[#c2410c] dark:text-[#fb923c]" />
              {locating ? "Detecting..." : "Refresh GPS"}
            </button>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const PayoutDetailsModal = ({ profileUser, onClose, onSaved }) => {
  const [method, setMethod] = useState(profileUser?.preferredPayoutMethod || "upi");
  const [upiId, setUpiId] = useState(profileUser?.upiId || "");
  const [accountHolderName, setAccountHolderName] = useState(
    profileUser?.bankDetails?.accountHolderName || profileUser?.name || ""
  );
  const [bankName, setBankName] = useState(profileUser?.bankDetails?.bankName || "");
  const [accountNumber, setAccountNumber] = useState(
    profileUser?.bankDetails?.accountNumber || ""
  );
  const [confirmAccountNumber, setConfirmAccountNumber] = useState(
    profileUser?.bankDetails?.accountNumber || ""
  );
  const [ifscCode, setIfscCode] = useState(profileUser?.bankDetails?.ifscCode || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { preferredPayoutMethod: method };
      if (method === "upi") {
        if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId.trim())) {
          toast.error("Enter a valid UPI ID (e.g. name@okhdfcbank)");
          setSaving(false);
          return;
        }
        payload.upiId = upiId.trim();
      } else {
        const cleanAcct = accountNumber.replace(/\s+/g, "");
        if (cleanAcct !== confirmAccountNumber.replace(/\s+/g, "")) {
          toast.error("Account numbers do not match");
          setSaving(false);
          return;
        }
        if (!/^\d{9,18}$/.test(cleanAcct)) {
          toast.error("Account number must be 9 to 18 digits");
          setSaving(false);
          return;
        }
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(ifscCode.trim())) {
          toast.error("Enter a valid 11-character IFSC code (e.g. HDFC0001234)");
          setSaving(false);
          return;
        }
        payload.bankDetails = {
          accountHolderName: accountHolderName.trim(),
          bankName: bankName.trim(),
          accountNumber: cleanAcct,
          ifscCode: ifscCode.trim().toUpperCase()
        };
      }

      const res = await api.put("/payout/details", payload);
      toast.success(
        res.data?.pendingManualCount
          ? `${res.data.message} — ${res.data.pendingManualCount} approved claim(s) ready for admin transfer.`
          : res.data?.message || "Payout details saved"
      );
      await onSaved({
        upiId: res.data?.upiId,
        bankDetails: res.data?.bankDetails,
        preferredPayoutMethod: res.data?.preferredPayoutMethod
      });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save payout details");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-zinc-950/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card-premium relative z-10 w-full max-w-md overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div>
            <h3 className="text-base font-bold text-zinc-950 dark:text-white">
              Payout Account Details
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Admin will use these details to pay approved claims manually.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-100 p-1 dark:bg-[#0b0c0e]">
            <button
              type="button"
              onClick={() => setMethod("upi")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                method === "upi"
                  ? "bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              UPI ID
            </button>
            <button
              type="button"
              onClick={() => setMethod("bank")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                method === "bank"
                  ? "bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Bank Account
            </button>
          </div>

          {method === "upi" ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                UPI ID (VPA)
              </label>
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okhdfcbank"
                className="input-premium font-mono"
                required
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Account Holder Name
                </label>
                <input
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  className="input-premium"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Bank Name
                </label>
                <input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, ICICI"
                  className="input-premium"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Account Number
                </label>
                <input
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  inputMode="numeric"
                  className="input-premium font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Confirm Account Number
                </label>
                <input
                  value={confirmAccountNumber}
                  onChange={(e) => setConfirmAccountNumber(e.target.value)}
                  inputMode="numeric"
                  className="input-premium font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  IFSC Code
                </label>
                <input
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="HDFC0001234"
                  maxLength={11}
                  className="input-premium font-mono uppercase"
                  required
                />
              </div>
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? "Saving..." : `Save ${method === "bank" ? "bank details" : "UPI ID"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfileCard;
