import { useCallback, useEffect, useState } from "react";

import { fetchPolicyMeta, getCachedPolicyMeta } from "../services/policyMeta";

const usePolicyMeta = () => {
  const [meta, setMeta] = useState(getCachedPolicyMeta);
  const [loading, setLoading] = useState(!getCachedPolicyMeta());
  const [error, setError] = useState(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      setMeta(await fetchPolicyMeta({ force }));
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getCachedPolicyMeta()) {
      load();
    }
  }, [load]);

  const retry = useCallback(() => load(true), [load]);

  return { meta, loading, error, retry };
};

export default usePolicyMeta;
