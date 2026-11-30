import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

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
