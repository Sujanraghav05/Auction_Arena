import { createContext, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api.js";

const AuthContext = createContext(null);

function readSavedUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(readSavedUser);
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem("token")));

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const googleToken = hash.get("google_token");
    const googleUser = hash.get("google_user");
    const googleError = hash.get("google_error");
    if (googleError) {
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    if (!googleToken || !googleUser) return;
    try {
      const savedUser = JSON.parse(googleUser);
      localStorage.setItem("token", googleToken);
      localStorage.setItem("user", JSON.stringify(savedUser));
      setToken(googleToken);
      setUser(savedUser);
      navigate("/", { replace: true });
    } catch {
      navigate("/login", { replace: true });
    }
  }, [navigate]);

  // The saved login never expires, but an admin may have changed this person's role since.
  // Ask the server for the current role and team.
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    api.get("/api/auth/me")
      .then(({ data }) => {
        if (!active) return;
        localStorage.setItem("user", JSON.stringify(data.user));
        setUser(data.user);
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token]);

  function login(data) {
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setToken(null);
    setUser(null);
  }

  async function register(payload) {
    const { data } = await api.post("/api/auth/register", payload);
    login(data);
  }

  async function loginWithCredentials(email, password) {
    const { data } = await api.post("/api/auth/login", { email, password });
    login(data);
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, register, loginWithCredentials }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
