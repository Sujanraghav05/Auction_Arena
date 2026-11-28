import { Router } from "express";
import prisma from "../db.js";

const router = Router();

// Lets a client that just joined (or refreshed) find the active season.
// The live bidding itself runs over Socket.IO (src/socket.js).
router.get("/state", async (req, res) => {
  const season = await prisma.season.findFirst({ where: { isActive: true } });
  if (!season) return res.json({ season: null });
  const teams = await prisma.team.findMany({ where: { seasonId: season.id } });
  res.json({ season, teams });
});

export default router;
