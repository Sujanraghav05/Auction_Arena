import { Router } from "express";
import prisma from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { FIXED_SLOTS, MIN_PLAYER_PRICE } from "../lib/constants.js";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN")];

function wholeNumber(value, label, { min = 0, max = 10_000_000 } = {}) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    const error = new Error(`${label} must be a whole number between ${min} and ${max}`);
    error.isValidation = true;
    throw error;
  }
  return n;
}

function readPointsRules(body, current = {}) {
  const totalPoints = wholeNumber(body.totalPoints ?? current.totalPoints ?? 50000, "Total points", { min: 1 });
  const fixedPoints = wholeNumber(body.fixedPoints ?? current.fixedPoints ?? 20000, "Captain + icon points", { min: 0 });
  const squadSize = wholeNumber(body.squadSize ?? current.squadSize ?? 11, "Squad size", { min: FIXED_SLOTS + 1, max: 40 });
  if (fixedPoints >= totalPoints) {
    const error = new Error("Captain + icon points must be less than the total points");
    error.isValidation = true;
    throw error;
  }
  return { totalPoints, fixedPoints, squadSize, budget: totalPoints - fixedPoints };
}

function sendError(res, error, fallback) {
  if (error.isValidation) return res.status(400).json({ error: error.message });
  console.error(fallback, error);
  return res.status(500).json({ error: fallback });
}

// ---- Seasons ----

router.get("/seasons", async (req, res) => {
  const seasons = await prisma.season.findMany({ orderBy: { createdAt: "desc" } });
  res.json(seasons);
});

router.post("/seasons", ...admin, async (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Season name is required" });
  const season = await prisma.season.create({ data: { name } });
  res.status(201).json(season);
});

router.patch("/seasons/:id", ...admin, async (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Season name is required" });
  try {
    const season = await prisma.season.update({
      where: { id: req.params.id },
      data: { name },
    });
    res.json(season);
  } catch (error) {
    if (error.code === "P2025") return res.status(404).json({ error: "Season not found" });
    sendError(res, error, "Could not update the season");
  }
});

// Mark one season active, deactivate the rest (only one live auction season at a time)
router.post("/seasons/:id/activate", ...admin, async (req, res) => {
  const season = await prisma.$transaction(async (tx) => {
    const target = await tx.season.findUnique({ where: { id: req.params.id } });
    if (!target) return null;
    await tx.season.updateMany({ where: { id: { not: target.id }, isActive: true }, data: { isActive: false } });
    return tx.season.update({ where: { id: target.id }, data: { isActive: true } });
  });
  if (!season) return res.status(404).json({ error: "Season not found" });
  res.json(season);
});

// ---- Points table (public) ----
// For every team: points used, players bought, points left and players still pending.
router.get("/points", async (req, res) => {
  try {
    const { seasonId } = req.query;
    const season = seasonId
      ? await prisma.season.findUnique({ where: { id: seasonId } })
      : (await prisma.season.findFirst({ where: { isActive: true } })) ||
        (await prisma.season.findFirst({ orderBy: { createdAt: "desc" } }));
    if (!season) return res.json({ season: null, teams: [], summary: null });

    const [teams, sold, counts] = await Promise.all([
      prisma.team.findMany({ where: { seasonId: season.id }, orderBy: { name: "asc" } }),
      prisma.auctionResult.findMany({
        where: { seasonId: season.id, status: "SOLD", teamId: { not: null } },
        select: { teamId: true, soldPrice: true, soldAt: true, player: { select: { id: true, name: true, category: true } } },
        orderBy: { soldAt: "asc" },
      }),
      prisma.auctionResult.groupBy({ by: ["status"], where: { seasonId: season.id }, _count: { _all: true } }),
    ]);

    const squads = new Map();
    for (const row of sold) {
      if (!squads.has(row.teamId)) squads.set(row.teamId, []);
      squads.get(row.teamId).push({ id: row.player.id, name: row.player.name, category: row.player.category, soldPrice: row.soldPrice });
    }

    const rows = teams.map((team) => {
      const players = squads.get(team.id) || [];
      const auctionSlots = Math.max(0, team.squadSize - FIXED_SLOTS);
      const pending = Math.max(0, auctionSlots - players.length);
      return {
        id: team.id,
        name: team.name,
        shortName: team.shortName,
        captainName: team.captainName,
        iconName: team.iconName,
        totalPoints: team.totalPoints,
        fixedPoints: team.fixedPoints,
        auctionBudget: team.budget,
        pointsUsed: team.budget - team.purseLeft,
        pointsLeft: team.purseLeft,
        squadSize: team.squadSize,
        auctionSlots,
        playersBought: players.length,
        playersPending: pending,
        squadCount: players.length + FIXED_SLOTS,
        // The most this team may bid right now while still being able to fill its squad.
        maxBid: Math.max(0, team.purseLeft - Math.max(0, pending - 1) * MIN_PLAYER_PRICE),
        players,
      };
    });

    const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
    res.json({
      season: { id: season.id, name: season.name, isActive: season.isActive },
      teams: rows,
      summary: {
        totalPlayers: counts.reduce((sum, c) => sum + c._count._all, 0),
        sold: byStatus.SOLD || 0,
        unsold: byStatus.UNSOLD || 0,
        inPool: byStatus.UNSOLD_POOL || 0,
        live: byStatus.IN_AUCTION || 0,
      },
    });
  } catch (error) {
    sendError(res, error, "Could not load the points table");
  }
});

