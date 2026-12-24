import prisma from "./db.js";
import { resolveUserFromToken } from "./middleware/auth.js";
import { DEFAULT_BID_STEP, FIXED_SLOTS, MIN_PLAYER_PRICE } from "./lib/constants.js";
import { PLAYER_LIST_SELECT, toPublicPlayer } from "./lib/playerFields.js";
import { readSetting, writeSetting } from "./lib/bootstrap.js";

// ----- Live auction state (kept on the server; the browser only ever says "I bid X") -----
// No timer: the admin presses "End Auction" to close bidding for the player on the block.
// The player goes to the highest bidder, or becomes UNSOLD if nobody bid.

class AuctionActionError extends Error {}

let io = null;
let bidStep = DEFAULT_BID_STEP;

function idleState() {
  return {
    seasonId: null,
    playerId: null,
    player: null,
    basePrice: 0,
    currentBid: 0, // highest bid so far (the base price until someone bids)
    nextBid: 0, // the lowest amount a team may bid right now
    leadingTeamId: null,
    leadingTeamName: null,
    bidStep,
    bidHistory: [],
    status: "idle", // idle | live | sold | unsold
  };
}

let state = idleState();

// Every action runs one after another, so two bids can never be processed at the same moment.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

export async function initSocket(server) {
  io = server;
  const savedStep = Number(await readSetting("bidStep").catch(() => null));
  if (Number.isSafeInteger(savedStep) && savedStep > 0) bidStep = savedStep;
  state = idleState();

  io.use(async (socket, next) => {
    // Viewers need no login. A valid token identifies admins and team captains.
    const token = socket.handshake.auth?.token;
    socket.user = null;
    if (token) {
      try {
        socket.user = await resolveUserFromToken(token);
      } catch {
        socket.user = null;
      }
    }
    next();
  });

  io.on("connection", (socket) => {
    socket.emit("auction:update", state);

    const on = (event, handler) =>
      socket.on(event, (payload) =>
        enqueue(async () => {
          try {
            await handler(payload || {});
          } catch (error) {
            if (error instanceof AuctionActionError) socket.emit("auction:error", error.message);
            else {
              console.error(`Auction action "${event}" failed:`, error);
              socket.emit("auction:error", "Something went wrong. Please try again.");
            }
          }
        })
      );

    on("admin:startPlayer", async ({ playerId, seasonId }) => {
      await requireAdmin(socket);
      await startPlayer(playerId, seasonId);
    });

    on("bid:place", async ({ amount }) => {
      const actor = await freshUser(socket);
      if (actor?.role !== "TEAM" || !actor.teamId) throw new AuctionActionError("Only a logged-in team captain can bid");
      await placeBid(actor.teamId, amount);
      socket.emit("auction:bidAccepted", { amount });
    });

    on("admin:bidFor", async ({ teamId, amount }) => {
      await requireAdmin(socket);
      if (!teamId) throw new AuctionActionError("Choose the team that is bidding");
      await placeBid(teamId, amount);
      socket.emit("auction:bidAccepted", { amount });
    });

    on("admin:manualSell", async ({ teamId, amount }) => {
      await requireAdmin(socket);
      await manuallySell(teamId, amount);
    });

    on("admin:undoBid", async () => {
      await requireAdmin(socket);
      undoLastBid();
    });

    on("admin:setBidStep", async ({ step }) => {
      await requireAdmin(socket);
      await setBidStep(step);
    });

    on("admin:endAuction", async () => {
      await requireAdmin(socket);
      await endAuction();
    });

    on("admin:resetSeason", async ({ seasonId }) => {
      await requireAdmin(socket);
      const resetCount = await resetSeason(seasonId);
      socket.emit("auction:resetComplete", { seasonId, resetCount });
    });
  });
}

// Role and team are re-read from the database, so a demoted admin loses power immediately.
async function freshUser(socket) {
  if (!socket.user) return null;
  return prisma.user.findUnique({
    where: { id: socket.user.id },
    select: { id: true, role: true, teamId: true },
  });
}

async function requireAdmin(socket) {
  const user = await freshUser(socket);
  if (user?.role !== "ADMIN") throw new AuctionActionError("Admin only");
}

function broadcast() {
  io?.emit("auction:update", state);
}

function auctionSlotsFor(team) {
  return Math.max(0, team.squadSize - FIXED_SLOTS);
}

