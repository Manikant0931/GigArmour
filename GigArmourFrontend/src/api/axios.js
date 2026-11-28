import axios from "axios";

// Get API URL from environment variable or use localhost as fallback
const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: baseURL,
  timeout: 15000
});

let authTokenGetter = null;
let sessionExpiredHandler = null;

export const setAuthTokenGetter = (fn) => {
  authTokenGetter = fn;
};

export const setSessionExpiredHandler = (fn) => {
  sessionExpiredHandler = fn;
};

api.interceptors.request.use(async (config) => {
  if (authTokenGetter) {
    try {
      const token = await authTokenGetter();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Token not available; proceed without Authorization header
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error?.response?.status === 401 &&
      error?.response?.data?.code === "SESSION_EXPIRED" &&
      sessionExpiredHandler
    ) {
      sessionExpiredHandler();
    }
    return Promise.reject(error);
  }
);

export default api;
