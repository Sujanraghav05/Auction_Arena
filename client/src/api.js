import axios from "axios";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/$/, "");

// Uploaded player photos are served by the backend; everything else is already a full link
// (or a file bundled with the website, like /sponsors/star-sports.png).
export function assetUrl(url) {
  if (!url) return "";
  return url.startsWith("/api/") ? `${API_URL}${url}` : url;
}

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Tokens never expire, so a 401 only happens if the account was deleted or the server's
// JWT_SECRET changed. Clear the stale login and send the person to the login page.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginCall = error.config?.url?.includes("/api/auth/login") || error.config?.url?.includes("/api/auth/register");
    if (error.response?.status === 401 && localStorage.getItem("token") && !isLoginCall) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      if (window.location.pathname !== "/login") window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export function errorText(error, fallback = "Something went wrong") {
  return error?.response?.data?.error || (error?.request ? "Could not reach the server. Please try again." : error?.message) || fallback;
}

export default api;
