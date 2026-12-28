import http from "node:http";
import cors from "cors";
import express from "express";
import colyseus from "colyseus";
const { Server } = colyseus;
import { WebSocketTransport } from "@colyseus/ws-transport";
import { getDb } from "@tablefolk/db";
import { BistroPassRoom } from "./rooms/BistroPassRoom.js";
import { CafeRoom } from "./rooms/CafeRoom.js";
import { ChromaFlipRoom } from "./rooms/ChromaFlipRoom.js";
import { CrowdHuntRoom } from "./rooms/CrowdHuntRoom.js";
import { DawnspireRoom } from "./rooms/DawnspireRoom.js";
import { GameRoom } from "./rooms/GameRoom.js";
import { GildedDeedsRoom } from "./rooms/GildedDeedsRoom.js";
import { GrandPromenadeRoom } from "./rooms/GrandPromenadeRoom.js";
import { HarborreachRoom } from "./rooms/HarborreachRoom.js";
import { HearthvaleRoom } from "./rooms/HearthvaleRoom.js";
import { LanternWatchRoom } from "./rooms/LanternWatchRoom.js";
import { SketchRelayRoom } from "./rooms/SketchRelayRoom.js";
import { SkilletRushRoom } from "./rooms/SkilletRushRoom.js";
import { SunstoneGuildRoom } from "./rooms/SunstoneGuildRoom.js";
import { VelvetMasqueRoom } from "./rooms/VelvetMasqueRoom.js";
import { createApiRouter } from "./routes/api.js";
import { assertProductionAuthConfig } from "./services/auth.js";

const PORT = Number(process.env.PORT || 2567);

function resolveAllowedOrigins(): boolean | string[] {
  const raw = process.env.WEB_ORIGIN?.trim();
  if (!raw) return true;
  return raw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

async function bootstrap() {
  // Refuse booting in production with default dev JWT secret
  assertProductionAuthConfig();

  // Kick off PostgreSQL initialization in the background so the HTTP port binds immediately
  // and /api/health reports real DB readiness instead of hanging proxy requests if DB is paused.
  void getDb().catch((err) => {
    console.error(
      "[TableFolk DB] Initial connection failed (will retry automatically on next request):",
      err instanceof Error ? err.message : err
    );
  });

  const app = express();
  app.set("trust proxy", 1);
  app.use(
    cors({
      origin: resolveAllowedOrigins(),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "64kb" }));
  app.use("/api", createApiRouter());

  const httpServer = http.createServer(app);
  const gameServer = new Server({
    transport: new WebSocketTransport({ server: httpServer }),
  });

  gameServer.define("cafe", CafeRoom);
  gameServer.define("game", GameRoom);
  gameServer.define("hearthvale", HearthvaleRoom);
  gameServer.define("velvet-masque", VelvetMasqueRoom);
  gameServer.define("sunstone-guild", SunstoneGuildRoom);
  gameServer.define("harborreach", HarborreachRoom);
  gameServer.define("dawnspire", DawnspireRoom);
  gameServer.define("lantern-watch", LanternWatchRoom);
  gameServer.define("grand-promenade", GrandPromenadeRoom);
  gameServer.define("gilded-deeds", GildedDeedsRoom);
  gameServer.define("chroma-flip", ChromaFlipRoom);
  gameServer.define("sketch-relay", SketchRelayRoom);
  gameServer.define("bistro-pass", BistroPassRoom);
  gameServer.define("skillet-rush", SkilletRushRoom);
  gameServer.define("crowd-hunt", CrowdHuntRoom);

  await gameServer.listen(PORT, "0.0.0.0");
  console.log(`☕ TableFolk Game Server listening on http://0.0.0.0:${PORT}`);

  const shutdown = async () => {
    console.log("Shutting down TableFolk Game Server gracefully...");
    await gameServer.gracefullyShutdown(false);
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
}

bootstrap().catch((err) => {
  console.error("Failed to start TableFolk Game Server:", err);
  process.exit(1);
});
