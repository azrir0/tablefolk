import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import pg from "pg";
import * as schema from "./schema.js";

export type TableFolkDb = NodePgDatabase<typeof schema>;

const BOOTSTRAP_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  supabase_uid TEXT UNIQUE,
  google_sub TEXT UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1,
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_idx
  ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS player_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS avatar_configs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  config_json JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cafe_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  map_id TEXT NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 30,
  is_public BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS private_cafes (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  access_code TEXT NOT NULL UNIQUE,
  max_players INTEGER NOT NULL DEFAULT 16,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS game_catalogue (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  min_players INTEGER NOT NULL,
  max_players INTEGER NOT NULL,
  estimated_minutes INTEGER NOT NULL,
  difficulty TEXT NOT NULL,
  cover_theme TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT FALSE,
  tutorial_available BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS game_tutorials (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL UNIQUE REFERENCES game_catalogue(slug) ON DELETE CASCADE,
  locale TEXT NOT NULL DEFAULT 'en',
  summary TEXT NOT NULL,
  rules_markdown TEXT NOT NULL,
  card_reference_json JSONB NOT NULL,
  faq_json JSONB NOT NULL,
  video_url TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY,
  game_slug TEXT NOT NULL,
  cafe_room_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  config_json JSONB NOT NULL,
  state_snapshot_json JSONB,
  started_at TIMESTAMP NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS game_players (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  seat_index INTEGER NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  is_winner BOOLEAN NOT NULL DEFAULT FALSE,
  role_revealed TEXT
);

CREATE TABLE IF NOT EXISTS player_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  context_json JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_requester_addressee_idx
  ON friendships (requester_id, addressee_id);

CREATE INDEX IF NOT EXISTS friendships_addressee_idx
  ON friendships (addressee_id);

CREATE INDEX IF NOT EXISTS game_players_user_id_idx
  ON game_players (user_id);

CREATE INDEX IF NOT EXISTS game_players_session_id_idx
  ON game_players (session_id);

CREATE INDEX IF NOT EXISTS game_sessions_slug_status_idx
  ON game_sessions (game_slug, status);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_id_idx
  ON password_reset_tokens (user_id);

CREATE TABLE IF NOT EXISTS user_wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  beans INTEGER NOT NULL DEFAULT 150,
  lifetime_earned INTEGER NOT NULL DEFAULT 150,
  daily_earned_date TEXT,
  daily_earned_beans INTEGER NOT NULL DEFAULT 0,
  last_daily_bonus_date TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bean_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bean_ledger_user_created_idx
  ON bean_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_cosmetics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'shop',
  acquired_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_cosmetics_user_item_idx
  ON user_cosmetics (user_id, item_id);

CREATE INDEX IF NOT EXISTS user_cosmetics_user_id_idx
  ON user_cosmetics (user_id);

CREATE TABLE IF NOT EXISTS user_equipped_cosmetics (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hat TEXT,
  aura TEXT,
  frame TEXT,
  title TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS personal_rooms (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  room_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  access_mode TEXT NOT NULL DEFAULT 'open',
  config_json JSONB NOT NULL,
  visits_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS personal_rooms_room_code_idx
  ON personal_rooms (room_code);

CREATE TABLE IF NOT EXISTS user_gifts (
  id TEXT PRIMARY KEY,
  recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_label TEXT NOT NULL DEFAULT 'TableFolk Admin',
  gift_type TEXT NOT NULL,
  beans_amount INTEGER NOT NULL DEFAULT 0,
  item_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  note TEXT NOT NULL DEFAULT '',
  claimed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_gifts_recipient_created_idx
  ON user_gifts (recipient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  beans_amount INTEGER NOT NULL DEFAULT 0,
  item_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMP,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS promo_redemptions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES promo_codes(code) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS promo_redemptions_code_user_idx
  ON promo_redemptions (code, user_id);

CREATE INDEX IF NOT EXISTS promo_redemptions_user_id_idx
  ON promo_redemptions (user_id);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_user_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx
  ON admin_audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS user_achievements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  beans_awarded INTEGER NOT NULL DEFAULT 0,
  cosmetic_awarded TEXT,
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  unlocked_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_achievements_user_ach_idx
  ON user_achievements (user_id, achievement_id);

CREATE INDEX IF NOT EXISTS user_achievements_user_id_idx
  ON user_achievements (user_id);
`;

export type DbConnectionStatus = "idle" | "connecting" | "ready" | "error";

let dbSingleton: TableFolkDb | null = null;
let initializedPromise: Promise<TableFolkDb> | null = null;
let rawPgPool: pg.Pool | null = null;
let rawPgliteClient: PGlite | null = null;
let dbStatus: DbConnectionStatus = "idle";
let lastDbError: string | null = null;

export function getDbStatus(): { status: DbConnectionStatus; error: string | null } {
  return { status: dbStatus, error: lastDbError };
}

export async function pingDb(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  try {
    await getDb();
    if (rawPgPool) {
      await rawPgPool.query("SELECT 1");
    } else if (rawPgliteClient) {
      await rawPgliteClient.query("SELECT 1");
    }
    dbStatus = "ready";
    lastDbError = null;
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    dbStatus = "error";
    lastDbError = message;
    return { ok: false, latencyMs: Date.now() - startedAt, error: message };
  }
}

export type RawQueryFn = <T extends Record<string, unknown>>(
  sqlText: string,
  params?: unknown[]
) => Promise<T[]>;

export async function executeRawQuery<T extends Record<string, unknown>>(
  sqlText: string,
  params: unknown[] = []
): Promise<T[]> {
  await getDb();
  if (rawPgPool) {
    const res = await rawPgPool.query<T>(sqlText, params);
    return res.rows;
  }
  if (rawPgliteClient) {
    const res = await rawPgliteClient.query<T>(sqlText, params);
    return res.rows;
  }
  throw new Error("Database client is not initialized.");
}

export async function withRawTransaction<T>(
  fn: (query: RawQueryFn) => Promise<T>
): Promise<T> {
  await getDb();
  if (rawPgPool) {
    const client = await rawPgPool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(async <R extends Record<string, unknown>>(sqlText: string, params: unknown[] = []) => {
        const res = await client.query<R>(sqlText, params);
        return res.rows;
      });
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  if (rawPgliteClient) {
    return rawPgliteClient.transaction(async (tx) => {
      return fn(async <R extends Record<string, unknown>>(sqlText: string, params: unknown[] = []) => {
        const res = await tx.query<R>(sqlText, params);
        return res.rows;
      });
    });
  }
  throw new Error("Database client is not initialized.");
}

export async function getDb(): Promise<TableFolkDb> {
  if (dbSingleton) return dbSingleton;
  if (initializedPromise) return initializedPromise;

  dbStatus = "connecting";
  initializedPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL?.trim();

    if (databaseUrl) {
      const isLocal =
        databaseUrl.includes("localhost") ||
        databaseUrl.includes("127.0.0.1") ||
        databaseUrl.includes("sslmode=disable");
      const pool = new pg.Pool({
        connectionString: databaseUrl,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 15_000,
        ssl: isLocal ? undefined : { rejectUnauthorized: false },
      });
      pool.on("error", (err) => {
        console.error("[TableFolk DB] Idle PostgreSQL client error:", err.message);
        lastDbError = err.message;
      });
      try {
        await pool.query(BOOTSTRAP_DDL);
      } catch (err) {
        await pool.end().catch(() => {});
        throw err;
      }
      rawPgPool = pool;
      dbSingleton = drizzlePg(pool, { schema });
      console.log("[TableFolk DB] Connected to PostgreSQL via DATABASE_URL.");
    } else {
      const dataDir = path.resolve(
        process.env.PGLITE_DATA_DIR || path.join(process.cwd(), ".pglite", "tablefolk")
      );
      fs.mkdirSync(dataDir, { recursive: true });
      const client = new PGlite(dataDir);
      await client.exec(BOOTSTRAP_DDL);
      rawPgliteClient = client;
      dbSingleton = drizzlePglite(client, { schema }) as unknown as TableFolkDb;
      console.log(`[TableFolk DB] Running embedded local PostgreSQL (PGlite) at ${dataDir}`);
    }

    await seedDefaultData(dbSingleton);
    dbStatus = "ready";
    lastDbError = null;
    return dbSingleton;
  })().catch((err) => {
    // Allow automatic retry on the next request once the database finishes waking/restoring
    initializedPromise = null;
    dbSingleton = null;
    rawPgPool = null;
    rawPgliteClient = null;
    dbStatus = "error";
    lastDbError = err instanceof Error ? err.message : String(err);
    throw err;
  });

  return initializedPromise;
}

export async function seedDefaultData(db: TableFolkDb): Promise<void> {
  await db
    .insert(schema.cafeDefinitions)
    .values({
      id: "cafe_sunlit_oak",
      slug: "sunlit-oak",
      name: "Sunlit Oak Café",
      mapId: "cozy-cafe-v1",
      maxPlayers: 30,
      isPublic: true,
    })
    .onConflictDoNothing();

  const games = [
    {
      id: "game_treasure_trails",
      slug: "treasure-trails",
      title: "Gold Mole",
      tagline: "Chart the sunlit ruins — and unmask the secret Impostors!",
      description:
        "A hidden-role path-building card game for 3–8 players. Explorers build a continuous trail from Base Camp to the hidden Treasure Chest while Impostors break tools, drop dead-ends, and bluff Peek Vault intel.",
      category: "Hidden-Role",
      minPlayers: 3,
      maxPlayers: 8,
      estimatedMinutes: 15,
      difficulty: "Medium",
      coverTheme: "from-amber-200 via-emerald-100 to-teal-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_hearthvale",
      slug: "hearthvale",
      title: "Tile Town",
      tagline: "Build a sunlit valley of towns, lantern roads & hilltop windmills!",
      description:
        "A cozy tile-laying strategy game for 2–5 architects. Always hold a 2-tile hand, double completed road scores with Roadside Lanterns, surround Windmills for 9 points, and deploy your double-strength Mayor pawn to win big town majorities.",
      category: "Strategy",
      minPlayers: 2,
      maxPlayers: 5,
      estimatedMinutes: 6,
      difficulty: "Easy",
      coverTheme: "from-amber-100 via-lime-100 to-emerald-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_velvet_masque",
      slug: "velvet-masque",
      title: "Mask Swap",
      tagline: "Swap masks under the curtain, bluff your role & race to 13 Gold!",
      description:
        "A chaotic social bluffing & memory party game for 3–8 guests. Memorize the masks at Curtain Call, secretly swap (or fake-swap!) cards under the Velvet Cloak, announce bold powers, and dare rivals to a simultaneous Showdown!",
      category: "Social Bluffing",
      minPlayers: 3,
      maxPlayers: 8,
      estimatedMinutes: 10,
      difficulty: "Easy",
      coverTheme: "from-rose-200 via-amber-100 to-purple-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_sunstone_guild",
      slug: "sunstone-guild",
      title: "Gem Craft",
      tagline: "Draft radiant gems, craft permanent Relic discounts & attract Royal Patrons!",
      description:
        "A cozy gem-drafting engine builder for 2–4 artisans inspired by Splendor. Collect Ruby, Sapphire, Emerald, Amethyst, Pearl, and Wild Sunstone Gold to forge Relic cards that permanently reduce future costs, spark Tier I Catalysts, build 2× Grand Masterworks, and race to 15 Prestige!",
      category: "Engine Builder",
      minPlayers: 2,
      maxPlayers: 4,
      estimatedMinutes: 8,
      difficulty: "Easy",
      coverTheme: "from-indigo-200 via-amber-100 to-emerald-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_harborreach",
      slug: "harborreach",
      title: "Hex Island",
      tagline: "Chart a sunlit hex island, trade at coastal harbors & build bustling Towns!",
      description:
        "A cozy resource-trading & island settlement strategy game for 2–4 pioneers inspired by Catan. Roll 2d6 to harvest Timber, Clay, Wool, Grain, and Ore, beat dry spells with the Harbor Compass, trade at 2:1 Harbors or with rivals, outfox the Bandit Fox, and race to 10 VP!",
      category: "Trading & Strategy",
      minPlayers: 2,
      maxPlayers: 4,
      estimatedMinutes: 12,
      difficulty: "Medium",
      coverTheme: "from-teal-200 via-amber-100 to-emerald-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_dawnspire",
      slug: "dawnspire",
      title: "Wonder Draft",
      tagline: "Draft three eras of sunlit wonders, trade with neighbors & score 7 paths — all at once!",
      description:
        "A zero-downtime simultaneous card-drafting civilization builder for 2–7 players inspired by 7 Wonders. Draft hands Left → Right → Left across 3 Eras, chain structures for free, borrow neighbor resources automatically, clash Shields each Era, and raise your Sunlit or Starlit Wonder!",
      category: "Card Drafting",
      minPlayers: 2,
      maxPlayers: 7,
      estimatedMinutes: 8,
      difficulty: "Medium",
      coverTheme: "from-fuchsia-200 via-amber-100 to-rose-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_lantern_watch",
      slug: "lantern-watch",
      title: "Spy Vote",
      tagline: "Form covert courier teams, read the council ledger & light 3 coastal beacons!",
      description:
        "A cozy gaslamp-noir social deduction game for 4–8 players inspired by The Resistance & Avalon. Nominate courier teams, cast simultaneous public Approve/Reject votes, watch every voting pattern in the Council Ledger, peer through the Brass Spyglass, and protect the Oracle from the Nightblade!",
      category: "Social Deduction",
      minPlayers: 4,
      maxPlayers: 8,
      estimatedMinutes: 10,
      difficulty: "Medium",
      coverTheme: "from-slate-200 via-indigo-100 to-amber-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_grand_promenade",
      slug: "grand-promenade",
      title: "Rent King",
      tagline: "Stroll Sunlit Boulevard, bid in sealed auctions & build Grand Hotels!",
      description:
        "A brisk, cozy Monopoly-inspired boulevard board game for 2–6 players on a compact 24-space loop. Buy colored districts or trigger instant simultaneous Sealed-Bid Auctions, build evenly up to 3 Shops + 1 Grand Hotel, propose 1-click trades, and race to the $2,500 or $4,000 Net Worth goal!",
      category: "Property & Trading",
      minPlayers: 2,
      maxPlayers: 6,
      estimatedMinutes: 12,
      difficulty: "Medium",
      coverTheme: "from-emerald-200 via-amber-100 to-teal-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_gilded_deeds",
      slug: "gilded-deeds",
      title: "Deal Steal",
      tagline: "Draw 2, play 3, counter with No Deal! & race to 3 complete property sets!",
      description:
        "A sharp, fast-paced Monopoly Deal-inspired action card game for 2–5 players. Draw 2 (or 5 if empty!), bank cash & spare actions, lay deeds & freely rearrange Wilds, launch Rent & Deal Breaker combos, counter attacks with No Deal! chains, and settle debts cleanly with Auto-Select Minimum!",
      category: "Action Cards",
      minPlayers: 2,
      maxPlayers: 5,
      estimatedMinutes: 8,
      difficulty: "Easy",
      coverTheme: "from-amber-200 via-yellow-100 to-orange-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_chroma_flip",
      slug: "chroma-flip",
      title: "One Card",
      tagline: "Match vibrant symbols, stack +2/+4 up to +12, call bluffs & shout ONE CARD!",
      description:
        "An exhilarating colorblind-safe UNO-inspired card party game for 2–8 players. Match colors & corner shapes (◆ ● ▲ ★), stack +2/+4 capped cleanly at +12, challenge Wild +4 bluffs, toggle 7-0 Chaos hand swaps, use Smart Draw, and smash CHROMA! or CATCH (+2)!",
      category: "Card Party",
      minPlayers: 2,
      maxPlayers: 8,
      estimatedMinutes: 6,
      difficulty: "Easy",
      coverTheme: "from-rose-200 via-amber-100 to-sky-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_sketch_relay",
      slug: "sketch-relay",
      title: "Draw Chain",
      tagline: "Write wacky prompts, paint with Flood-Fill & laugh through the Album Showcase!",
      description:
        "A joyful Gartic Phone-inspired drawing & telephone party game for 2–8 players (and solo with hilarious Practice Bots!). Choose from 5 studio modes — Classic Telephone, Speed Knock-Off, Sandwich, Finish the Doodle & Flipbook Studio — with Flood-Fill, Onion-Skin, emoji reactions, and Comic Strip downloads!",
      category: "Drawing Party",
      minPlayers: 2,
      maxPlayers: 8,
      estimatedMinutes: 10,
      difficulty: "Easy",
      coverTheme: "from-violet-200 via-pink-100 to-amber-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_bistro_pass",
      slug: "bistro-pass",
      title: "Chef Pass",
      tagline: "Pass ingredients around the kitchen ring, prep & plate 3 waves for 3 Michelin Stars!",
      description:
        "A frantic, joyful Family Style-inspired cooperative circular-kitchen cooking party game for 2–8 chefs! Relay fragmented ingredients Left & Right around the table, 1-tap Chop/Sear Wave 2–3 dishes, keep your 6-slot Prep Counter clear, use the Supply Compass & Shout Pills, and protect your 5 Kitchen Hearts!",
      category: "Co-op Kitchen",
      minPlayers: 2,
      maxPlayers: 8,
      estimatedMinutes: 7,
      difficulty: "Easy",
      coverTheme: "from-orange-200 via-amber-100 to-rose-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_skillet_rush",
      slug: "skillet-rush",
      title: "Cook Rush",
      tagline: "Procedurally randomized fair Overcooked kitchens — Co-op or Mirrored Versus!",
      description:
        "A real-time open-kitchen cooking game for 2–4 chefs (+ Solo with AI Sous-Chefs) where every match generates a BFS-verified random kitchen from 6 spatial archetypes, 4 cuisine packs (Burgers, Soups, Sushi, Pasta & Pizza), and a halfway Kitchen Twist — with path-normalized 1–3★ Co-op stars, identically mirrored 1v1/2v2 Versus kitchens, dirty plate washing, fire extinguishers, and raw ingredient throwing!",
      category: "Co-op & Versus Kitchen",
      minPlayers: 2,
      maxPlayers: 4,
      estimatedMinutes: 3,
      difficulty: "Medium",
      coverTheme: "from-amber-200 via-orange-100 to-red-200",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_crowd_hunt",
      slug: "crowd-hunt",
      title: "Crowd Hunt",
      tagline: "Top-down hide & seek in bustling NPC rooms — blend in or put fakes in Jail!",
      description:
        "Hide in plain sight across 4 multi-room partitioned venues packed with 18–38 lively NPCs! Scales smoothly from 2 to 16 players (1–4 Seekers with individual Hearts) across 3 rotating rounds. Seekers trigger Café Callout to freeze nearby NPCs and force Hiders to match the emote, earn +1 Heart and +20s per real capture, and read room-level task & Last Call clues!",
      category: "Hide & Seek Party",
      minPlayers: 2,
      maxPlayers: 16,
      estimatedMinutes: 6,
      difficulty: "Easy",
      coverTheme: "from-sky-200 via-teal-100 to-amber-100",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_night_trial",
      slug: "night-trial",
      title: "Night Trial",
      tagline: "Hidden roles by night, courtroom trials by day — expose the Syndicate or fool the Square!",
      description:
        "A cozy Town-of-Salem-style social deduction mystery for 5–16 players across 12 distinct roles! Use secret night powers as Inspector, Tracker, Healer, Bodyguard, Warden, Distractor, or Mayor—or strike from the shadows as Syndicate Boss, Enforcer, Framer, Lone Wolf, or chaotic Trickster. Keep a Smart Casebook (Last Will), debate at Dawn, put suspects on the Trial Stand, and vote Guilty or Innocent!",
      category: "Social Deduction",
      minPlayers: 5,
      maxPlayers: 16,
      estimatedMinutes: 10,
      difficulty: "Medium",
      coverTheme: "from-indigo-200 via-violet-100 to-amber-100",
      isAvailable: true,
      tutorialAvailable: true,
    },
    {
      id: "game_matcha_dominoes",
      slug: "matcha-dominoes",
      title: "Tea Tiles",
      tagline: "Cozy pattern-building café classic (Coming in Wave 2)",
      description:
        "Draft hand-painted ceramic tea tiles and arrange matching botanical sets around the table. Relaxed strategy for 2–4 players.",
      category: "Strategy",
      minPlayers: 2,
      maxPlayers: 4,
      estimatedMinutes: 12,
      difficulty: "Easy",
      coverTheme: "from-emerald-100 via-lime-100 to-amber-100",
      isAvailable: false,
      tutorialAvailable: false,
    },
    {
      id: "game_lantern_duel",
      slug: "lantern-duel",
      title: "Bluff Duel",
      tagline: "Quick 2-player bluffing card duel (Coming in Wave 2)",
      description:
        "Outwit a single opponent across three quick rounds of hidden bids and lantern light tricks.",
      category: "Card Games",
      minPlayers: 2,
      maxPlayers: 2,
      estimatedMinutes: 8,
      difficulty: "Easy",
      coverTheme: "from-rose-100 via-orange-100 to-amber-200",
      isAvailable: false,
      tutorialAvailable: false,
    },
  ];

  for (const g of games) {
    await db
      .insert(schema.gameCatalogue)
      .values(g)
      .onConflictDoUpdate({
        target: schema.gameCatalogue.slug,
        set: {
          title: g.title,
          tagline: g.tagline,
          description: g.description,
          category: g.category,
          minPlayers: g.minPlayers,
          maxPlayers: g.maxPlayers,
          estimatedMinutes: g.estimatedMinutes,
          difficulty: g.difficulty,
          coverTheme: g.coverTheme,
          isAvailable: g.isAvailable,
          tutorialAvailable: g.tutorialAvailable,
        },
      });
  }

  const ttTutorial = {
    id: "tut_treasure_trails_en",
    gameSlug: "treasure-trails",
    locale: "en",
    summary:
      "Explorers build an unbroken trail from Base Camp to the hidden Treasure Chest among 3 Sealed Vaults. Secret Impostors break tools, drop Dead-Ends, and bluff Peek Vault intel to run the deck dry.",
    rulesMarkdown: `### Goal of the Game
- **Explorers** win the round the instant an unbroken open trail connects **Base Camp (0,2)** to the hidden **Treasure Chest** among the 3 Sealed Vaults.
- **Impostors** win if the **Expedition Deck** and all player hands run empty without reaching the Treasure Chest.

### On Your Turn (Choose 1 Action)
1. **Place a Path Tile:** Requires all 3 tools working (**Lantern**, **Compass**, **Pickaxe**). Tap **Flip 180°** before dropping onto a glowing green cell linked to Base Camp.
2. **Play an Action Card:** **Break** or **Fix** a matching tool icon, privately scout a vault with **Peek Vault**, or clear a blocking tile with **Blast Tile**.
3. **Discard 1 Card:** Toss 1 card face-down to pass quietly and draw a fresh card.
4. **Quick Fix (Self-Rescue):** Discard **2 cards** face-down to immediately repair 1 of your own broken tools!

### Scoring
- **Explorers Win:** **+2 Stars** each, plus **+1 Clutch Star** to the Explorer who connects the Treasure Chest.
- **Impostors Win:** **+4 Stars** (1 Impostor), **+3 Stars** each (2 Impostors), or **+2 Stars** each (3 Impostors).`,
    cardReferenceJson: [
      {
        name: "Open Path Tiles (31)",
        category: "Path",
        icon: "game-trails",
        description:
          "Crossroads, T-forks, straights, and corners that extend the open route from Base Camp toward the Vaults.",
      },
      {
        name: "Blocked Dead-Ends (9)",
        category: "Sabotage Path",
        icon: "boulder",
        description:
          "Rockfalls and blocked corners that legally snap to paths and halt progress until cleared by Blast Tile.",
      },
      {
        name: "Break Tool Cards (9)",
        category: "Sabotage",
        icon: "break-pickaxe",
        description:
          "Break a rival's Lantern, Compass, or Pickaxe (exact matching tool icon). Broken players cannot lay path tiles.",
      },
      {
        name: "Fix Tool & Dual Fix (9)",
        category: "Support",
        icon: "fix-lantern",
        description:
          "Repair 1 broken tool on yourself or an ally. Dual Fix cards mend either of the 2 icons shown.",
      },
      {
        name: "Peek Vault (5)",
        category: "Intel",
        icon: "action-peek-vault",
        description:
          "Privately inspect 1 unrevealed Sealed Vault to learn whether it hides the Treasure Chest or Empty Ruins.",
      },
      {
        name: "Blast Tile (3)",
        category: "Clear",
        icon: "action-blast-tile",
        description:
          "Destroy any placed Path or Dead-End tile on the board (Base Camp and Vaults stay protected).",
      },
    ],
    faqJson: [
      {
        q: "Can I place a path tile next to a Dead-End to go past it?",
        a: "No! Every new tile must connect to an unbroken Open Path traceable back to Base Camp. Clear Dead-Ends with Blast Tile or route around them.",
      },
      {
        q: "What happens if we connect an Empty Ruins decoy vault?",
        a: "The decoy flips open into a regular connector and the round keeps going! Now the whole table knows the Treasure Chest is in one of the remaining vaults.",
      },
      {
        q: "What if I have 2 broken tools and use Quick Fix?",
        a: "Quick Fix lets you pick which broken tool to repair in exchange for discarding 2 cards face-down. You can still be fixed by teammates too!",
      },
      {
        q: "Can an Impostor use Peek Vault and lie in chat?",
        a: "100% yes! Peek Vault badges only appear on the caster's screen, so bluffing vault locations is a classic Impostor move.",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(ttTutorial)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: ttTutorial.summary,
        rulesMarkdown: ttTutorial.rulesMarkdown,
        cardReferenceJson: ttTutorial.cardReferenceJson,
        faqJson: ttTutorial.faqJson,
        updatedAt: new Date(),
      },
    });

  const hvTutorialValues = {
    id: "tut_hearthvale_en",
    gameSlug: "hearthvale",
    locale: "en",
    summary:
      "Lay scenic valley tiles from a 2-tile hand to build Walled Towns, double-scoring Lantern Roads, and 9-Star Hilltop Windmills. Deploy Villagers and your Strength-2 Mayor to claim the most Stars!",
    rulesMarkdown: `### Goal of the Game
- Score the most **Stars** by placing tiles and claiming **Walled Towns**, **Cobble Roads**, and **Hilltop Windmills**.
- Pick **Cozy (36 tiles, ~5m)** for a fast café match or **Grand (54 tiles, ~9m)** for sprawling shared kingdoms!

### On Your Turn (2 Quick Steps)
1. **Place 1 of Your 2 Tiles:** You always hold a **2-tile Architect Hand**. Tap a glowing green spot, spin **Rotate 90°** to match every touching edge, and confirm!
2. **Claim a Feature (Optional):** Place 1 available Folk (**Villager = 1** or **Mayor = 2**) onto an **unclaimed** Town, Road, or Windmill on the tile you just placed — or tap **Skip**.

### Scoring & Folk Return
- **Completed Town:** 2-tile mini-town = **3 Stars** (+2/Crest); 3+ tile town = **2 Stars/tile + 2 Stars/Crest**.
- **Completed Road:** **1 Star/tile** — doubled to **2 Stars/tile** if the road includes any glowing **Roadside Lantern**!
- **Hilltop Windmill:** **9 Stars** as soon as all 8 surrounding spots are filled (9/9).
- **Majorities & Ties:** Highest total Folk strength wins full points (**ties share full points!**), and all Folk return to your supply immediately.
- **Game End:** Unfinished Towns (1/tile + 1/Crest), unfinished Roads (1/tile), and unfinished Windmills (1 + neighbors) award final Stars!`,
    cardReferenceJson: [
      {
        name: "Walled Towns & Crests",
        category: "Feature",
        icon: "hv-town",
        description:
          "Close every town wall to score 3 Stars (2 tiles) or 2 Stars/tile + 2 Stars per golden Crest Shield (3+ tiles).",
      },
      {
        name: "Cobble & Lantern Roads",
        category: "Feature",
        icon: "hv-lantern",
        description:
          "Close both ends (or loop) for 1 Star/tile — doubled to 2 Stars/tile if the road contains a glowing Lantern!",
      },
      {
        name: "Hilltop Windmills",
        category: "Landmark",
        icon: "hv-windmill",
        description:
          "Claim the Windmill and fill all 8 surrounding squares (9/9) for an instant 9-Star payout.",
      },
      {
        name: "5 Villagers + 1 Mayor",
        category: "Your Folk",
        icon: "hv-mayor",
        description:
          "Villagers have Strength 1; your golden Mayor has Strength 2. Merge separate towns or roads to steal or tie majority!",
      },
      {
        name: "2-Tile Architect Hand",
        category: "Twist",
        icon: "game-hearthvale",
        description:
          "Always choose between 2 valley tiles so you can plan ahead on rivals' turns and avoid dead draws.",
      },
      {
        name: "Twin Walls (Split Towns)",
        category: "Tactical Tile",
        icon: "hv-wall",
        description:
          "Two separate town edges on opposite sides — perfect for capping one town while launching a sneaky merger!",
      },
    ],
    faqJson: [
      {
        q: "Can I place a Folk onto a Town or Road someone already claimed?",
        a: "Not directly — you can only place on an unclaimed feature. However, you CAN claim a separate nearby town/road and later bridge them together to merge and contest majority!",
      },
      {
        q: "What happens if two players tie for the highest Folk strength?",
        a: "Both tied players earn the FULL score for that feature, and all Folk immediately return to their owners!",
      },
      {
        q: "Do I lose my Mayor forever after placing them?",
        a: "Never! Your Mayor returns to your supply the instant their Town, Road, or Windmill is completed.",
      },
      {
        q: "Do two Lanterns on the same road make it 4× points?",
        a: "No — having 1 or more Roadside Lanterns activates the 2× Lantern Road bonus (2 Stars per tile) once the road is completed.",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(hvTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: hvTutorialValues.summary,
        rulesMarkdown: hvTutorialValues.rulesMarkdown,
        cardReferenceJson: hvTutorialValues.cardReferenceJson,
        faqJson: hvTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const vmTutorialValues = {
    id: "tut_velvet_masque_en",
    gameSlug: "velvet-masque",
    locale: "en",
    summary:
      "Memorize every Mask during 6s Curtain Call, swap (or fake-swap!) cards under the crimson curtain, announce bold powers without peeking, and race to 13 Gold (10 in Blitz)!",
    rulesMarkdown: `### Goal of the Game
- Every guest begins with **6 Gold** and **1 Secret Mask**.
- First player to reach **13 Gold** *(or **10 Gold** in Quick Blitz)* wins the Velvet Crown immediately!

### Curtain Call & Opening Shuffle
- All Masks start **face-up for 6 seconds** so you can memorize who holds what — then flip face-down!
- In 3–5 player games, extra Masks sit on the **Velvet Stage** so 6 Masks are always in play.
- **Turns 1 & 2** are Opening Shuffle turns *(Swap / Fake-Swap only)* to stir instant mystery. From **Turn 3 onward**, all 3 actions unlock!

### On Your Turn — Pick 1 of 3 Actions
1. **Under the Cloak (Swap or Fake-Swap):** Pull any rival or Velvet Stage card behind the crimson curtain and secretly choose **Really Swap** or **Fake Swap**. Everyone sees the exact same swirl!
2. **Peek at Your Mask:** Privately flip your own card face-up for **3.5 seconds** to refresh your memory.
3. **Announce a Mask:** Claim ANY active Mask without peeking! All rivals with 1+ Gold get **7 seconds** simultaneously to click **Let It Slide** or **Challenge**:
   - **Unchallenged:** Your mask stays hidden and you trigger its power!
   - **Challenged (Showdown!):** All claimants flip at once. Whoever **truly holds** the Mask triggers its power immediately *(even out of turn!)* — every wrong claimant pays **1 Gold** into the **Fine Box**!

### Balance Upgrades
- **Zero Bankruptcy Anti-Climax:** Hitting 0 Gold never ends the match abruptly — you simply can't Challenge while broke until you earn Gold back.
- **Capped Swings:** Magistrate collects up to **4 Gold** from the Fine Box (+1g from Bank if empty), and Illusionist swaps fortunes capped at **±4 Gold**.`,
    cardReferenceJson: [
      {
        name: "Monarch (3–8p)",
        category: "Gold Engine",
        icon: "vm-monarch",
        description:
          "Collect +3 Gold from the Royal Bank. Huge payout — and a magnet for Showdowns!",
      },
      {
        name: "Patron (3–8p)",
        category: "Gold + Intel",
        icon: "vm-patron",
        description:
          "Collect +2 Gold from the Bank AND secretly peek at any 1 rival or Velvet Stage mask.",
      },
      {
        name: "Magistrate (3–8p)",
        category: "Fine Box",
        icon: "vm-magistrate",
        description:
          "Scoop up to 4 Gold from the Fine Box (or +1 Gold stipend from the Bank if empty).",
      },
      {
        name: "Trickster (3–8p)",
        category: "Steal",
        icon: "vm-trickster",
        description:
          "Steal 1 Gold from your left neighbor and 1 Gold from your right neighbor.",
      },
      {
        name: "Illusionist (3–8p)",
        category: "Comeback",
        icon: "vm-illusionist",
        description:
          "Choose any rival and swap Gold totals — capped at ±4 Gold transferred.",
      },
      {
        name: "Jester (3–8p)",
        category: "Chaos",
        icon: "vm-jester",
        description:
          "Gain +1 Gold AND secretly swap (or fake-swap!) any 2 OTHER masks on the table!",
      },
      {
        name: "Taxmaster (7–8p)",
        category: "Anti-Leader",
        icon: "vm-taxmaster",
        description:
          "Steal 2 Gold directly from the richest rival (choose if tied).",
      },
      {
        name: "Smuggler (8p)",
        category: "Heist Win",
        icon: "vm-smuggler",
        description:
          "Hold 10+ Gold (8+ in Blitz) to WIN IMMEDIATELY! Otherwise gain +1 Gold & Peek your mask.",
      },
    ],
    faqJson: [
      {
        q: "Can I bluff a Mask even if I genuinely forgot what card I'm holding?",
        a: "YES! That's the heart of Mask Swap. If nobody challenges you, your card stays face-down and you trigger the power anyway — and sometimes you accidentally hold the exact Mask you claimed!",
      },
      {
        q: "What happens if multiple players challenge the same announcement?",
        a: "All claimants flip together in a Showdown! At most one guest truly holds that Mask — they immediately trigger its power (even out of turn), and EVERY other claimant pays 1 Gold into the Fine Box!",
      },
      {
        q: "What if nobody in the Showdown holds the claimed Mask?",
        a: "Every claimant — including the announcer — pays 1 Gold into the Fine Box, and no power triggers. Great news for whoever claims Magistrate next!",
      },
      {
        q: "What happens if I drop to 0 Gold?",
        a: "You stay in the gala! You cannot Challenge while at 0 Gold, but on your turn you can Announce any Mask, Swap, or Peek to bounce straight back.",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(vmTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: vmTutorialValues.summary,
        rulesMarkdown: vmTutorialValues.rulesMarkdown,
        cardReferenceJson: vmTutorialValues.cardReferenceJson,
        faqJson: vmTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const sgTutorialValues = {
    id: "tut_sunstone_guild_en",
    gameSlug: "sunstone-guild",
    locale: "en",
    summary:
      "Draft radiant gems, craft Artisan Relics for permanent discounts, spark Tier I Catalysts & 2× Masterworks, welcome Royal Patrons (+3★), and race to 15 Prestige!",
    rulesMarkdown: `### Goal of the Game
- Race to **15 Prestige** *(or **12 Prestige** in Quick mode)* by crafting **Artisan Relics** and welcoming **Royal Guild Patrons**.
- Reaching the target triggers the **Final Round** so every artisan finishes an equal number of turns. Ties break by **fewest crafted Relics**, then **most gems**.

### On Your Turn — Pick 1 Action
1. **Take 3 Different Gems:** Pick **1 each** of up to 3 different base colors *(Ruby, Sapphire, Emerald, Amethyst, Pearl — never Gold directly)*.
2. **Take 2 Matching Gems:** Pick **2 of the same base color**, ONLY if that bank stack currently has **4 or more** gems remaining.
3. **Reserve a Relic (+1 Wild Gold):** Lock any **face-up Market card** *(or draw blind from a Tier I / II / III deck)* into your private Reserve Tray *(max 3)* and gain **+1 Sunstone Gold Wild** if available!
4. **Craft a Relic:** Spend gems matching the card's cost minus your **permanent Engine Discounts** *(Sunstone Gold automatically covers any shortfall)*. You gain its **Prestige** and a **permanent Gem Discount** for the rest of the match!

### Cozy Signature Twists & End-of-Turn Rules
- **⚡ Tier I Catalysts:** Crafting a spark-badged Tier I Relic immediately refunds **+1 free gem** of its color from the bank!
- **2× Grand Masterworks:** Select Tier III Relics grant **double (+2) permanent gem discounts**, propelling you toward Royal Patrons!
- **10-Gem Hand Cap:** Hold at most **10 gems** at the end of your turn — if over, return excess gems of your choice.
- **Royal Guild Patrons (+3★):** The instant your permanent discounts match a face-up Patron's requirements, they visit your guild permanently for **+3 Prestige** *(max 1 Patron per turn)*!`,
    cardReferenceJson: [
      {
        name: "5 Base Gems (Ruby, Sapphire, Emerald, Amethyst, Pearl)",
        category: "Gem Bank",
        icon: "sg-ruby",
        description:
          "Take 3 different colors OR 2 of one color (when 4+ remain in stock). Max 10 total gems in hand.",
      },
      {
        name: "Sunstone Gold (Wild)",
        category: "Wild Token",
        icon: "sg-gold",
        description:
          "Earned ONLY when Reserving a Relic. Counts as any gem color automatically when crafting!",
      },
      {
        name: "Tier I — Workshop & ⚡ Catalysts",
        category: "Engine Starters",
        icon: "sg-emerald",
        description:
          "Low-cost relics (0–1★) that build permanent gem discounts. ⚡ Catalyst cards refund +1 matching gem immediately!",
      },
      {
        name: "Tier II — Atelier Relics",
        category: "Mid-Game",
        icon: "sg-sapphire",
        description:
          "Balanced 1–3★ relics that bridge your engine toward Royal Patrons and Tier III crown jewels.",
      },
      {
        name: "Tier III — Grand Masterworks (2×)",
        category: "High Prestige",
        icon: "sg-amethyst",
        description:
          "Worth 3–5 Prestige! Select Masterworks grant 2× permanent gem discounts to unlock Patrons in a single leap.",
      },
      {
        name: "Royal Guild Patrons (+3★)",
        category: "Bonus Milestone",
        icon: "sg-patron",
        description:
          "Automatically visit your guild when your permanent discounts match their requirement — free +3 Prestige!",
      },
    ],
    faqJson: [
      {
        q: "Do permanent Engine Discounts get spent when I craft a new Relic?",
        a: "Never! Every Relic you craft stays in your workshop forever, permanently lowering future costs — eventually making Tier I Relics completely FREE!",
      },
      {
        q: "Why can't I take 2 of the same gem sometimes?",
        a: "Taking 2 matching gems requires at least 4 gems of that color in the bank BEFORE you take them (leaving 2+ behind).",
      },
      {
        q: "Can opponents see cards I reserve?",
        a: "If you reserve a face-up Market card, rivals can see what you locked away. If you reserve blind from a Tier deck top, it stays strictly private until you craft it!",
      },
      {
        q: "How do ties break at the end of the Final Round?",
        a: "Highest Prestige wins. If tied, the artisan with FEWER crafted Relic cards wins (rewarding a leaner engine!), then most remaining gems.",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(sgTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: sgTutorialValues.summary,
        rulesMarkdown: sgTutorialValues.rulesMarkdown,
        cardReferenceJson: sgTutorialValues.cardReferenceJson,
        faqJson: sgTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const hrTutorialValues = {
    id: "tut_harborreach_en",
    gameSlug: "harborreach",
    locale: "en",
    summary:
      "Found 2 coastal Cottages, roll 2d6 to harvest Timber/Clay/Wool/Grain/Ore, beat droughts with the Harbor Compass, trade with Harbors or rivals, and race to 10 VP (8 VP in Quick mode)!",
    rulesMarkdown: `### Goal of the Game
- Race to **10 Victory Points** *(or **8 VP** in Quick mode)* on your turn!
- Earn VP from **Cottages (+1 VP)**, **Towns (+2 VP)**, **Longest Trade Route (+2 VP, 5+ roads)**, **Largest Harbor Watch (+2 VP, 3+ Scouts)**, and secret **Landmark Charter Scrolls (+1 VP)**.

### Founding Setup (Snake Draft)
- Place **1 free Cottage + 1 adjacent Road**, then in reverse turn order place your **2nd Cottage + Road**.
- Your **2nd Cottage** immediately harvests **1 starting resource** from every bordering terrain hex!

### On Your Turn
1. **Roll 2d6:** Unblocked hexes matching the sum produce **1 resource per Cottage** and **2 per Town**!
   - **Dry-Spell Compass (🧭):** Every non-7 roll where you harvest **0 resources** gives **+1 Compass Charge** *(max 3)*. Redeem 3 Charges on your turn for **any 1 resource**!
   - **Rolling 7 (Bandit Fox 🦊):** Pioneers holding **8+ cards** discard half; the roller moves the Fox to block a hex and steals **1 random card** from an adjacent rival!
2. **Trade & Build (Any Order):**
   - **Road** *(1 Timber + 1 Clay)* · **Cottage** *(1 Timber + 1 Clay + 1 Wool + 1 Grain)* · **Town Upgrade** *(2 Grain + 3 Ore)* · **Guild Scroll** *(1 Wool + 1 Grain + 1 Ore)*.
   - **Harbor & Bank Swaps:** Trade **4:1** anytime, **3:1** on any General Harbor, or **2:1** on a matching Resource Harbor — or post a **Player Trade Offer** to rivals & bots!
3. **End Turn:** Passes clockwise.`,
    cardReferenceJson: [
      {
        name: "5 Island Resources",
        category: "Harvest",
        icon: "hr-timber",
        description:
          "Timber (Forest), Clay (Hills), Wool (Pasture), Grain (Fields), and Ore (Mountains). Never adjacent 6 & 8 tokens!",
      },
      {
        name: "Cottage (1 VP) & Town (2 VP)",
        category: "Settlements",
        icon: "hr-cottage",
        description:
          "Cottages harvest 1 resource per adjacent roll (must sit 2+ roads from other buildings). Upgrade to Towns for 2 VP & 2× harvest!",
      },
      {
        name: "Coastal Harbors (3:1 & 2:1)",
        category: "Maritime Trade",
        icon: "hr-harbor",
        description:
          "Settle on a glowing dock vertex to unlock instant 3:1 Any or 2:1 specialized resource trading!",
      },
      {
        name: "Harbor Compass (Dry-Spell Relief)",
        category: "Signature Twist",
        icon: "tool-compass",
        description:
          "Gain +1 Charge on dry non-7 rolls. At 3 Charges, claim ANY 1 resource you choose on your turn!",
      },
      {
        name: "Bandit Fox (Roll 7 / Ranger Scout)",
        category: "Take-That",
        icon: "hr-bandit",
        description:
          "Blocks harvest on its hex and steals 1 random card from an adjacent rival. 3+ Ranger Scouts earn Largest Watch (+2 VP)!",
      },
      {
        name: "Guild Scrolls (5 Types)",
        category: "Tactics",
        icon: "hr-scroll",
        description:
          "Ranger Scout, Road Builder (2 free roads), Harvest Plenty (+2 any), Guild Monopoly, and secret Landmark Charter (+1 VP)!",
      },
    ],
    faqJson: [
      {
        q: "Why can't I build a Cottage next to another Cottage?",
        a: "By the Distance Rule, every Cottage or Town must sit at least 2 road edges away from ALL existing buildings (yours or rivals').",
      },
      {
        q: "How does the Dry-Spell Compass work?",
        a: "Whenever a non-7 roll produces 0 resources for you, you gain +1 Compass Charge (up to 3). On your turn, tap Redeem Compass to claim any 1 resource you want!",
      },
      {
        q: "Can I play a Guild Scroll on the same turn I bought it?",
        a: "Action Scrolls (Scout, Road Builder, Plenty, Monopoly) can be played starting on your NEXT turn (max 1 per turn). Secret Landmark Charter (+1 VP) scrolls count immediately!",
      },
      {
        q: "Do Practice Bots accept player trade offers?",
        a: "Yes! When you post a trade offer, Bots evaluate whether it helps their next build and accept fair offers or decline within a second!",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(hrTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: hrTutorialValues.summary,
        rulesMarkdown: hrTutorialValues.rulesMarkdown,
        cardReferenceJson: hrTutorialValues.cardReferenceJson,
        faqJson: hrTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const dsTutorialValues = {
    id: "tut_dawnspire_en",
    gameSlug: "dawnspire",
    locale: "en",
    summary:
      "Draft 3 Eras of sunlit wonders simultaneously! Build structures, chain upgrades for free, borrow neighbor resources automatically, clash Shields each Era, and score across 7 paths!",
    rulesMarkdown: `### Goal of the Game
- Build the most illustrious ancient kingdom across **3 Eras** *(18 simultaneous drafting turns)* and finish with the highest **7-Category Victory Point** total!
- Choose **Sunlit Wonders (Balanced)** or **Starlit Wonders (Asymmetric Powers)** before starting.

### Simultaneous Turn Loop (Zero Downtime!)
1. **Pick 1 Card from Your Hand** and choose **1 of 3 Actions** at the same time as every other player:
   - **Build Structure:** Pay its resource/coin cost, use a **Free Chain** prerequisite *(0 Gold!)*, or borrow missing neighbor resources automatically (**2g**, or **1g** with Markets!).
   - **Raise Wonder Stage:** Tuck any card under your Wonder to build the next Stage *(pays the Stage's cost, NOT the card's!)*.
   - **Sell Card:** Discard face-down for **+3 Gold** *(or **+4 Gold** with the **Sunlit Caravan Bonus** if you have the lowest Gold!)*.
2. **Pass Remaining Hand:** **Left** in Era I, **Right** in Era II, and **Left** in Era III!
3. **End-of-Era Military Clashes:** Compare **Shields** against both Neighbors — win **+1★ / +3★ / +5★** per Era, or take **−1★** on defeat!`,
    cardReferenceJson: [
      {
        name: "Raw Materials (Brown) & Fine Crafts (Silver)",
        category: "Production",
        icon: "ds-wonder",
        description:
          "Produce Timber, Stone, Clay, Ore, Glass & Silk every turn — neighbors can also pay you Gold to borrow them!",
      },
      {
        name: "Civic Monuments (Blue)",
        category: "Direct VP",
        icon: "ds-civic",
        description:
          "Reliable, massive Victory Points (+2★ to +8★) — many unlock for FREE via Era I → II → III chains!",
      },
      {
        name: "Commerce & Markets (Yellow)",
        category: "Trade & Gold",
        icon: "ds-commerce",
        description:
          "Lower neighbor trade rates from 2g → 1g, add Wild resources, grant Gold bursts, and score Era III bonuses!",
      },
      {
        name: "Military Garrisons (Red)",
        category: "Shields ⚔",
        icon: "ds-military",
        description:
          "Out-muscle Left & Right neighbors at the end of each Era for +1★, +3★, and +5★ Victory Tokens!",
      },
      {
        name: "Science Academies (Green)",
        category: "Exponential VP",
        icon: "ds-science",
        description:
          "Collect Tablets, Compasses & Gears: score n² per matching symbol PLUS +7★ per complete set of all 3!",
      },
      {
        name: "Grand Guilds (Purple — Era III)",
        category: "Endgame Combos",
        icon: "ds-guild",
        description:
          "High-impact Era III cards scoring off your and your neighbors' cards, Wonder stages, defeats, or Wild Science!",
      },
    ],
    faqJson: [
      {
        q: "Does borrowing a neighbor's resource remove it from them?",
        a: "Never! Resources are renewable every turn — you simply pay them 2 Gold (or 1 Gold with a Trade Market) and both kingdoms can still use that resource on the same turn!",
      },
      {
        q: "How does Free Chaining work?",
        a: "Certain Era II and Era III structures show a green FREE CHAIN badge if you already built their prerequisite (like Sunlit Altar → Sun Temple → Pantheon) — build them for 0 Gold and 0 resources!",
      },
      {
        q: "How does 2-Player Wonder Draft work?",
        a: "In 2-player Caravan Duel mode, 3 hands rotate around the table and the neutral Caravan discards 1 card each turn so drafting stays full of fresh choices while you duel head-to-head!",
      },
      {
        q: "What is the Sunlit Caravan Bonus?",
        a: "Whenever you sell a card for Gold while holding the lowest Gold at the table (or tied for lowest), the Sunlit Caravan adds +1 bonus Gold (+4g instead of +3g)!",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(dsTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: dsTutorialValues.summary,
        rulesMarkdown: dsTutorialValues.rulesMarkdown,
        cardReferenceJson: dsTutorialValues.cardReferenceJson,
        faqJson: dsTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const lwTutorialValues = {
    id: "tut_lantern_watch_en",
    gameSlug: "lantern-watch",
    locale: "en",
    summary:
      "Form covert courier teams, read every vote in the Council Ledger, and light 3 coastal beacons before hidden Shadow Moles extinguish them — with zero player elimination!",
    rulesMarkdown: `### Goal of the Game
- **Loyal Watch:** Light **3 of 5 Coastal Beacons** *(and keep **The Oracle** hidden from the Nightblade in Oracle & Shade mode!)*.
- **Shadow Moles:** Extinguish **3 Beacons**, force **5 Rejected Proposals** in a row *(Council Collapse)*, OR unmask **The Oracle** after 3 beacons are lit!

### Round Loop (Zero Elimination!)
1. **Propose Team:** The **Lantern Commander** *(rotates clockwise after every vote)* selects the exact number of couriers required for the current Beacon.
2. **Council Vote:** Every player simultaneously casts a **public Approve (✓) or Reject (✕)** vote. All votes flip together and are permanently logged in the **Council Vote Ledger**!
   - **Strict Majority Approve:** The team departs on the mission.
   - **Tie or Majority Reject:** Chaos rises *(+1)*. **5 consecutive rejections = instant Shadow Collapse Win!**
3. **Secret Mission:** Selected couriers secretly play **Light Beacon (✓)** *(Loyal must play Light)* or **Extinguish (✕)** *(Shadow may Sabotage or bluff Light)*. Cards shuffle anonymously before reveal!
4. **Brass Spyglass *(Oracle Mode, 5–8p after Missions 2, 3 & 4)*:** The holder privately inspects one unchecked courier's true faction, then hands them the Spyglass.
5. **Final Unmasking *(Oracle Mode)*:** If the Loyal Watch lights 3 Beacons, the **Nightblade** gets one last call to name **The Oracle** and steal victory!`,
    cardReferenceJson: [
      {
        name: "Light Beacon / Extinguish",
        category: "Secret Mission Cards",
        icon: "lw-beacon",
        description:
          "Loyal Watch couriers may only play Light Beacon. Shadow Moles may play Extinguish to sabotage — or bluff Light! Mission 4 at 7–8 players requires 2 Extinguish cards to fail!",
      },
      {
        name: "The Oracle (Loyal Seer)",
        category: "Oracle & Shade Mode",
        icon: "lw-oracle",
        description:
          "Secretly sees the Shadow Moles (except the Veiled Mole at 7–8p). Steer votes without drawing the Nightblade's eye!",
      },
      {
        name: "The Warden (6–8 Players)",
        category: "Oracle & Shade Mode",
        icon: "lw-warden",
        description:
          "Sees TWO silhouettes — the true Oracle and the Shadow Mirage decoy — and must deduce who to trust and shield!",
      },
      {
        name: "Nightblade & Shadow Moles",
        category: "Shadow Faction",
        icon: "lw-nightblade",
        description:
          "Know their fellow Moles from Turn 1. If the Watch reaches 3 Lit Beacons, the Nightblade gets one dramatic shot to unmask the Oracle!",
      },
      {
        name: "Brass Spyglass (5–8 Players)",
        category: "Private Inspection",
        icon: "lw-spyglass",
        description:
          "Activates after Missions 2, 3, and 4 in Oracle & Shade mode: privately reveals one unchecked player's faction, then passes the Spyglass to them!",
      },
      {
        name: "Council Vote Ledger",
        category: "Core Deduction Tool",
        icon: "lw-commander",
        description:
          "Always visible beside the board — tracks every Commander's proposed crew, every public Approve/Reject vote, and every shuffled Beacon tally!",
      },
    ],
    faqJson: [
      {
        q: "Does anyone ever get eliminated during Spy Vote?",
        a: "Never! Every player stays active in every council proposal, debate, and public vote from Beacon 1 to the dramatic finale.",
      },
      {
        q: "What happens on a tied Council Vote?",
        a: "Approval requires a strict majority (more Approves than Rejects). A tie counts as REJECTED, advances Chaos (+1), and passes the Commander Seal clockwise!",
      },
      {
        q: "Why does Mission 4 say '2 Fails' in 7–8 player games?",
        a: "In 7–8 player matches, Beacon 4 (Tidegate Spire) requires TWO Extinguish cards to fail — if only 1 Shadow sabotages, the beacon still lights!",
      },
      {
        q: "What is the difference between Classic Watch and Oracle & Shade?",
        a: "Classic Watch is pure Resistance deduction (Loyal Couriers vs Shadow Moles only). Oracle & Shade adds the Oracle, Warden, Nightblade, Mirage, Veiled Mole, Brass Spyglass, and the Final Oracle Unmasking!",
      },
    ],
    videoUrl: null,
  };

  await db
    .insert(schema.gameTutorials)
    .values(lwTutorialValues)
    .onConflictDoUpdate({
      target: schema.gameTutorials.gameSlug,
      set: {
        summary: lwTutorialValues.summary,
        rulesMarkdown: lwTutorialValues.rulesMarkdown,
        cardReferenceJson: lwTutorialValues.cardReferenceJson,
        faqJson: lwTutorialValues.faqJson,
        updatedAt: new Date(),
      },
    });

  const extraTutorials = [
    {
      id: "tut_grand_promenade_en",
      gameSlug: "grand-promenade",
      locale: "en",
      summary:
        "Roll 2d6 around the 24-space Sunlit Boulevard, buy deeds or trigger simultaneous Sealed-Bid Auctions, complete color districts to build 3 Shops + 1 Grand Hotel, and hit the Net Worth target first!",
      rulesMarkdown: `### Goal of the Game
- Be the first tycoon to reach the **Net Worth target** (**$2,500** in Quick mode or **$4,000** in Classic mode), be the **Last Tycoon Standing**, or hold the highest **Net Worth** after **20 Rounds**!
- **Net Worth** = Cash + Property Values + Buildings Value (mortgaged deeds count at half value).

### On Your Turn
1. **Roll 2d6:** Stroll the 24-space loop. Passing **Promenade Start** pays **+$200**; landing directly on Start pays **+$300**! Rolling doubles grants an extra roll (3 doubles in a row sends you to Cozy Jail).
2. **Buy or Sealed-Bid Auction:** Land on an unowned property to buy at list price — OR decline to trigger a **Simultaneous Sealed-Bid Auction** where every rival submits 1 hidden bid at once!
3. **Build, Mortgage & Trade:** Own every deed in a color district to **double base rent** and build evenly up to **3 Shops + 1 Grand Hotel**. Instant **Mortgage / Unmortgage** and **1-Click Trade Offers** keep every match snappy!
4. **Market Plaza & Event Cards:** Landing on **Market Plaza** awards a **+$100 catch-up stipend** to the lowest-net-worth player; **Sunlit Gazette** & **Town Chest** cards give you a strategic choice between two options!`,
      cardReferenceJson: [
        {
          name: "6 Colored Districts (13 Deeds)",
          category: "Properties",
          icon: "game-promenade",
          description:
            "Complete any 2–3 deed color district to double unimproved rent and unlock Shops & Grand Hotels.",
        },
        {
          name: "Shops (1–3) & Grand Hotel",
          category: "Development",
          icon: "gp-hotel",
          description:
            "Build evenly across a completed district up to 3 Shops, then upgrade to a gleaming Grand Hotel for massive rent.",
        },
        {
          name: "Sealed-Bid Auctions",
          category: "Fast Distribution",
          icon: "gp-auction",
          description:
            "Whenever an unowned deed is declined, every player submits one secret bid simultaneously — highest bid claims the deed immediately!",
        },
        {
          name: "Tram Stations & Guild Exchange",
          category: "Transit & Utility",
          icon: "gp-tram",
          description:
            "Own both Tram Stations to double fare rent; Guild Exchange charges rent scaled to the dice roll!",
        },
        {
          name: "Gazette & Town Chest Choices",
          category: "Event Cards",
          icon: "gp-gazette",
          description:
            "16 interactive event cards letting you pick between two tactical rewards, jumps, or Escape Passes!",
        },
        {
          name: "Cozy Jail & Market Plaza",
          category: "Corner Spaces",
          icon: "coin-gold",
          description:
            "Escape Cozy Jail via $50 bail, Escape Pass, or rolling doubles (max 3 turns). Market Plaza grants +$100 to the lowest-net-worth player!",
        },
      ],
      faqJson: [
        {
          q: "Why does Rent King finish in 8–15 minutes instead of 3 hours?",
          a: "The compact 24-space loop, mandatory simultaneous Sealed-Bid Auctions, Net Worth victory targets ($2,500 / $4,000), and a 20-Round cap eliminate slow endgames while keeping every trade and hotel thrilling!",
        },
        {
          q: "How do Sealed-Bid Auctions resolve ties?",
          a: "All bids stay hidden until everyone submits (or passes). If two players tie for the top bid, the player earliest clockwise after the player who declined the deed wins!",
        },
        {
          q: "What happens if I owe more rent than my cash on hand?",
          a: "You enter Debt Settlement where you can sell Shops/Hotels or Mortgage deeds to raise the exact shortfall before declaring bankruptcy.",
        },
        {
          q: "Do Practice Bots respond to 1-click Trade Offers?",
          a: "Yes! Bots evaluate set completion, cash value, and district synergy before accepting or declining your offer cleanly.",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_gilded_deeds_en",
      gameSlug: "gilded-deeds",
      locale: "en",
      summary:
        "Draw 2 cards (or 5 if empty!), play up to 3 cards per turn to bank cash, build property sets, play Rent & Action attacks, block rivals with No Deal!, and be first to 3 complete sets!",
      rulesMarkdown: `### Goal of the Game
- Be the first mogul to assemble **3 Complete Property Sets** of **different colors** on your Estate (or **2 Sets** in Quick mode)!
- Every complete set must contain **at least 1 real colored deed** (preventing pure-Rainbow instant sets).

### On Your Turn (Draw → Play up to 3 → Discard to 7)
1. **Draw 2 Cards** *(or **Draw 5** if your hand starts completely empty!)*.
2. **Play up to 3 Cards** in any combination:
   - **Bank Money:** Place Cash ($1M–$10M) or any unused Action/Rent card into your Bank.
   - **Place Property / Wild:** Build your colored sets. **Rearranging Wilds (Move Wild) is 100% FREE** and never uses one of your 3 plays!
   - **Play Action / Rent:** Trigger Pass Go (+2 cards), Rent + Double The Rent, Debt Collector ($5M), Gala Birthday ($2M from all), Sly Deal, Forced Deal, or Deal Breaker *(locked on Round 1!)*.
3. **Discard Down to 7:** If holding more than 7 cards when ending your turn, discard the extras.

### Counter Chains & Clean Payments
- **No Deal! Stack:** Any targeted attack opens a live reaction window — play **No Deal!** to cancel it (and attackers can counter back with their own **No Deal!** chain!).
- **No-Change Payments:** Pay rent from Bank or Table Properties using **Auto-Select Minimum** so you never overpay by accident!`,
      cardReferenceJson: [
        {
          name: "Property Deeds & Wilds",
          category: "Estate Building",
          icon: "gd-wild",
          description:
            "10 color districts (set sizes 2, 3, or 4) plus Dual-Color Wilds and Rainbow Wilds. Moving Wilds on your turn is FREE!",
        },
        {
          name: "Cash Notes & Bank ($1M–$10M)",
          category: "Defense",
          icon: "gd-bank",
          description:
            "Bank cash or spare Action cards to shield your properties from Rent and Debt Collector demands.",
        },
        {
          name: "No Deal! Counter",
          category: "Reaction",
          icon: "gd-nodeal",
          description:
            "Play out of turn during a Counter Window to negate Rent, Debt Collector, Sly/Forced Deal, or Deal Breaker — even counter another No Deal!",
        },
        {
          name: "Deal Breaker & Steals",
          category: "High-Impact Actions",
          icon: "gd-dealbreaker",
          description:
            "Deal Breaker steals an entire completed set (unlocked from Round 2 onward!); Sly Deal steals 1 loose deed; Forced Deal swaps deeds!",
        },
        {
          name: "Rent, Wild Rent & Double Rent",
          category: "Income Attacks",
          icon: "coin-gold",
          description:
            "Charge rent based on your matching set size — stack Double The Rent (uses 2 plays) plus Boutiques (+$3M) & Grand Villas (+$4M)!",
        },
        {
          name: "Pass Go, Birthday & Debt Collector",
          category: "Utility & Cash",
          icon: "game-deeds",
          description:
            "Pass Go draws +2 cards immediately; Gala Birthday demands $2M from everyone; Debt Collector demands $5M from one rival!",
        },
      ],
      faqJson: [
        {
          q: "Why couldn't I play Deal Breaker on Turn 1?",
          a: "TableFolk's Deal Breaker Guard locks Deal Breaker during Round 1 so nobody loses an opening set before getting a fair first turn!",
        },
        {
          q: "Do I get change when paying $3M rent with a $5M bill?",
          a: "No! Payments never give change — that's why keeping small $1M/$2M bills in your Bank and using Auto-Select Minimum is so handy!",
        },
        {
          q: "Does moving a Dual or Rainbow Wild cost one of my 3 plays?",
          a: "Never! Rearranging Wilds across your Estate during your turn is completely free (as long as you don't break a set that already holds a Boutique/Villa).",
        },
        {
          q: "Can two Rainbow Wilds alone count as a complete 2-card set?",
          a: "No — every complete set must contain at least 1 real colored Property Deed so Rainbow Wilds stay balanced and exciting.",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_chroma_flip_en",
      gameSlug: "chroma-flip",
      locale: "en",
      summary:
        "Match colorblind-safe colors & symbols (◆ ● ▲ ★), stack +2/+4 capped cleanly at +12, challenge Wild +4 bluffs, toggle 7-0 Chaos swaps, and shout CHROMA! before rivals CATCH you!",
      rulesMarkdown: `### Goal of the Game
- Be the first player to empty your hand!
- Play **Quick Single Round** *(first empty hand wins immediately)* or **Classic 150-Point Match** *(score remaining cards in rivals' hands across rounds)*.

### On Your Turn
1. **Play a Matching Card:** Match the top discard card's **Color** *(◆ Crimson, ● Cobalt, ▲ Emerald, ★ Amber)*, its **Number / Action Symbol**, or drop a **Wild / Wild +4**!
2. **Smart Draw 1:** No legal card? Tap **Draw 1**. If that drawn card is immediately playable, choose **Play Drawn** or **Keep & Pass** in 1 click!
3. **CHROMA! & CATCH (+2):** When playing down to **1 card**, pre-arm **"Arm CHROMA!"** or hit **"SHOUT CHROMA!"** fast — if you forget, any rival can smash **"CATCH! (+2)"** before the next card lands!

### Server-Enforced House Rules
- **Capped Stacking (+12 Max):** Stack **+2 on +2** and **Wild +4 on Wild +4**, strictly capped at **+12** so matches stay thrilling!
- **Wild +4 Bluff & Challenge:** Target of an opening Wild +4 can **Accept (+4)** or **Challenge Bluff!** If the player secretly held the active color, **they draw 4 instead**; if innocent, the challenger draws **6**!
- **2p Reverse = Skip** & optional **7-0 Chaos** *(7 swaps hands with a chosen rival; 0 rotates every hand in play direction!)*.`,
      cardReferenceJson: [
        {
          name: "4 Colorblind-Safe Suits",
          category: "Core Cards (0–9)",
          icon: "game-chroma",
          description:
            "Every color pairs with a crisp corner emblem: ◆ Crimson, ● Cobalt, ▲ Emerald, and ★ Amber for 100% accessibility.",
        },
        {
          name: "Stacking +2 & Wild +4 (Max +12)",
          category: "Penalty Chains",
          icon: "cf-stack",
          description:
            "Deflect +2 onto +2 or Wild +4 onto Wild +4 to pass a growing stack to the next rival — capped cleanly at +12!",
        },
        {
          name: "Wild & Wild +4 Bluff Challenge",
          category: "Mind Games",
          icon: "cf-wild",
          description:
            "Pick any new active color! Victims of an opening Wild +4 can Challenge Bluff: guilty draws 4, innocent challenger draws 6!",
        },
        {
          name: "Skip & Reverse (2p = Skip!)",
          category: "Direction Control",
          icon: "cf-reverse",
          description:
            "Reverse flips the glowing direction ring around the oval felt — and acts as an instant Skip in 2-player duels!",
        },
        {
          name: "CHROMA! Arm & CATCH (+2)",
          category: "Last-Card Callout",
          icon: "cf-megaphone",
          description:
            "Pre-arm CHROMA! at 2 cards or shout it when dropping to 1 — catch forgetful rivals for +2 penalty cards!",
        },
        {
          name: "7-0 Chaos Mode (Optional)",
          category: "House Rule Twist",
          icon: "star-gold",
          description:
            "Enable 7-0 in Host Settings so playing 7 swaps your hand with any rival and playing 0 rotates all hands!",
        },
      ],
      faqJson: [
        {
          q: "How does the Wild +4 Challenge work?",
          a: "If someone plays Wild +4 against you (when not already stacking), you can tap Challenge Bluff! The server secretly verifies whether they held a card matching the previous active color — if guilty, THEY draw 4 and you play; if innocent, you draw 6!",
        },
        {
          q: "Can I stack a +2 on a Wild +4?",
          a: "Stacking matches tiers: +2 stacks on +2, and Wild +4 stacks on Wild +4 — and any penalty stack caps cleanly at +12 max!",
        },
        {
          q: "What does Reverse do in a 2-player Window Nook game?",
          a: "In 2-player matches, Reverse acts canonically as a Skip so you immediately play again!",
        },
        {
          q: "How does Arm CHROMA! work?",
          a: "When you hold 2 cards, tap Arm CHROMA! before playing your card so you automatically shout CHROMA! the moment you hit 1 card — zero lag stress!",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_sketch_relay_en",
      gameSlug: "sketch-relay",
      locale: "en",
      summary:
        "Pick from 5 creative drawing modes, write funny prompts, paint with Flood-Fill & Onion-Skin on the spiral sketchbook, and laugh through the synchronized Album Showcase!",
      rulesMarkdown: `### Goal of the Game
- Create hilarious visual telephone chains, speed knock-offs, doodle twists, or looping flipbook animations with friends or witty Café Practice Bots!

### 5 Playable Studio Modes
1. **Classic Telephone:** Write a funny prompt → Next player Draws it → Next player Guesses it → alternating around the circle!
2. **Speed Knock-Off:** Write → Draw → Redraw the previous sketch faster and faster as the timer shrinks!
3. **Sandwich:** Write → Draw → Draw again → Final Guess!
4. **Finish the Doodle (Complement):** Draw starter lines → Next artist paints ON TOP of your locked strokes to twist the scene!
5. **Flipbook Studio (Animation):** Paint frame by frame with translucent **Onion-Skin** ghosting, then watch your group's looping GIF-style animation!

### Pro Sketchbook Tools & Album Showcase
- **Full Studio Toolkit:** Pen (**B**), Eraser (**E**), real **Flood-Fill Bucket (G)**, Line (**L**), Rect (**R**), Ellipse (**O**), Eyedropper (**I**), Onion-Skin (**H**), 20-step **Undo/Redo (Ctrl+Z/Y)**, 18 swatches + Recent Colors!
- **Dynamic Timer:** When enabled, the sprint countdown only triggers once the majority clicks **DONE!** (gated until at least 1 stroke is drawn so nobody skips blank!).
- **Album Showcase:** Step through every chain together, fire live emoji reactions (**😂 🔥 🤯 🎨**), earn Superlative Awards, and **Download Comic Strip PNG**!`,
      cardReferenceJson: [
        {
          name: "Pen, Shapes & Flood-Fill Bucket",
          category: "Drawing Studio",
          icon: "sr-bucket",
          description:
            "Every tool carries clear labels & hotkeys (B Pen, E Eraser, G Fill Bucket, L Line, R Rect, O Ellipse, I Eyedropper) plus touch support!",
        },
        {
          name: "Onion-Skin & Flipbook Studio",
          category: "Animation Mode",
          icon: "sr-flipbook",
          description:
            "Toggle faint previous-frame ghosting (H) to draw smooth collaborative animations that loop at 2/4/6 FPS in the Showcase!",
        },
        {
          name: "5 Always-Visible Mode Presets",
          category: "Setup Options",
          icon: "game-sketch",
          description:
            "Telephone, Speed Knock-Off, Sandwich, Finish the Doodle, and Flipbook Studio — each with clear flow pills & Estimated Duration.",
        },
        {
          name: "Dynamic Timer & Inspire Me",
          category: "Pacing Helpers",
          icon: "sr-brush",
          description:
            "Stuck for an idea? Hit Inspire Me for a cozy prompt! Dynamic Timer waits calmly until the majority clicks DONE!",
        },
        {
          name: "Album Showcase & Reactions",
          category: "Grand Reveal",
          icon: "sr-album",
          description:
            "Watch each sketchbook unfold synchronously with 😂 🔥 🤯 🎨 reactions, Fun Superlative Awards, and 1-click Comic Strip PNG export!",
        },
        {
          name: "Café Practice Bots",
          category: "Solo & Fill-In",
          icon: "star-gold",
          description:
            "Bots write funny prompts, sketch recognizable vector doodles (cats, rockets, pizza, castles & more), guess creatively, and react in the Showcase!",
        },
      ],
      faqJson: [
        {
          q: "Can I play Draw Chain solo or with just 1 friend?",
          a: "Yes! Add Café Practice Bots at any table (or launch Guided Practice) — bots write prompts, draw charming doodles, guess your drawings, and react in the Album Showcase!",
        },
        {
          q: "Why is my DONE! button disabled on a drawing round?",
          a: "DONE! unlocks automatically once you paint at least 1 stroke so nobody accidentally submits a blank canvas!",
        },
        {
          q: "Can I save our funny drawing chains after the match?",
          a: "Absolutely! Click Download Comic Strip PNG inside the Album Showcase to export the whole chain (or individual drawings) cleanly.",
        },
        {
          q: "What does Dynamic Timer do?",
          a: "Instead of rushing slow drawers right away, Dynamic Timer waits calmly until more than half the room clicks DONE!, then starts a brisk final sprint clock!",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_bistro_pass_en",
      gameSlug: "bistro-pass",
      locale: "en",
      summary:
        "Work together around the circular kitchen! Plate matching ingredients (1-tap Prep in Waves 2–3), pass others Left or Right around the ring, keep counters clear, and earn 3 Michelin Stars!",
      rulesMarkdown: `### Goal of the Game
- **Pure Co-op Teamwork:** Clear **3 Dinner Service Waves** *(Wave 1: Appetizers · Wave 2: Main Courses + 1-Tap Prep · Wave 3: Grand Dessert Rush)* before your team loses all **5 Shared Kitchen Hearts**!
- Finish with **5/4/1+ Hearts** to earn a **3-Star, 2-Star, or 1-Star Michelin Café Rating** plus MVP Awards!

### Circular Supply-Chain Actions
1. **Check Your Dish Ticket:** Your active timed recipe needs 2–4 ingredients, while your Pantry Chute mostly drops items needed by OTHER chefs around the ring!
2. **Pass Left (←) or Pass Right (→):** Slide ingredients to your adjacent neighbors along the shortest path around the circle.
3. **1-Tap Prep & Plate:** When a needed ingredient reaches your 6-slot Prep Counter, tap **Plate**! In Waves 2 & 3, tap amber **Chop / Sear** once to prep it first!
4. **Compost Clutter:** Never let your 6-slot counter hit **6/6 FULL** — a full counter blocks incoming passes from teammates! Tap **Compost** on unneeded items to stay open.

### Online Co-op Upgrades
- **Supply-Chain Compass:** On in **Cozy Service** *(off in **Chaos Rush**)* — displays a subtle **←** or **→** badge showing the shortest route to whichever chef needs that ingredient!
- **Shout Pills & Neighbor Badges:** Tap missing ingredients on your ticket or 1-click Shout Pills to call out live requests!`,
      cardReferenceJson: [
        {
          name: "Timed Dish Tickets (3 Waves)",
          category: "Team Orders",
          icon: "bp-dish",
          description:
            "Complete Appetizers, Main Courses, and Grand Desserts before timers expire — each expired ticket costs 1 shared Kitchen Heart!",
        },
        {
          name: "Circular Pass Lanes (← / →)",
          category: "Supply Chain",
          icon: "bp-pass",
          description:
            "Every chef sits in a ring (Left ↔ You ↔ Right). Pass ingredients clockwise or counter-clockwise along the shortest route!",
        },
        {
          name: "1-Tap Prep (Chop / Sear)",
          category: "Waves 2 & 3",
          icon: "bp-prep",
          description:
            "Ingredients with an amber Prep badge take 1 crisp click to Chop or Sear before plating — you can even pre-prep items for teammates!",
        },
        {
          name: "6-Slot Prep Counter & Compost",
          category: "Workspace",
          icon: "game-bistro",
          description:
            "Hold up to 6 ingredients. A 6/6 full counter blocks incoming passes — Compost clutter quickly to keep the kitchen flowing!",
        },
        {
          name: "5 Kitchen Hearts & Michelin Stars",
          category: "Victory Rating",
          icon: "bp-heart",
          description:
            "Protect all 5 shared Hearts across 3 Waves to earn up to 3 Michelin Café Stars plus Top Plater, Relay Hero & Cleanest Counter MVPs!",
        },
        {
          name: "Supply Compass & Shout Pills",
          category: "Co-op Signals",
          icon: "tool-compass",
          description:
            "Cozy Service shows shortest ←/→ compass hints on every ingredient; tap Shout Pills or ticket items to ping teammates without voice chat!",
        },
      ],
      faqJson: [
        {
          q: "Why does my pantry keep dropping ingredients I don't need?",
          a: "That's the joyful core of Chef Pass! Each chef's chute deliberately drops ingredients needed by OTHER chefs around the ring so the team must relay them Left and Right!",
        },
        {
          q: "What happens when a neighbor's counter says FULL (6/6)?",
          a: "You cannot pass to them until they Plate, Pass, or Compost at least 1 item to open a slot — hit the 'Counter Full!' Shout Pill or relay around the other direction!",
        },
        {
          q: "What is the difference between Cozy Service and Chaos Rush?",
          a: "Cozy Service turns ON the Supply-Chain Compass arrows (← / →) on every counter item so routing is crystal clear. Chaos Rush disables the compass for pure communication mayhem!",
        },
        {
          q: "Can we lose to bad luck if a needed ingredient never spawns?",
          a: "Never! Our Anti-Softlock Pantry Spawner monitors active dish tickets and guarantees missing ingredients periodically drop onto teammates' counters.",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_skillet_rush_en",
      gameSlug: "skillet-rush",
      locale: "en",
      summary:
        "Cook in a brand-new BFS-validated random kitchen every match! Chop, sear, boil, bake, wash dirty plates, douse fires, and toss ingredients across counters in Co-op or Mirrored Versus!",
      rulesMarkdown: `### Goal of the Game
- **Co-op Kitchen (1–4p + Bots):** Serve tickets before time runs out to hit **difficulty-normalized 1–3★ star targets** calibrated automatically from your random kitchen's walking distance!
- **Mirrored Versus (1v1 / 2v2):** Both teams get **identically mirrored random kitchens** and the **exact same order sequence** — highest total tips wins with zero RNG advantage!

### Controls (Desktop & Touch)
- **Move:** \`WASD\` / Arrow Keys *(or Touch Virtual Joystick)*
- **Grab / Drop / Plate / Serve:** \`Space\` *(or Grab / Serve button)*
- **Chop / Wash / Extinguish / Throw:** Hold or tap \`E\` *(tapping \`E\` while holding a raw/chopped ingredient tosses it across counters!)*
- **Dash:** \`Shift\` *(zip past teammates smoothly with soft bump-past!)*

### Fair Procedural Randomization
1. **6-Second Blueprint Preview:** Every shift opens with labeled station tags (\`SERVE\`, \`SINK\`, \`CHOP\`, \`STOVE\`, \`OVEN\`) so everyone learns the random kitchen together.
2. **4 Cuisine Packs:** *Café Burgers*, *Hearth Soups*, *Sushi Bar*, and *Bistro Pasta & Pizza* — every spawned station matches the active menu.
3. **Halfway Kitchen Twist:** At 50% time, a dynamic twist activates (*Belt Flip*, *Dinner Rush +50% tips*, *VIP 2× Tickets*, or *Sliding Pass*).
4. **Seed Replay:** Every kitchen displays a **Seed Code** (\`SR-XXXX\`) — choose **Replay Same Kitchen** or **New Random Kitchen** on the results screen!`,
      cardReferenceJson: [
        {
          name: "6 Spatial Kitchen Archetypes",
          category: "Fair Randomizer",
          icon: "game-skillet",
          description:
            "Central Island, Pass-Through Window, Twin Wings, Conveyor Hall, Split Counter & Corner Flow — all verified by BFS reachability & distance budgets!",
        },
        {
          name: "Chop, Sear, Boil & Brick Oven",
          category: "Core Cooking",
          icon: "srush-skillet",
          description:
            "Chop raw veggies/patties on boards, sear in skillets, simmer soups/rice/pasta in pots, or bake topped pizza plates in the brick oven!",
        },
        {
          name: "Dirty Plates & Dish Sink",
          category: "Kitchen Flow",
          icon: "srush-plate",
          description:
            "Served dishes return dirty at Plate Return — drop them into the blue Sink and hold E to wash fresh clean plates!",
        },
        {
          name: "Overcook Fire & Extinguisher",
          category: "Hazard Control",
          icon: "srush-fire",
          description:
            "Pull finished pans and ovens before the warning bar maxes out! If fire ignites, grab the red Extinguisher and hold E before it spreads!",
        },
        {
          name: "Ingredient Throwing & Dash",
          category: "Speed Tech",
          icon: "srush-dash",
          description:
            "Press E while holding a raw or chopped ingredient to toss it over pass counters or straight into pots — and Shift to Dash!",
        },
        {
          name: "Leftmost Tip Streak & Halfway Twist",
          category: "Scoring",
          icon: "star-gold",
          description:
            "Serve the leftmost ticket first to chain ×1–×4 Tip Streaks, then ride the halfway twist for massive VIP or Dinner Rush payouts!",
        },
      ],
      faqJson: [
        {
          q: "How does random kitchen generation stay fair without hand-made stages?",
          a: "Every random layout starts from 6 tested spatial archetypes, shuffles stations within validated zones, and passes a BFS reachability & path-distance check. In Co-op, star thresholds auto-scale to path length; in Versus, Red and Blue get exact mirror kitchens with identical order decks!",
        },
        {
          q: "How do I throw an ingredient to a teammate?",
          a: "Hold any raw or chopped ingredient, face toward a counter, teammate, or soup pot, and tap E (or Chop / Throw). Teammates with empty hands catch it automatically!",
        },
        {
          q: "Can we replay the same random kitchen to beat our score?",
          a: "Yes! Every match shows its Seed Code (SR-XXXX) in the top bar, and the post-match screen offers both 'Replay Same Kitchen' and 'New Random Kitchen'!",
        },
        {
          q: "What happens if we play Mirrored Versus with 3 players?",
          a: "Cook Rush automatically adds an AI Sous-Chef Bot to balance the 1-player side so both kitchens have equal 2v2 headcount!",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_crowd_hunt_en",
      gameSlug: "crowd-hunt",
      locale: "en",
      summary:
        "Blend into 34–38 lively NPCs across 4 multi-room venues, or patrol as a Seeker with 5 shared Strikes and lock real Hiders in Jail across 3 rotating rounds!",
      rulesMarkdown: `### Goal of the Game
- **Hiders:** Blend seamlessly into the bustling NPC crowd using matching walk speed and room activities (*Sit*, *Sip*, *Browse*, *Wave*)! Win the round if at least one Hider stays free when the timer ends (or if Seekers run out of Strikes!).
- **Seekers (1 for 2–5p · 2 for 6–8p):** Observe the crowd closely with zero gadgets — spot suspicious human behavior and **Capture** real Hiders to send them straight to the **Jail Cell**!

### Controls (Desktop & Touch)
- **Move:** \`WASD\` / Arrow Keys *(or Touch Virtual Joystick)*
- **Sprint Burst:** Hold \`Shift\` *(or Sprint button — fast escape or chase, drains stamina!)*
- **Hider Blend Action:** Press \`E\` *(or Blend button — snaps into nearby Sit/Sip/Browse/Wave pose!)*
- **Seeker Capture:** Press \`Space\` *(or Capture button / click a nearby guest!)*

### Strikes, Jail & 3 Rotating Venues
1. **7-Second Head Start:** Hiders spawn scattered inside the crowd and get 7s to blend in while Seekers wait in the Guard Post.
2. **5 Shared Seeker Strikes:** Grabbing an innocent NPC costs 1 Strike (and the guest scolds you!). Hitting 0 Strikes immediately hands the round to the Hiders.
3. **Locked in Jail:** Captured Hiders warp into the venue's barred Jail Cell until round end and can switch to a live Spectator Cam.
4. **4 Illustrated Venues:** Rotate across *Grand Bistro & Patio*, *Sunlit Library*, *Night Market Plaza*, and *Botanical Art Gallery*!`,
      cardReferenceJson: [
        {
          name: "Random Shared Guest Pool",
          category: "Disguise",
          icon: "vm-mask",
          description:
            "Every round assigns Hiders random outfits shared across 34–38 NPCs so only movement & behavior give you away!",
        },
        {
          name: "5 Shared Strikes",
          category: "Seeker Stakes",
          icon: "bp-heart",
          description:
            "Each wrong arrest on an innocent NPC costs 1 Strike — run out and the Hiders win immediately!",
        },
        {
          name: "Venue Jail Cell",
          category: "Capture",
          icon: "game-crowd",
          description:
            "Caught Hiders warp straight behind iron bars until round end and can toggle live Spectator Cam.",
        },
        {
          name: "4 Partitioned Venues",
          category: "3-Round Rotation",
          icon: "tt-map",
          description:
            "Grand Bistro, Sunlit Library, Night Market Plaza, and Botanical Art Gallery rotate with fresh Seekers each round!",
        },
      ],
      faqJson: [
        {
          q: "How many Seekers are there?",
          a: "Matches with 2–5 players have 1 Seeker; matches with 6–8 players have 2 Seekers. Seekers rotate every round across the 3-round series!",
        },
        {
          q: "How do Hiders blend in like NPCs?",
          a: "Your normal walking speed matches NPCs identically! Walk near chairs, counters, bookshelves, or fountains and press E (or Blend) to sit, sip, browse, or wave just like the crowd.",
        },
        {
          q: "What can I do if I get put in Jail?",
          a: "You can walk around inside the barred Jail Cell, drop quick emotes, or click 'Watch Cam' to follow Seekers and other rooms live until the next round begins!",
        },
      ],
      videoUrl: null,
    },
    {
      id: "tut_night_trial_en",
      gameSlug: "night-trial",
      locale: "en",
      summary:
        "Use 12 distinct Night powers, maintain a Smart Casebook (Last Will), debate at Dawn, and put suspects on the Trial Stand in a 5–16 player Town-of-Salem-style mystery!",
      rulesMarkdown: `### Goal of the Game
- **Townfolk (Inspector, Tracker, Healer, Bodyguard, Warden, Distractor, Mayor):** Uncover and exile every hidden Syndicate member and Lone Wolf!
- **Syndicate (Boss, Enforcer, Framer):** Coordinate in private Night chat, ambush Townfolk in the dark, forge fake Casebooks, and take majority control of the Square.
- **Neutrals:** **Trickster** wins immediately if they bait the Town into exiling them by Trial vote (and haunts a Guilty voter!). **Lone Wolf** hunts solo at night with Basic Defense to be last standing!

### Day / Night Cycle
1. **Night:** Tap a living player to use your role power. Syndicate shares a secret Night chat; Warden gets a private 1-on-1 Lantern Cell chat with their detainee.
2. **Dawn Reveal:** Anyone knocked out overnight has their true Role and Casebook (Last Will) published to the Square!
3. **Discussion & Voting:** Share clues or tap **Post Casebook** in 1 tap. When a suspect hits majority Accusation votes, they step onto the **Trial Stand**.
4. **Trial Defense & Judgement:** Hear the accused's defense, then vote **Guilty**, **Innocent**, or **Abstain** (revealed Mayors count 3×!).`,
      cardReferenceJson: [
        {
          name: "Smart Casebook (Last Will)",
          category: "Deduction",
          icon: "game-night",
          description:
            "Log night clues with 1 tap, post your Casebook to Square chat, or forge fake notes as Syndicate—revealed automatically if you fall!",
        },
        {
          name: "12 Iconic Roles",
          category: "Factions",
          icon: "vm-mask",
          description:
            "7 Town roles, 3 Syndicate roles, plus chaotic Trickster & Lone Wolf across Classic Trial and Chaos Square modes.",
        },
        {
          name: "Trial Stand & Mayor 3×",
          category: "Day Court",
          icon: "game-lantern",
          description:
            "Accuse suspects onto the stand, listen to their Defense, and vote Guilty or Innocent—revealed Mayors wield triple vote weight!",
        },
        {
          name: "Ghost Lounge & Bets",
          category: "Afterlife",
          icon: "bp-heart",
          description:
            "Eliminated players stay active in private Ghost Chat and place Ghost Bets on hidden villains for bonus points!",
        },
      ],
      faqJson: [
        {
          q: "Can living players see Ghost Chat or Syndicate Chat?",
          a: "Never! All 4 chat channels (Square, Syndicate Night, Warden Lantern Cell, and Ghost Lounge) are strictly isolated on the server.",
        },
        {
          q: "How does the Warden's Lantern Cell work?",
          a: "During Day, the Warden picks someone to detain. That night, the detainee is protected from external attacks, blocked from acting, and chats privately with the anonymous 'Warden'—who decides to Spare or Banish them!",
        },
        {
          q: "What happens if the Town exiles a Trickster?",
          a: "The Trickster wins immediately and gets to Haunt one player who voted Guilty the following night—so watch out for obvious bait!",
        },
      ],
      videoUrl: null,
    },
  ];

  for (const tut of extraTutorials) {
    await db
      .insert(schema.gameTutorials)
      .values(tut)
      .onConflictDoUpdate({
        target: schema.gameTutorials.gameSlug,
        set: {
          summary: tut.summary,
          rulesMarkdown: tut.rulesMarkdown,
          cardReferenceJson: tut.cardReferenceJson,
          faqJson: tut.faqJson,
          updatedAt: new Date(),
        },
      });
  }

  // Seed default cozy welcome promo code (idempotent; admins can deactivate anytime)
  await db
    .insert(schema.promoCodes)
    .values({
      code: "WELCOME",
      label: "Welcome to TableFolk Café",
      beansAmount: 100,
      itemIdsJson: [],
      maxUses: 100_000,
      usesCount: 0,
      expiresAt: null,
      isActive: true,
      createdByUserId: "system",
    })
    .onConflictDoNothing();
}
