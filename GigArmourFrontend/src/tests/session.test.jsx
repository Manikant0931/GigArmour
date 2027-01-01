import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";

import api, {
  getAccessToken,
  resetInterceptorStateForTests,
  setAccessToken,
  setAuthFailureHandler,
  setRefreshHandler
} from "../services/api";
import { useFormDraft } from "../hooks/useFormDraft";
import AdminIdleModal from "../components/AdminIdleModal";

// Mock @clerk/react so AuthProvider tests run deterministically in jsdom
const mockClerkSignOut = vi.fn().mockResolvedValue(undefined);
vi.mock("@clerk/react", () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    sessionId: null,
    getToken: vi.fn().mockResolvedValue(null),
    signOut: mockClerkSignOut
  }),
  useUser: () => ({ user: null })
}));

// Simple in-memory BroadcastChannel polyfill for jsdom cross-tab tests
class MockBroadcastChannel {
  static channels = new Map();
  constructor(name) {
    this.name = name;
    this.onmessage = null;
    if (!MockBroadcastChannel.channels.has(name)) {
      MockBroadcastChannel.channels.set(name, new Set());
    }
    MockBroadcastChannel.channels.get(name).add(this);
  }
  postMessage(data) {
    const peers = MockBroadcastChannel.channels.get(this.name) || new Set();
    for (const peer of peers) {
      if (peer !== this && typeof peer.onmessage === "function") {
        peer.onmessage({ data });
      }
    }
  }
  close() {
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }
  static reset() {
    MockBroadcastChannel.channels.clear();
  }
}

