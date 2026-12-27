import { Router } from "express";
import { randomUUID } from "node:crypto";
import prisma from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  PLAYER_LIST_SELECT,
  ValidationError,
  cleanName,
  normalizeCategory,
  normalizeProficiency,
  parseBasePrice,
  parseLotNumber,
  parsePhotoInput,
  toPublicPlayer,
} from "../lib/playerFields.js";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN")];

// Public: list players. With ?seasonId the status/sale info is that season's (the auction pool).
router.get("/", async (req, res) => {
  try {
    const { status, seasonId, includeFixed } = req.query;
    if (seasonId) {
      const teams = await prisma.team.findMany({
        where: { seasonId },
        select: { captainPlayerId: true, iconPlayerId: true },
      });
      const fixedIds = new Set(
        teams.flatMap((team) => [team.captainPlayerId, team.iconPlayerId].filter(Boolean))
      );
      const results = await prisma.auctionResult.findMany({
        where: { seasonId, ...(status ? { status } : {}) },
        select: {
          lotNumber: true,
          status: true,
          soldPrice: true,
          team: { select: { id: true, name: true, shortName: true } },
          player: { select: PLAYER_LIST_SELECT },
        },
        orderBy: [{ lotNumber: "asc" }, { player: { name: "asc" } }],
      });
      const visible = includeFixed === "1" ? results : results.filter(({ player }) => !fixedIds.has(player.id));
      return res.json(visible.map(({ player, lotNumber, status: seasonStatus, soldPrice, team }) => ({
        ...toPublicPlayer(player),
        lotNumber: fixedIds.has(player.id) ? null : lotNumber,
        status: seasonStatus,
        soldPrice,
        team,
        fixedForTeam: fixedIds.has(player.id),
      })));
    }
    const players = await prisma.player.findMany({
      where: status ? { status } : undefined,
      select: PLAYER_LIST_SELECT,
      orderBy: { name: "asc" },
    });
    res.json(players.map(toPublicPlayer));
  } catch (error) {
    console.error("Failed to list players:", error);
    res.status(500).json({ error: "Could not load players" });
  }
});

// Public: serves an uploaded photo as a normal, cacheable image.
router.get("/:id/photo", async (req, res) => {
  try {
    const player = await prisma.player.findUnique({
      where: { id: req.params.id },
      select: { photoData: true },
    });
    const match = player?.photoData?.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
    if (!match) return res.status(404).send("No photo");
    res.set("Content-Type", match[1]);
    res.set("Cache-Control", "public, max-age=604800, immutable");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(Buffer.from(match[2], "base64"));
  } catch (error) {
    console.error("Failed to load photo:", error);
    res.status(500).send("Could not load photo");
  }
});