// ---- Teams ----

router.get("/", async (req, res) => {
  const { seasonId } = req.query;
  const teams = await prisma.team.findMany({
    where: seasonId ? { seasonId } : undefined,
    orderBy: { name: "asc" },
  });
  res.json(teams);
});

router.get("/:id", async (req, res) => {
  const team = await prisma.team.findUnique({
    where: { id: req.params.id },
    include: { results: { include: { player: { select: { id: true, name: true, category: true } }, season: true } } },
  });
  if (!team) return res.status(404).json({ error: "Team not found" });
  res.json(team);
});

router.post("/", ...admin, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const shortName = String(req.body.shortName || "").trim();
    const { seasonId } = req.body;
    if (!name || !shortName || !seasonId) {
      return res.status(400).json({ error: "Team name, short name and season are required" });
    }
    const season = await prisma.season.findUnique({ where: { id: seasonId } });
    if (!season) return res.status(404).json({ error: "Season not found" });

    const rules = readPointsRules(req.body);
    const team = await prisma.team.create({
      data: {
        name,
        shortName,
        seasonId,
        captainName: String(req.body.captainName || "").trim() || null,
        iconName: String(req.body.iconName || "").trim() || null,
        ...rules,
        purseLeft: rules.budget,
      },
    });
    res.status(201).json(team);
  } catch (error) {
    sendError(res, error, "Could not create the team");
  }
});

router.put("/:id", ...admin, async (req, res) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({ where: { id: req.params.id } });
      if (!team) return { notFound: true };

      const data = {};
      if (req.body.name !== undefined) data.name = String(req.body.name).trim() || team.name;
      if (req.body.shortName !== undefined) data.shortName = String(req.body.shortName).trim() || team.shortName;
      if (req.body.captainName !== undefined) data.captainName = String(req.body.captainName).trim() || null;
      if (req.body.iconName !== undefined) data.iconName = String(req.body.iconName).trim() || null;

      const rules = readPointsRules(req.body, team);
      const spent = team.budget - team.purseLeft;
      if (rules.budget < spent) {
        const error = new Error("Auction points cannot be lower than the points this team has already spent");
        error.isValidation = true;
        throw error;
      }
      const bought = await tx.auctionResult.count({ where: { teamId: team.id, seasonId: team.seasonId, status: "SOLD" } });
      if (rules.squadSize - FIXED_SLOTS < bought) {
        const error = new Error("Squad size is smaller than the players this team has already bought");
        error.isValidation = true;
        throw error;
      }
      return { team: await tx.team.update({ where: { id: team.id }, data: { ...data, ...rules, purseLeft: rules.budget - spent } }) };
    });
    if (result.notFound) return res.status(404).json({ error: "Team not found" });
    res.json(result.team);
  } catch (error) {
    sendError(res, error, "Could not update the team");
  }
});

router.delete("/:id", ...admin, async (req, res) => {
  try {
    const sold = await prisma.auctionResult.count({ where: { teamId: req.params.id } });
    if (sold > 0) return res.status(400).json({ error: "This team already has players. Reset the season first." });
    await prisma.$transaction([
      prisma.user.updateMany({ where: { teamId: req.params.id }, data: { teamId: null, role: "VIEWER" } }),
      prisma.team.delete({ where: { id: req.params.id } }),
    ]);
    res.status(204).send();
  } catch (error) {
    if (error.code === "P2025") return res.status(404).json({ error: "Team not found" });
    sendError(res, error, "Could not delete the team");
  }
});

export default router;
