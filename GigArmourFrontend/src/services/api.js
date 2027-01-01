import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL,
  timeout: 15000,
  withCredentials: true
});

// In-memory access token ONLY — never stored in localStorage or sessionStorage
let inMemoryAccessToken = null;
let fallbackClerkTokenGetter = null;
let refreshHandler = null;
let authFailureHandler = null;
let activityHandler = null;

// Single-flight refresh queue state
let inFlightRefreshPromise = null;

export const setAccessToken = (token) => {
  inMemoryAccessToken = token || null;
};

export const getAccessToken = () => inMemoryAccessToken;

export const clearAccessToken = () => {
  inMemoryAccessToken = null;
};

export const setAuthTokenGetter = (fn) => {
  fallbackClerkTokenGetter = fn;
};

export const setRefreshHandler = (fn) => {
  refreshHandler = fn;
};

export const setAuthFailureHandler = (fn) => {
  authFailureHandler = fn;
};

export const setActivityHandler = (fn) => {
  activityHandler = fn;
};

// Backwards-compatible alias
export const setSessionExpiredHandler = (fn) => {
  authFailureHandler = fn;
};

const isAuthLifecycleUrl = (url = "") =>
  /\/auth\/(refresh|session|logout)(\?|$)/.test(String(url));

api.interceptors.request.use(async (config) => {
  const skipAuthHeader = config?.headers?.["X-Skip-App-Token"] === "1";
  if (skipAuthHeader && config.headers) {
    delete config.headers["X-Skip-App-Token"];
  }

  if (!skipAuthHeader) {
    if (inMemoryAccessToken) {
      config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
    } else if (fallbackClerkTokenGetter) {
      try {
        const clerkToken = await fallbackClerkTokenGetter();
        if (clerkToken) {
          config.headers.Authorization = `Bearer ${clerkToken}`;
        }
      } catch {
        // Proceed without Authorization header
      }
    }
  }

  if (activityHandler && !isAuthLifecycleUrl(config.url) && !/\/auth\/(ping|heartbeat)/.test(String(config.url || ""))) {
    try {
      activityHandler();
    } catch {
      // Never block outgoing requests
    }
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    if (/\/auth\/refresh(\?|$)/.test(String(response?.config?.url || "")) &&
        response?.data?.authenticated === false) {
      clearAccessToken();
    }
    return response;
  },
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const code = error?.response?.data?.code;

    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isAuthLifecycleUrl(originalRequest.url) ||
      !refreshHandler
    ) {
      return Promise.reject(error);
    }

    // Hard server-side invalidations — do not retry refresh
    if (
      ["TOKEN_REUSE_DETECTED", "SESSION_REVOKED", "SESSION_IDLE_TIMEOUT", "SESSION_ABSOLUTE_EXPIRED"].includes(
        code
      )
    ) {
      clearAccessToken();
      authFailureHandler?.(code);
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    if (!inFlightRefreshPromise) {
      inFlightRefreshPromise = Promise.resolve()
        .then(() => refreshHandler())
        .then((newToken) => {
          if (!newToken) {
            throw new Error("Refresh did not return an access token");
          }
          setAccessToken(newToken);
          return newToken;
        })
        .catch((refreshErr) => {
          clearAccessToken();
          const failCode = refreshErr?.response?.data?.code || code || "SESSION_EXPIRED";
          authFailureHandler?.(failCode);
          throw refreshErr;
        })
        .finally(() => {
          inFlightRefreshPromise = null;
        });
    }

    try {
      const freshToken = await inFlightRefreshPromise;
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${freshToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
  }
);

export const resetInterceptorStateForTests = () => {
  inMemoryAccessToken = null;
  inFlightRefreshPromise = null;
};

export default api;