// Public: single player profile + full auction-rate history across seasons
router.get("/:id", async (req, res) => {
  try {
    const { photoData, ...fields } = (await prisma.player.findUnique({
      where: { id: req.params.id },
      include: {
        results: {
          include: { season: true, team: { select: { id: true, name: true, shortName: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    })) || {};
    if (!fields.id) return res.status(404).json({ error: "Player not found" });
    res.json(toPublicPlayer({ ...fields, photoData }));
  } catch (error) {
    console.error("Failed to load player:", error);
    res.status(500).json({ error: "Could not load player" });
  }
});

// Admin: add one player to a season's pool
router.post("/", ...admin, async (req, res) => {
  try {
    const { seasonId } = req.body;
    const name = cleanName(req.body.name);
    if (!name || !seasonId) return res.status(400).json({ error: "Player name and season are required" });
    const season = await prisma.season.findUnique({ where: { id: seasonId } });
    if (!season) return res.status(404).json({ error: "Season not found" });

    const photo = parsePhotoInput(req.body.photo);
    const player = await prisma.$transaction(async (tx) => {
      const lockedSeason = await tx.$queryRaw`SELECT id FROM "Season" WHERE id = ${seasonId} FOR UPDATE`;
      if (lockedSeason.length === 0) throw new Error("Season disappeared while adding the player");
      const latestLot = await tx.auctionResult.aggregate({
        where: { seasonId },
        _max: { lotNumber: true },
      });
      const lotNumber = (latestLot._max.lotNumber ?? 0) + 1;
      const created = await tx.player.create({
        data: {
          name,
          category: normalizeCategory(req.body.category),
          proficiency: normalizeProficiency(req.body.proficiency),
          basePrice: parseBasePrice(req.body.basePrice),
          photoUrl: photo.photoUrl ?? null,
          photoData: photo.photoData ?? null,
          hasPhotoData: Boolean(photo.photoData),
        },
        select: PLAYER_LIST_SELECT,
      });
      await tx.auctionResult.create({
        data: { playerId: created.id, seasonId, status: "UNSOLD_POOL", lotNumber },
      });
      return { ...created, lotNumber };
    }, { maxWait: 10000, timeout: 15000 });
    res.status(201).json(toPublicPlayer(player));
  } catch (error) {
    if (error instanceof ValidationError) return res.status(400).json({ error: error.message });
    console.error("Failed to create player:", error);
    res.status(500).json({ error: "Could not add player" });
  }
});

// Admin: import many players at once (from the Google Form spreadsheet)
router.post("/bulk", ...admin, async (req, res) => {
  try {
    const { seasonId, players } = req.body;
    if (!seasonId || !Array.isArray(players) || players.length === 0) {
      return res.status(400).json({ error: "Choose a season and send at least one player" });
    }
    if (players.length > 300) return res.status(400).json({ error: "Import at most 300 players at a time" });
    const season = await prisma.season.findUnique({ where: { id: seasonId } });
    if (!season) return res.status(404).json({ error: "Season not found" });

    const assigned = await prisma.team.findMany({
      where: { seasonId },
      select: { captainPlayerId: true, iconPlayerId: true },
    });
    const fixedPlayerIds = new Set(
      assigned.flatMap((team) => [team.captainPlayerId, team.iconPlayerId].filter(Boolean))
    );

    const known = await prisma.player.findMany({
      select: {
        id: true,
        name: true,
        results: { where: { seasonId }, select: { id: true, lotNumber: true } },
      },
    });
    const byName = new Map(known.map((p) => [p.name.toLowerCase(), p]));

    const newPlayers = [];
    const linkIds = [];
    const lotNumberUpdates = [];
    const invalid = [];
    let skipped = 0;
    const seenInBatch = new Set();

    players.forEach((row, index) => {
      const name = cleanName(row?.name);
      if (!name) return invalid.push({ row: index + 1, reason: "Missing name" });
      const key = name.toLowerCase();
      if (seenInBatch.has(key)) { skipped += 1; return; }
      seenInBatch.add(key);

      let lotNumber;
      try {
        lotNumber = parseLotNumber(row?.lotNumber);
      } catch (error) {
        invalid.push({ row: index + 1, name, reason: error.message });
        return;
      }

      const existing = byName.get(key);
      if (existing) {
        const existingResult = existing.results[0];
        if (existingResult) {
          skipped += 1;
          if (fixedPlayerIds.has(existing.id) && existingResult.lotNumber !== null) {
            lotNumberUpdates.push({ id: existingResult.id, lotNumber: null });
          } else if (!fixedPlayerIds.has(existing.id) && lotNumber !== null && existingResult.lotNumber !== lotNumber) {
            lotNumberUpdates.push({ id: existingResult.id, lotNumber });
          }
        } else {
          linkIds.push({ id: existing.id, lotNumber });
        }
        return;
      }
      try {
        const photo = parsePhotoInput(row.photoUrl ? String(row.photoUrl) : undefined);
        if (photo.photoData) throw new Error("Photos must be links when importing");
        newPlayers.push({
          id: randomUUID(),
          name,
          category: normalizeCategory(row.category),
          proficiency: normalizeProficiency(row.proficiency),
          basePrice: parseBasePrice(row.basePrice),
          lotNumber,
          photoUrl: photo.photoUrl ?? null,
        });
      } catch (error) {
        invalid.push({ row: index + 1, name, reason: error.message });
      }
    });

    await prisma.$transaction([
      prisma.player.createMany({ data: newPlayers.map(({ lotNumber, ...player }) => player) }),
      prisma.auctionResult.createMany({
        data: [
          ...newPlayers.map(({ id: playerId, lotNumber }) => ({ playerId, lotNumber })),
          ...linkIds.map(({ id: playerId, lotNumber }) => ({ playerId, lotNumber })),
        ].map(({ playerId, lotNumber }) => ({
          playerId,
          seasonId,
          status: "UNSOLD_POOL",
          lotNumber,
        })),
        skipDuplicates: true,
      }),
      ...lotNumberUpdates.map(({ id, lotNumber }) =>
        prisma.auctionResult.update({ where: { id }, data: { lotNumber } })
      ),
    ]);

    res.json({
      created: newPlayers.length,
      linked: linkIds.length,
      skipped,
      lotNumbersUpdated: lotNumberUpdates.length,
      invalid,
    });
  } catch (error) {
    console.error("Bulk import failed:", error);
    res.status(500).json({ error: "Import failed. Nothing was saved, please try again." });
  }
});

// Admin: put every existing player into a (new) season's pool, so history carries over
router.post("/register-season", ...admin, async (req, res) => {
  try {
    const { seasonId } = req.body;
    const season = await prisma.season.findUnique({ where: { id: seasonId || "" } });
    if (!season) return res.status(404).json({ error: "Season not found" });
    const players = await prisma.player.findMany({ select: { id: true } });
    const result = await prisma.auctionResult.createMany({
      data: players.map((p) => ({ playerId: p.id, seasonId, status: "UNSOLD_POOL" })),
      skipDuplicates: true,
    });
    res.json({ added: result.count });
  } catch (error) {
    console.error("Failed to register players for season:", error);
    res.status(500).json({ error: "Could not add players to the season" });
  }
});

// Admin: edit a player (only these fields can be changed)
router.put("/:id", ...admin, async (req, res) => {
  try {
    const data = {};
    if (req.body.name !== undefined) {
      const name = cleanName(req.body.name);
      if (!name) return res.status(400).json({ error: "Player name cannot be empty" });
      data.name = name;
    }
    if (req.body.category !== undefined) data.category = normalizeCategory(req.body.category);
    if (req.body.proficiency !== undefined) data.proficiency = normalizeProficiency(req.body.proficiency);
    if (req.body.basePrice !== undefined) data.basePrice = parseBasePrice(req.body.basePrice);
    const photo = parsePhotoInput(req.body.photo);
    if (photo.change) {
      data.photoUrl = photo.photoUrl;
      data.photoData = photo.photoData;
      data.hasPhotoData = Boolean(photo.photoData);
    }
    const player = await prisma.player.update({
      where: { id: req.params.id },
      data,
      select: PLAYER_LIST_SELECT,
    });
    res.json(toPublicPlayer(player));
  } catch (error) {
    if (error.code === "P2025") return res.status(404).json({ error: "Player not found" });
    if (error instanceof ValidationError) return res.status(400).json({ error: error.message });
    console.error("Failed to update player:", error);
    res.status(500).json({ error: "Could not update player" });
  }
});

// Admin: remove a player (not allowed once sold or while being auctioned)
router.delete("/:id", ...admin, async (req, res) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: req.params.id },
        select: {
          status: true,
          results: { select: { seasonId: true, lotNumber: true, status: true } },
        },
      });
      if (!player) return { error: "Player not found", status: 404 };
      if (player.status === "IN_AUCTION" || player.results.some((r) => r.status === "SOLD" || r.status === "IN_AUCTION")) {
        return {
          error: "This player has been sold or is being auctioned. Reset the season first.",
          status: 400,
        };
      }

      let renumbered = 0;
      for (const result of player.results) {
        if (result.lotNumber === null) continue;
        const updated = await tx.auctionResult.updateMany({
          where: { seasonId: result.seasonId, lotNumber: { gt: result.lotNumber } },
          data: { lotNumber: { decrement: 1 } },
        });
        renumbered += updated.count;
      }
      await tx.auctionResult.deleteMany({ where: { playerId: req.params.id } });
      await tx.player.delete({ where: { id: req.params.id } });
      return { renumbered };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ renumbered: result.renumbered });
  } catch (error) {
    console.error("Failed to delete player:", error);
    res.status(500).json({ error: "Could not delete player" });
  }
});

export default router;
