import { Router } from "express";
import prisma from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { FIXED_SLOTS } from "../lib/constants.js";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN")];

async function clearFixedPlayerLots(tx, seasonId, fixed) {
  const playerIds = [fixed.captainPlayerId, fixed.iconPlayerId].filter(Boolean);
  if (playerIds.length > 0) {
    await tx.auctionResult.updateMany({
      where: { seasonId, playerId: { in: playerIds } },
      data: { lotNumber: null },
    });
  }
}

async function resolveFixedPlayers(tx, seasonId, captainPlayerId, iconPlayerId, excludeTeamId = null) {
  const captainId = String(captainPlayerId || "").trim() || null;
  const iconId = String(iconPlayerId || "").trim() || null;
  if (captainId && iconId && captainId === iconId) {
    const error = new Error("Captain and icon player must be different players");
    error.isValidation = true;
    throw error;
  }

  const ids = [captainId, iconId].filter(Boolean);
  if (ids.length === 0) return { captainPlayerId: null, captainName: null, iconPlayerId: null, iconName: null };

  const results = await tx.auctionResult.findMany({
    where: { seasonId, playerId: { in: ids }, status: "UNSOLD_POOL" },
    select: { playerId: true, player: { select: { name: true } } },
  });
  if (results.length !== ids.length) {
    const error = new Error("Select captain and icon players from the current season pool");
    error.isValidation = true;
    throw error;
  }

  const conflicting = await tx.team.findMany({
    where: {
      seasonId,
      ...(excludeTeamId ? { id: { not: excludeTeamId } } : {}),
      OR: ids.map((id) => ({ OR: [{ captainPlayerId: id }, { iconPlayerId: id }] })),
    },
    select: { id: true },
  });
  if (conflicting.length) {
    const error = new Error("A captain or icon player can only be assigned to one team");
    error.isValidation = true;
    throw error;
  }

  const names = Object.fromEntries(results.map((result) => [result.playerId, result.player.name]));
  return {
    captainPlayerId: captainId,
    captainName: captainId ? names[captainId] : null,
    iconPlayerId: iconId,
    iconName: iconId ? names[iconId] : null,
  };
}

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
  const squadSize = wholeNumber(body.squadSize ?? current.squadSize ?? 13, "Squad size", { min: FIXED_SLOTS + 1, max: 40 });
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
    const fixedIds = teams.flatMap((team) => [team.captainPlayerId, team.iconPlayerId].filter(Boolean));
    const fixedCount = fixedIds.length
      ? await prisma.auctionResult.count({
          where: { seasonId: season.id, playerId: { in: fixedIds }, status: { in: ["UNSOLD_POOL", "UNSOLD"] } },
        })
      : 0;
    const fixedPoolCount = fixedIds.length
      ? await prisma.auctionResult.count({
          where: { seasonId: season.id, playerId: { in: fixedIds }, status: "UNSOLD_POOL" },
        })
      : 0;
    const fixedUnsoldCount = fixedIds.length
      ? await prisma.auctionResult.count({
          where: { seasonId: season.id, playerId: { in: fixedIds }, status: "UNSOLD" },
        })
      : 0;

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
        captainPlayerId: team.captainPlayerId,
        iconPlayerId: team.iconPlayerId,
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
        maxBid: team.purseLeft,
        players,
      };
    });

    const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
    res.json({
      season: { id: season.id, name: season.name, isActive: season.isActive },
      teams: rows,
      summary: {
        totalPlayers: counts.reduce((sum, c) => sum + c._count._all, 0) - fixedCount,
        sold: byStatus.SOLD || 0,
        unsold: Math.max(0, (byStatus.UNSOLD || 0) - fixedUnsoldCount),
        inPool: Math.max(0, (byStatus.UNSOLD_POOL || 0) - fixedPoolCount),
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
    const team = await prisma.$transaction(async (tx) => {
      const fixed = await resolveFixedPlayers(tx, seasonId, req.body.captainPlayerId, req.body.iconPlayerId);
      await clearFixedPlayerLots(tx, seasonId, fixed);
      return tx.team.create({
        data: {
          name,
          shortName,
          seasonId,
          ...fixed,
          ...rules,
          purseLeft: rules.budget,
        },
      });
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
      if (req.body.captainPlayerId !== undefined || req.body.iconPlayerId !== undefined) {
        const fixed = await resolveFixedPlayers(
          tx,
          team.seasonId,
          req.body.captainPlayerId !== undefined ? req.body.captainPlayerId : team.captainPlayerId,
          req.body.iconPlayerId !== undefined ? req.body.iconPlayerId : team.iconPlayerId,
          team.id
        );
        await clearFixedPlayerLots(tx, team.seasonId, fixed);
        Object.assign(data, fixed);
      }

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
