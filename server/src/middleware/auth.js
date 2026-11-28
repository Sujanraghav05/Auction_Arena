import jwt from "jsonwebtoken";
import prisma from "../db.js";

const USER_SELECT = { id: true, email: true, name: true, role: true, teamId: true };

// Tokens never expire (the client asked for that), so the token only proves WHO the person is.
// Their role and team are always read fresh from the database. That way, demoting an admin or
// moving a captain to another team takes effect immediately even though old tokens stay valid.
export async function resolveUserFromToken(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET);
  if (!payload?.id) throw new Error("Invalid token");
  const user = await prisma.user.findUnique({ where: { id: payload.id }, select: USER_SELECT });
  if (!user) throw new Error("Account no longer exists");
  return user;
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing auth token" });
  }
  try {
    req.user = await resolveUserFromToken(header.split(" ")[1]);
    next();
  } catch (error) {
    if (error?.name === "JsonWebTokenError" || error?.message === "Invalid token" || error?.message === "Account no longer exists") {
      return res.status(401).json({ error: "Please log in again" });
    }
    console.error("Auth check failed:", error);
    return res.status(500).json({ error: "Could not verify your login" });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Not allowed" });
    }
    next();
  };
}