async function startPlayer(playerId, seasonId) {
  if (state.status === "live") throw new AuctionActionError("Press End Auction for the current player first");
  if (!playerId || !seasonId) throw new AuctionActionError("Player and season are required");

  const season = await prisma.season.findUnique({ where: { id: seasonId } });
  if (!season || !season.isActive) throw new AuctionActionError("Make this season active before starting the auction");

  const result = await prisma.auctionResult.findUnique({
    where: { playerId_seasonId: { playerId, seasonId } },
    include: { player: { select: PLAYER_LIST_SELECT } },
  });
  if (!result) throw new AuctionActionError("This player is not in the selected season's pool");
  const fixedTeam = await prisma.team.findFirst({
    where: {
      seasonId,
      OR: [{ captainPlayerId: playerId }, { iconPlayerId: playerId }],
    },
  });
  if (fixedTeam) throw new AuctionActionError("This player is assigned as captain or icon and is not auctioned");
  if (result.status === "SOLD") throw new AuctionActionError("This player has already been sold this season");

  await prisma.$transaction([
    prisma.player.update({ where: { id: playerId }, data: { status: "IN_AUCTION" } }),
    prisma.auctionResult.update({
      where: { playerId_seasonId: { playerId, seasonId } },
      data: { status: "IN_AUCTION" },
    }),
  ]);

  const player = toPublicPlayer(result.player);
  state = {
    ...idleState(),
    seasonId,
    playerId,
    player: { ...player, lotNumber: result.lotNumber },
    basePrice: player.basePrice,
    currentBid: player.basePrice,
    nextBid: player.basePrice, // the first bid may be the base price itself
    status: "live",
  };
  broadcast();
}

async function placeBid(teamId, rawAmount) {
  if (state.status !== "live") throw new AuctionActionError("No player is on the block right now");
  const amount = Number(rawAmount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new AuctionActionError("Bid amount is invalid");
  if (amount < state.nextBid) throw new AuctionActionError(`Bid must be at least ${state.nextBid} points`);

  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team || team.seasonId !== state.seasonId) throw new AuctionActionError("That team is not part of the active season");

  const bought = await prisma.auctionResult.count({
    where: { seasonId: state.seasonId, teamId: team.id, status: "SOLD" },
  });
  const slots = auctionSlotsFor(team);
  if (bought >= slots) throw new AuctionActionError(`${team.name} already has a full squad`);

  // Keep enough points to buy every other empty slot at the minimum price.
  const stillNeededAfter = slots - bought - 1;
  const maxBid = team.purseLeft - stillNeededAfter * MIN_PLAYER_PRICE;
  if (amount > maxBid) {
    throw new AuctionActionError(
      `${team.name} can bid at most ${Math.max(0, maxBid)} points (${MIN_PLAYER_PRICE} is kept for each of the ${stillNeededAfter} other players still needed)`
    );
  }

  state.currentBid = amount;
  state.nextBid = amount + bidStep;
  state.leadingTeamId = team.id;
  state.leadingTeamName = team.name;
  state.bidHistory = [
    ...state.bidHistory,
    { id: `${Date.now()}-${state.bidHistory.length}`, teamId: team.id, teamName: team.name, amount, createdAt: Date.now() },
  ].slice(-50);
  broadcast();
}

// Admin typed the wrong team or amount in a noisy room: remove the latest bid.
function undoLastBid() {
  if (state.status !== "live") throw new AuctionActionError("No player is on the block right now");
  if (state.bidHistory.length === 0) throw new AuctionActionError("There is no bid to undo");
  state.bidHistory = state.bidHistory.slice(0, -1);
  const previous = state.bidHistory[state.bidHistory.length - 1];
  if (previous) {
    state.currentBid = previous.amount;
    state.nextBid = previous.amount + bidStep;
    state.leadingTeamId = previous.teamId;
    state.leadingTeamName = previous.teamName;
  } else {
    state.currentBid = state.basePrice;
    state.nextBid = state.basePrice;
    state.leadingTeamId = null;
    state.leadingTeamName = null;
  }
  broadcast();
}

async function setBidStep(rawStep) {
  const step = Number(rawStep);
  if (!Number.isSafeInteger(step) || step < 1 || step > 10000) {
    throw new AuctionActionError("Bid step must be a whole number between 1 and 10000");
  }
  bidStep = step;
  state.bidStep = step;
  if (state.status === "live") {
    state.nextBid = state.leadingTeamId ? state.currentBid + step : state.basePrice;
  }
  await writeSetting("bidStep", step);
  broadcast();
}

