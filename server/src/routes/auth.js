import { Router } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

function firstClientUrl() {
  return String(process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((url) => url.trim().replace(/\/$/, ""))
    .find(Boolean) || "http://localhost:5173";
}

function googleStateFromCookie(req) {
  const pair = (req.headers.cookie || "")
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("google_oauth_state="));
  return pair ? decodeURIComponent(pair.slice("google_oauth_state=".length)) : "";
}

router.get("/google", (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const callbackUrl = process.env.GOOGLE_CALLBACK_URL;
  if (!clientId || !callbackUrl || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(503).json({ error: "Google sign-in is not configured" });
  }

  const state = jwt.sign(
    { purpose: "google-oauth", nonce: crypto.randomUUID() },
    process.env.JWT_SECRET,
    { expiresIn: "10m" }
  );
  res.cookie("google_oauth_state", state, {
    httpOnly: true,
    secure: callbackUrl.startsWith("https://"),
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
    path: "/api/auth/google/callback",
  });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state,
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

router.get("/google/callback", async (req, res) => {
  const clientUrl = firstClientUrl();
  const callbackUrl = process.env.GOOGLE_CALLBACK_URL || "";
  res.clearCookie("google_oauth_state", {
    httpOnly: true,
    secure: callbackUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/google/callback",
  });
  const redirectError = (message) =>
    res.redirect(`${clientUrl}/login?google_error=${encodeURIComponent(message)}`);

  try {
    const { code, state } = req.query;
    if (!code || !state) return redirectError("Google sign-in was cancelled");

    try {
      if (String(state) !== googleStateFromCookie(req)) {
        return redirectError("Google sign-in session expired");
      }
      const payload = jwt.verify(String(state), process.env.JWT_SECRET);
      if (payload?.purpose !== "google-oauth") throw new Error("Invalid OAuth state");
    } catch {
      return redirectError("Google sign-in session expired");
    }

    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !callbackUrl) {
      return redirectError("Google sign-in is not configured");
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callbackUrl,
        grant_type: "authorization_code",
      }),
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.access_token) {
      return redirectError("Could not verify your Google account");
    }

    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || !profile.email || !profile.email_verified || !profile.sub) {
      return redirectError("Could not get your Google profile");
    }

    const email = String(profile.email).trim().toLowerCase();
    let user = await prisma.user.findUnique({ where: { googleId: profile.sub } });
    if (!user) {
      user = await prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
      });
    }

    if (user) {
      if (!user.googleId) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { googleId: profile.sub },
        });
      }
    } else {
      user = await prisma.user.create({
        data: {
          email,
          name: String(profile.name || email.split("@")[0]).trim(),
          googleId: profile.sub,
          role: "VIEWER",
        },
      });
    }

    const appToken = signToken(user);
    res.redirect(`${clientUrl}/login#google_token=${encodeURIComponent(appToken)}&google_user=${encodeURIComponent(JSON.stringify(safeUser(user)))}`);
  } catch (error) {
    console.error("Google OAuth callback failed:", error);
    return redirectError("Google sign-in failed");
  }
});

// Register: role defaults to VIEWER. Only an admin can promote someone to TEAM or ADMIN.
router.post("/register", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const confirmPassword = String(req.body.confirmPassword || "");
    const name = String(req.body.name || "").trim();
    if (!email || !password || !name) {
      return res.status(400).json({ error: "Name, email and password are required" });
    }
    if (!confirmPassword) {
      return res.status(400).json({ error: "Confirm password is required" });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: "Passwords do not match" });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }
    const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    if (existing) return res.status(409).json({ error: "Email already registered" });

    const hashed = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email, password: hashed, name, role: "VIEWER" },
    });
    res.json({ token: signToken(user), user: safeUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Registration failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });
    if (!user.password) return res.status(401).json({ error: "This account uses Google sign-in" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    res.json({ token: signToken(user), user: safeUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Login failed" });
  }
});

// Lets the site refresh the logged-in user's role/team (an admin may have changed it).
router.get("/me", requireAuth, async (req, res) => {
  res.json({ user: req.user });
});

// No expiresIn: this token never expires. It only carries the user id, because the role and
// team are looked up from the database on every request (see middleware/auth.js).
function signToken(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET);
}

function safeUser(user) {
  const { password, ...rest } = user;
  return rest;
}

export default router;
