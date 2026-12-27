import "./env.js";
import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";

import authRoutes from "./routes/auth.js";
import playerRoutes from "./routes/players.js";
import teamRoutes from "./routes/teams.js";
import auctionRoutes from "./routes/auction.js";
import userRoutes from "./routes/users.js";
import sponsorRoutes from "./routes/sponsors.js";
import { initSocket } from "./socket.js";
import {
  migrateBasePriceDefaults,
  migrateDefaultSquadSize,
  migrateFixedPlayerLotNumbers,
  migrateSequentialAuctionLotNumbers,
  seedDefaultSponsors,
  recoverInterruptedAuction,
} from "./lib/bootstrap.js";

const app = express();
// CLIENT_URL may list several sites separated by commas (for example the pages.dev link and a custom domain).
const CLIENT_URLS = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((url) => url.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(cors({ origin: CLIENT_URLS, credentials: true }));
// Uploaded photos and logos are shrunk by the browser first, but leave some headroom.
app.use(express.json({ limit: "6mb" }));

// Keep-alive target for UptimeRobot (or similar) on free-tier hosts that sleep
app.get("/health", (req, res) => res.send("ok"));

app.use("/api/auth", authRoutes);
app.use("/api/players", playerRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/auction", auctionRoutes);
app.use("/api/users", userRoutes);
app.use("/api/sponsors", sponsorRoutes);

// Last-resort error handler so a bad request body never crashes the server.
app.use((error, req, res, next) => {
  if (error?.type === "entity.too.large") return res.status(413).json({ error: "That file is too large" });
  if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid request" });
  console.error("Unhandled error:", error);
  res.status(500).json({ error: "Something went wrong" });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: CLIENT_URLS, credentials: true },
});

const PORT = process.env.PORT || 4000;

async function start() {
  try {
    await recoverInterruptedAuction();
    await migrateBasePriceDefaults();
    await migrateDefaultSquadSize();
    await migrateFixedPlayerLotNumbers();
    await migrateSequentialAuctionLotNumbers();
    await seedDefaultSponsors();
  } catch (error) {
    // Do not block the site if the database is briefly unreachable; log it and carry on.
    console.error("Startup tasks failed:", error);
  }
  await initSocket(io);
  server.listen(PORT, () => console.log(`KPL auction server running on port ${PORT}`));
}

start();
