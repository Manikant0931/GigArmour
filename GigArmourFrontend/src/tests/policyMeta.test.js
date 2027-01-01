import { afterEach, describe, expect, it, vi } from "vitest";

import api from "../api/axios";
import { fetchPolicyMeta } from "../services/policyMeta";

describe("policy metadata cache", () => {
  const originalGet = api.get;

  afterEach(() => {
    api.get = originalGet;
  });

  it("shares concurrent requests, caches success, and allows retry after failure", async () => {
    const meta = { cities: [{ name: "Mumbai" }] };
    api.get = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ data: meta });

    await expect(fetchPolicyMeta()).rejects.toThrow("offline");

    const [first, second] = await Promise.all([
      fetchPolicyMeta(),
      fetchPolicyMeta()
    ]);

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledWith("/policies/meta");
    expect(first).toBe(meta);
    expect(second).toBe(meta);
    await expect(fetchPolicyMeta()).resolves.toBe(meta);
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