describe("Role-Based Session Lifecycle (Frontend)", () => {
  const originalAdapter = api.defaults.adapter;
  const originalBroadcastChannel = globalThis.BroadcastChannel;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    MockBroadcastChannel.reset();
    globalThis.BroadcastChannel = MockBroadcastChannel;
    resetInterceptorStateForTests();
    mockClerkSignOut.mockClear();
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    globalThis.BroadcastChannel = originalBroadcastChannel;
    setRefreshHandler(null);
    setAuthFailureHandler(null);
    vi.useRealTimers();
  });

  it("queues concurrent 401 requests behind a single /auth/refresh promise and replays them", async () => {
    setAccessToken("expired_token");

    const refreshMock = vi.fn(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve("fresh_token_xyz"), 25);
        })
    );
    setRefreshHandler(refreshMock);

    const seenAuthHeaders = [];
    api.defaults.adapter = async (config) => {
      const auth = config.headers?.Authorization;
      seenAuthHeaders.push(`${config.url}:${auth}`);

      if (auth === "Bearer expired_token") {
        throw new AxiosError(
          "Unauthorized",
          "ERR_BAD_REQUEST",
          config,
          {},
          {
            status: 401,
            statusText: "Unauthorized",
            headers: {},
            config,
            data: { code: "ACCESS_TOKEN_EXPIRED", error: "Access token expired" }
          }
        );
      }

      return {
        data: { ok: true, url: config.url },
        status: 200,
        statusText: "OK",
        headers: {},
        config
      };
    };

    const [r1, r2, r3] = await Promise.all([
      api.get("/claims/my-claims"),
      api.get("/policies/active"),
      api.get("/auth/me")
    ]);

    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("fresh_token_xyz");
    expect(r1.data).toEqual({ ok: true, url: "/claims/my-claims" });
    expect(r2.data).toEqual({ ok: true, url: "/policies/active" });
    expect(r3.data).toEqual({ ok: true, url: "/auth/me" });
    expect(seenAuthHeaders.filter((h) => h.includes("Bearer fresh_token_xyz")).length).toBe(3);
  });

  it("does not replay a request when refresh reports an anonymous session", async () => {
    setAccessToken("expired_token");
    const refreshMock = vi.fn().mockResolvedValue(null);
    const authFailureMock = vi.fn();
    setRefreshHandler(refreshMock);
    setAuthFailureHandler(authFailureMock);
    api.defaults.adapter = async (config) => {
      if (config.headers?.Authorization === "Bearer expired_token") {
        throw new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, {}, {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          config,
          data: {}
        });
      }

      return {
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config
      };
    };

    await expect(api.get("/claims/my-claims")).rejects.toThrow(
      "Refresh did not return an access token"
    );
    expect(refreshMock).toHaveBeenCalledOnce();
    expect(authFailureMock).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
  });

  it("clears frontend auth state for an anonymous refresh response", async () => {
    const { AuthProvider, useAuth } = await import("../context/AuthContext");
    setAccessToken("stale_token");
    api.defaults.adapter = async (config) => {
      if (config.url === "/claims/my-claims") {
        throw new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, {}, {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          config,
          data: {}
        });
      }

      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { authenticated: false, accessToken: null }
      };
    };

    const TestConsumer = () => {
      const auth = useAuth();
      return <div data-testid="auth-status">{auth.status}</div>;
    };

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent("unauthenticated")
    );
    expect(getAccessToken()).toBeNull();

    await expect(api.get("/claims/my-claims")).rejects.toThrow(
      "Refresh did not return an access token"
    );
    expect(getAccessToken()).toBeNull();
    expect(screen.getByTestId("auth-status")).toHaveTextContent("unauthenticated");
  });

  it("triggers admin 60s countdown modal immediately on visibilitychange after 19m+ idle", async () => {
    const { AuthProvider, useAuth, ADMIN_WARNING_AT_MS } = await import("../context/AuthContext");

    let currentNow = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => currentNow);

    api.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: {
            accessToken: "admin_jwt_1",
            user: { _id: "a1", role: "admin", email: "admin@gigarmour.test", isOnboarded: true },
            isOnboarded: true,
            session: { id: "sess_admin", role: "admin" }
          }
        };
      }
      return { status: 200, statusText: "OK", headers: {}, config, data: {} };
    };

    const TestConsumer = () => {
      const auth = useAuth();
      return (
        <>
          <div data-testid="status">{auth.status}</div>
          <AdminIdleModal
            open={auth.idleWarningOpen}
            secondsLeft={auth.idleSecondsLeft}
            extending={auth.extendingSession}
            onStaySignedIn={auth.staySignedIn}
            onLogout={auth.logoutNow}
          />
        </>
      );
    };

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // Advance clock to 19m15s (45s remaining) and simulate returning from a throttled background tab
    currentNow += ADMIN_WARNING_AT_MS + 15_000;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible"
    });

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText(/45s/i)).toBeInTheDocument();
    });

    // Clicking Stay Signed In calls refresh and dismisses the modal
    fireEvent.click(screen.getByRole("button", { name: /stay signed in/i }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    vi.restoreAllMocks();
  });

  it("logs out immediately when a sibling tab broadcasts LOGOUT on gigarmour_auth", async () => {
    const { AuthProvider, useAuth } = await import("../context/AuthContext");

    api.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: {
            accessToken: "rider_jwt_1",
            user: { _id: "r1", role: "rider", email: "rider@gigarmour.test", isOnboarded: true },
            isOnboarded: true,
            session: { id: "sess_rider", role: "rider" }
          }
        };
      }
      return { status: 200, statusText: "OK", headers: {}, config, data: {} };
    };

    const TestConsumer = () => {
      const auth = useAuth();
      return <div data-testid="auth-status">{auth.status}</div>;
    };

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("auth-status")).toHaveTextContent("authenticated")
    );
    expect(getAccessToken()).toBe("rider_jwt_1");

    const siblingTab = new BroadcastChannel("gigarmour_auth");
    await act(async () => {
      siblingTab.postMessage({ type: "LOGOUT", expired: false });
    });
    siblingTab.close();

    await waitFor(() => {
      expect(screen.getByTestId("auth-status")).toHaveTextContent("unauthenticated");
      expect(getAccessToken()).toBeNull();
    });
  });

  it("restores form draft across remounts (F5 refresh) and clears automatically on submit", () => {
    const draftKey = "claim-appeal:claim_123";
    const initial = { reason: "", evidenceNotes: "" };

    const first = renderHook(() => useFormDraft(draftKey, initial));
    act(() => {
      first.result.current[1]({
        reason: "Heavy rainfall flooded my delivery route for 2 hours.",
        evidenceNotes: "Zomato app offline screenshot available"
      });
    });
    expect(JSON.parse(localStorage.getItem(`gigarmour_draft:${draftKey}`))).toEqual({
      reason: "Heavy rainfall flooded my delivery route for 2 hours.",
      evidenceNotes: "Zomato app offline screenshot available"
    });
    first.unmount();

    // Simulate page refresh by mounting a fresh hook instance with empty initial state
    const second = renderHook(() => useFormDraft(draftKey, initial));
    expect(second.result.current[0]).toEqual({
      reason: "Heavy rainfall flooded my delivery route for 2 hours.",
      evidenceNotes: "Zomato app offline screenshot available"
    });

    // Simulate form submission clearing the draft
    act(() => {
      second.result.current[2]();
    });
    expect(second.result.current[0]).toEqual(initial);
    expect(localStorage.getItem(`gigarmour_draft:${draftKey}`)).toBeNull();
  });
});
