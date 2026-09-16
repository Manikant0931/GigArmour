import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, CloudLightning, Zap } from "lucide-react";
import api from "../api/axios";

const WeatherTriggerPanel = () => {
  const [activeCities, setActiveCities] = useState([]);
  const [conditions, setConditions] = useState([]);
  const [selectedCity, setSelectedCity] = useState("");
  const [selectedCondition, setSelectedCondition] = useState("");
  const [selectedValue, setSelectedValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [citiesRes, metaRes] = await Promise.all([
          api.get("/weather/active-cities"),
          api.get("/policies/meta")
        ]);

        const citiesWithPolicies = citiesRes.data?.cities || [];
        setActiveCities(citiesWithPolicies);

        const activeCity = citiesWithPolicies.find((c) => c.isActive);
        if (activeCity) {
          setSelectedCity(activeCity.name);
        }

        const triggerList = Object.entries(metaRes.data?.triggers || {}).map(([id, t]) => ({
          id,
          label: t.label || id,
          unit: t.unit || "",
          threshold: t.threshold
        }));
        setConditions(triggerList);
        if (triggerList.length > 0) {
          setSelectedCondition(triggerList[0].id);
        }
      } catch (error) {
        console.error("Error loading trigger panel data:", error);
        toast.error("Failed to load cities and trigger metadata");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleTriggerWeather = async () => {
    if (!selectedCity) {
      toast.error("Please select a city");
      return;
    }

    if (!selectedValue) {
      toast.error("Please enter a value");
      return;
    }

    try {
      setTriggering(true);
      setResult(null);

      const response = await api.post("/weather/simulate", {
        city: selectedCity,
        condition: selectedCondition,
        value: Number(selectedValue)
      });

      const data = response.data;
      setResult(data);

      if (data.results?.claimsCreated > 0) {
        toast.success(`${data.results.claimsCreated} claim(s) created!`);
      } else {
        toast.error("No claims created — check diagnostics");
      }
    } catch (error) {
      console.error("Weather trigger error:", error);
      toast.error(error.response?.data?.message || "Weather trigger failed");
    } finally {
      setTriggering(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-32 items-center justify-center rounded-2xl bg-zinc-50 dark:bg-zinc-950/50">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading active cities...</p>
      </div>
    );
  }

  const selectedConditionObj = conditions.find((c) => c.id === selectedCondition);
  const activeCount = activeCities.filter((c) => c.isActive).length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-[#fb923c] dark:bg-[#ea580c]/20">
            <CloudLightning className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Weather Trigger Control Panel
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Admin simulator · {activeCount} cit{activeCount === 1 ? "y" : "ies"} with active policies
            </p>
          </div>
        </div>
        <span className="rounded-full bg-orange-50 px-3 py-1 text-[11px] font-semibold text-[#c2410c] ring-1 ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-200">
          Admin Only
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Target City
          </label>
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="input-premium py-2.5"
          >
            <option value="">Choose City</option>
            {activeCities
              .filter((city) => city.isActive)
              .map((city) => (
                <option key={city.name} value={city.name}>
                  {city.name}
                  {city.activePolicies > 0 ? ` (${city.activePolicies} policy)` : ""}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Condition
          </label>
          <select
            value={selectedCondition}
            onChange={(e) => setSelectedCondition(e.target.value)}
            className="input-premium py-2.5"
          >
            {conditions.map((condition) => (
              <option key={condition.id} value={condition.id}>
                {condition.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Value ({selectedConditionObj?.unit || "unit"})
          </label>
          <input
            type="number"
            value={selectedValue}
            onChange={(e) => setSelectedValue(e.target.value)}
            placeholder={
              selectedConditionObj?.threshold != null
                ? `Threshold: ${selectedConditionObj.threshold}`
                : "Enter value"
            }
            className="input-premium tabular-nums py-2.5"
          />
        </div>

        <div className="flex items-end">
          <button
            onClick={handleTriggerWeather}
            disabled={triggering || !selectedCity || !selectedCondition}
            className="btn-primary w-full py-2.5"
          >
            <Zap className="h-4 w-4 text-[#fb923c] dark:text-zinc-950" />
            {triggering ? "Triggering..." : "Trigger Event"}
          </button>
        </div>
      </div>

      {result && (
        <div className="mt-5 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-5 dark:border-white/10 dark:bg-zinc-950/50">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Policies Scanned
              </p>
              <p className="font-display tabular-nums mt-1 text-2xl font-bold text-zinc-950 dark:text-white">
                {result.results?.policiesScanned || 0}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Claims Created
              </p>
              <p className="font-display tabular-nums mt-1 text-2xl font-bold text-[#c2410c] dark:text-[#fb923c]">
                {result.results?.claimsCreated || 0}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                City
              </p>
              <p className="font-display mt-1 text-xl font-bold text-zinc-950 dark:text-white">
                {result.simulation?.city}
              </p>
            </div>
          </div>

          {result.results?.claimStatuses && (
            <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-zinc-900/80">
              <p className="mb-2 font-semibold uppercase tracking-wider text-zinc-400">
                Claim Statuses
              </p>
              <div className="flex flex-wrap gap-3">
                {Object.entries(result.results.claimStatuses).map(([status, count]) => (
                  <span key={status} className="text-zinc-600 dark:text-zinc-300">
                    {status.replace(/([A-Z])/g, " $1").trim()}:{" "}
                    <strong className="tabular-nums text-zinc-950 dark:text-white">{count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.results?.claimedUsers?.length > 0 && (
            <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-white/10 dark:bg-zinc-900/80">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Affected Riders
              </p>
              <div className="space-y-1">
                {result.results.claimedUsers.map((user, idx) => (
                  <p key={idx} className="text-xs text-zinc-600 dark:text-zinc-300">
                    {user.user_email} — {user.claims_created} claim(s)
                  </p>
                ))}
              </div>
            </div>
          )}

          {result.diagnostics && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-zinc-300 bg-zinc-100 p-3.5 dark:border-zinc-700 dark:bg-zinc-500/10">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-800 dark:text-zinc-200" />
              <div className="text-xs text-zinc-800 dark:text-zinc-200">
                <p className="font-semibold">No Claims Created</p>
                <p className="mt-0.5">{result.diagnostics.warning}</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                  {result.diagnostics.nextSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {activeCities.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4 dark:border-white/10">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Monitored Cities:
          </span>
          {activeCities.map((city) => (
            <span
              key={city.name}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                city.isActive
                  ? "bg-orange-50 text-[#c2410c] ring-1 ring-orange-200 dark:bg-[#ea580c]/15 dark:text-[#fb923c] dark:ring-orange-200"
                  : "bg-zinc-100 text-zinc-500 dark:bg-white/5 dark:text-zinc-400"
              }`}
            >
              {city.isActive && <CheckCircle2 className="h-3 w-3" />}
              {city.name}
              {city.isActive && ` (${city.activePolicies})`}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export default WeatherTriggerPanel;