// "End Auction": close bidding for the player on the block.
async function endAuction() {
  if (state.status !== "live" || !state.playerId) throw new AuctionActionError("There is no live auction to end");

  const { playerId, seasonId, currentBid, leadingTeamId } = state;
  const outcome = leadingTeamId ? "SOLD" : "UNSOLD";

  await prisma.$transaction(async (tx) => {
    if (outcome === "SOLD") {
      const team = await tx.team.findUnique({ where: { id: leadingTeamId } });
      if (!team) throw new AuctionActionError("The winning team no longer exists");
      const bought = await tx.auctionResult.count({ where: { seasonId, teamId: team.id, status: "SOLD" } });
      if (bought >= auctionSlotsFor(team)) throw new AuctionActionError(`${team.name} already has a full squad`);

      const charged = await tx.team.updateMany({
        where: { id: team.id, seasonId, purseLeft: { gte: currentBid } },
        data: { purseLeft: { decrement: currentBid } },
      });
      if (charged.count !== 1) throw new AuctionActionError("The team does not have enough points left. Nothing was saved.");
    }

    await tx.auctionResult.update({
      where: { playerId_seasonId: { playerId, seasonId } },
      data: {
        status: outcome,
        teamId: outcome === "SOLD" ? leadingTeamId : null,
        soldPrice: outcome === "SOLD" ? currentBid : null,
        soldAt: outcome === "SOLD" ? new Date() : null,
      },
    });
    await tx.player.update({ where: { id: playerId }, data: { status: outcome } });
  });

  state = { ...state, status: outcome.toLowerCase() };
  broadcast();
  io?.emit("points:changed");
}

async function manuallySell(teamId, rawAmount) {
  if (state.status !== "live" || !state.playerId) throw new AuctionActionError("There is no live auction to finalize");
  if (!teamId) throw new AuctionActionError("Choose the team the player was sold to");

  const amount = Number(rawAmount);
  if (!Number.isSafeInteger(amount) || amount < state.basePrice) {
    throw new AuctionActionError(`Final bid must be a whole number at least ${state.basePrice}`);
  }

  const { playerId, seasonId } = state;
  const teamName = await prisma.$transaction(async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team || team.seasonId !== seasonId) {
      throw new AuctionActionError("That team is not part of the active season");
    }

    const bought = await tx.auctionResult.count({
      where: { seasonId, teamId: team.id, status: "SOLD" },
    });
    const slots = auctionSlotsFor(team);
    if (bought >= slots) throw new AuctionActionError(`${team.name} already has a full squad`);

    const stillNeededAfter = slots - bought - 1;
    const maxBid = team.purseLeft - stillNeededAfter * MIN_PLAYER_PRICE;
    if (amount > maxBid) {
      throw new AuctionActionError(
        `${team.name} can pay at most ${Math.max(0, maxBid)} points while keeping enough points for the rest of its squad`
      );
    }

    const charged = await tx.team.updateMany({
      where: { id: team.id, seasonId, purseLeft: { gte: amount } },
      data: { purseLeft: { decrement: amount } },
    });
    if (charged.count !== 1) throw new AuctionActionError("The team does not have enough points left. Nothing was saved.");

    await tx.auctionResult.update({
      where: { playerId_seasonId: { playerId, seasonId } },
      data: { status: "SOLD", teamId: team.id, soldPrice: amount, soldAt: new Date() },
    });
    await tx.player.update({ where: { id: playerId }, data: { status: "SOLD" } });
    return team.name;
  });

  state = {
    ...state,
    currentBid: amount,
    nextBid: amount + bidStep,
    leadingTeamId: teamId,
    leadingTeamName: teamName,
    bidHistory: [
      ...state.bidHistory,
      { id: `${Date.now()}-${state.bidHistory.length}`, teamId, teamName, amount, createdAt: Date.now() },
    ].slice(-50),
    status: "sold",
  };
  broadcast();
  io?.emit("points:changed");
}

async function resetSeason(seasonId) {
  if (!seasonId) throw new AuctionActionError("Select a season to reset");
  if (state.status === "live") throw new AuctionActionError("End the current auction before resetting a season");

  const season = await prisma.season.findUnique({ where: { id: seasonId } });
  if (!season) throw new AuctionActionError("Season not found");

  const resetCount = await prisma.$transaction(async (tx) => {
    const results = await tx.auctionResult.findMany({
      where: { seasonId, status: { in: ["SOLD", "UNSOLD", "IN_AUCTION"] } },
      select: { playerId: true },
    });
    const playerIds = results.map(({ playerId }) => playerId);

    await tx.auctionResult.updateMany({
      where: { seasonId, status: { in: ["SOLD", "UNSOLD", "IN_AUCTION"] } },
      data: { status: "UNSOLD_POOL", teamId: null, soldPrice: null, soldAt: null },
    });
    if (playerIds.length > 0) {
      await tx.player.updateMany({ where: { id: { in: playerIds } }, data: { status: "UNSOLD_POOL" } });
    }
    // Every team gets its full auction points back (budget = total points - captain/icon points).
    const teams = await tx.team.findMany({ where: { seasonId }, select: { id: true, budget: true } });
    await Promise.all(teams.map((team) => tx.team.update({ where: { id: team.id }, data: { purseLeft: team.budget } })));
    return playerIds.length;
  });

  if (state.seasonId === seasonId) {
    state = idleState();
    broadcast();
  }
  io?.emit("points:changed");
  return resetCount;
}
