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
import { NightTrialRoom } from "./rooms/NightTrialRoom.js";
import { SketchRelayRoom } from "./rooms/SketchRelayRoom.js";
import { SkilletRushRoom } from "./rooms/SkilletRushRoom.js";
import { SunstoneGuildRoom } from "./rooms/SunstoneGuildRoom.js";
import { VelvetMasqueRoom } from "./rooms/VelvetMasqueRoom.js";
import { createApiRouter } from "./routes/api.js";
import { createEconomyRouter } from "./routes/economyApi.js";
import { assertProductionAuthConfig, verifyAuthToken } from "./services/auth.js";

const PORT = Number(process.env.PORT || 2567);

function resolveCorsOrigin(): cors.CorsOptions["origin"] {
  const raw = process.env.WEB_ORIGIN?.trim();
  const isProd = process.env.NODE_ENV === "production";

  if (!raw) {
    if (isProd) {
      console.warn(
        "[TableFolk Security] WEB_ORIGIN is unset in production — blocking cross-origin credentialed requests."
      );
      return false;
    }
    return true;
  }

  const allowedSet = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "*") {
      console.warn(
        "[TableFolk Security] Ignoring wildcard or empty WEB_ORIGIN entry; specify explicit http(s) origins."
      );
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        allowedSet.add(parsed.origin);
      } else {
        console.warn(`[TableFolk Security] Ignoring non-HTTP(S) WEB_ORIGIN entry: ${trimmed}`);
      }
    } catch {
      console.warn(`[TableFolk Security] Ignoring malformed WEB_ORIGIN entry: ${trimmed}`);
    }
  }

  if (allowedSet.size === 0) {
    if (isProd) {
      console.warn(
        "[TableFolk Security] No valid WEB_ORIGIN entries found in production — blocking cross-origin credentialed requests."
      );
      return false;
    }
    return true;
  }

  return (requestOrigin, callback) => {
    // Allow non-browser requests without an Origin header (e.g., health probes, curl)
    if (!requestOrigin) {
      callback(null, true);
      return;
    }
    callback(null, allowedSet.has(requestOrigin.replace(/\/+$/, "")));
  };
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
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Baseline HTTP security headers across all responses
  const isProd = process.env.NODE_ENV === "production";
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)"
    );
    if (isProd) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.use(
    cors({
      origin: resolveCorsOrigin(),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "64kb" }));

  // Reject read-only TV display JWTs across all REST API routers (api.ts + economyApi.ts)
  app.use("/api", async (req, res, next) => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      next();
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      next();
      return;
    }
    try {
      const payload = await verifyAuthToken(token);
      if (payload.isTvDisplay) {
        res.status(403).json({
          error: "TV display tokens are read-only room spectators and cannot access REST API endpoints.",
        });
        return;
      }
    } catch {
      // Let individual routes handle invalid/expired tokens cleanly (optional auth vs required auth)
    }
    next();
  });

  app.use("/api", createApiRouter());
  app.use("/api", createEconomyRouter());

  // Safe JSON error handler (prevents raw stack traces or HTML error pages on malformed JSON)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const typedErr = err as { type?: string; status?: number } | null;
      if (
        err instanceof SyntaxError ||
        typedErr?.type === "entity.parse.failed" ||
        typedErr?.status === 400
      ) {
        res.status(400).json({ error: "Invalid JSON request body." });
        return;
      }
      if (typedErr?.type === "entity.too.large" || typedErr?.status === 413) {
        res.status(413).json({ error: "Request payload too large." });
        return;
      }
      console.error("[TableFolk HTTP] Unhandled error:", err);
      res.status(500).json({ error: "Internal server error." });
    }
  );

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
  gameServer.define("night-trial", NightTrialRoom);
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
