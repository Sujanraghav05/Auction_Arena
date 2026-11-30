import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_URL, errorText } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { loginWithCredentials, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "", password: "", confirmPassword: "", name: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const googleError = new URLSearchParams(window.location.search).get("google_error");
    if (googleError) {
      setError(googleError);
      window.history.replaceState(null, "", "/login");
    }
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (mode === "register" && form.password !== form.confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") await loginWithCredentials(form.email, form.password);
      else await register(form);
      navigate("/");
    } catch (requestError) {
      setError(errorText(requestError, "Could not sign in"));
    } finally {
      setBusy(false);
    }
  }

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <div className="mx-auto mt-12 max-w-sm px-4">
      <div className="panel p-6">
        <h1 className="mb-4 font-poster text-2xl uppercase"><span className="gold-text">{mode === "login" ? "Login" : "Create account"}</span></h1>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {mode === "register" && <input required placeholder="Your name" className="input" value={form.name} onChange={set("name")} autoComplete="name" />}
          <input required placeholder="Email" type="email" className="input" value={form.email} onChange={set("email")} autoComplete="email" />
          <input required placeholder="Password (6+ characters)" type="password" className="input" value={form.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          {mode === "register" && <input required placeholder="Confirm password" type="password" className="input" value={form.confirmPassword} onChange={set("confirmPassword")} autoComplete="new-password" />}
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <button disabled={busy} className="btn btn-gold">{busy ? "Please wait..." : mode === "login" ? "Login" : "Register"}</button>
          <button type="button" className="btn border border-white/20 bg-white text-black" onClick={() => { window.location.href = `${API_URL}/api/auth/google`; }}>
            Continue with Google
          </button>
        </form>
        <button type="button" className="mt-3 text-sm text-white/70 underline" onClick={() => { setMode(mode === "login" ? "register" : "login"); setForm({ ...form, confirmPassword: "" }); setError(""); }}>
          {mode === "login" ? "Need an account? Register" : "Have an account? Login"}
        </button>
        <p className="mt-4 text-xs text-white/50">
          You stay logged in on this device until you press Logout. New accounts are viewers; an admin gives team captains their team access.
        </p>
      </div>
    </div>
  );
}
