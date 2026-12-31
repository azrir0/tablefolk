import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AvatarConfig, PersonalRoomConfig } from "@tablefolk/shared";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  supabaseUid: text("supabase_uid").unique(),
  googleSub: text("google_sub").unique(),
  tokenVersion: integer("token_version").notNull().default(1),
  isGuest: boolean("is_guest").notNull().default(true),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const playerProfiles = pgTable("player_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const avatarConfigs = pgTable("avatar_configs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  configJson: jsonb("config_json").$type<AvatarConfig>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const cafeDefinitions = pgTable("cafe_definitions", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  mapId: text("map_id").notNull(),
  maxPlayers: integer("max_players").notNull().default(30),
  isPublic: boolean("is_public").notNull().default(true),
});

export const privateCafes = pgTable("private_cafes", {
  id: text("id").primaryKey(),
  ownerUserId: text("owner_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  accessCode: text("access_code").notNull().unique(),
  maxPlayers: integer("max_players").notNull().default(16),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"),
});

export const gameCatalogue = pgTable("game_catalogue", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  minPlayers: integer("min_players").notNull(),
  maxPlayers: integer("max_players").notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull(),
  difficulty: text("difficulty").notNull(),
  coverTheme: text("cover_theme").notNull(),
  isAvailable: boolean("is_available").notNull().default(false),
  tutorialAvailable: boolean("tutorial_available").notNull().default(true),
});

export const gameTutorials = pgTable("game_tutorials", {
  id: text("id").primaryKey(),
  gameSlug: text("game_slug")
    .notNull()
    .unique()
    .references(() => gameCatalogue.slug, { onDelete: "cascade" }),
  locale: text("locale").notNull().default("en"),
  summary: text("summary").notNull(),
  rulesMarkdown: text("rules_markdown").notNull(),
  cardReferenceJson: jsonb("card_reference_json")
    .$type<Array<{ name: string; category: string; description: string; icon: string }>>()
    .notNull(),
  faqJson: jsonb("faq_json").$type<Array<{ q: string; a: string }>>().notNull(),
  videoUrl: text("video_url"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const gameSessions = pgTable("game_sessions", {
  id: text("id").primaryKey(),
  gameSlug: text("game_slug").notNull(),
  cafeRoomId: text("cafe_room_id").notNull(),
  tableId: text("table_id").notNull(),
  status: text("status").notNull().default("IN_PROGRESS"),
  configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull(),
  stateSnapshotJson: jsonb("state_snapshot_json").$type<Record<string, unknown>>(),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  endedAt: timestamp("ended_at"),
});

export const gamePlayers = pgTable("game_players", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => gameSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  displayName: text("display_name").notNull(),
  seatIndex: integer("seat_index").notNull(),
  score: integer("score").notNull().default(0),
  isWinner: boolean("is_winner").notNull().default(false),
  roleRevealed: text("role_revealed"),
});

export const playerReports = pgTable("player_reports", {
  id: text("id").primaryKey(),
  reporterId: text("reporter_id").notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason").notNull(),
  contextJson: jsonb("context_json").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const friendships = pgTable(
  "friendships",
  {
    id: text("id").primaryKey(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("friendships_requester_addressee_idx").on(
      table.requesterId,
      table.addresseeId
    ),
    index("friendships_addressee_idx").on(table.addresseeId),
  ]
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("password_reset_tokens_user_id_idx").on(table.userId)]
);

// --- Café Beans Economy, Cosmetics, Personal Rooms & Admin Gifting ---

export const userWallets = pgTable("user_wallets", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  beans: integer("beans").notNull().default(150),
  lifetimeEarned: integer("lifetime_earned").notNull().default(150),
  dailyEarnedDate: text("daily_earned_date"),
  dailyEarnedBeans: integer("daily_earned_beans").notNull().default(0),
  lastDailyBonusDate: text("last_daily_bonus_date"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const beanLedger = pgTable(
  "bean_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: text("reason").notNull(),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("bean_ledger_user_created_idx").on(table.userId, table.createdAt)]
);

export const userCosmetics = pgTable(
  "user_cosmetics",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    source: text("source").notNull().default("shop"),
    acquiredAt: timestamp("acquired_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_cosmetics_user_item_idx").on(table.userId, table.itemId),
    index("user_cosmetics_user_id_idx").on(table.userId),
  ]
);

export const userEquippedCosmetics = pgTable("user_equipped_cosmetics", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  hat: text("hat"),
  aura: text("aura"),
  frame: text("frame"),
  title: text("title"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const personalRooms = pgTable(
  "personal_rooms",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    roomCode: text("room_code").notNull().unique(),
    name: text("name").notNull(),
    accessMode: text("access_mode").notNull().default("open"),
    configJson: jsonb("config_json").$type<PersonalRoomConfig>().notNull(),
    visitsCount: integer("visits_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("personal_rooms_room_code_idx").on(table.roomCode)]
);

export const userGifts = pgTable(
  "user_gifts",
  {
    id: text("id").primaryKey(),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    senderLabel: text("sender_label").notNull().default("TableFolk Admin"),
    giftType: text("gift_type").notNull(),
    beansAmount: integer("beans_amount").notNull().default(0),
    itemIdsJson: jsonb("item_ids_json").$type<string[]>().notNull().default([]),
    note: text("note").notNull().default(""),
    claimedAt: timestamp("claimed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("user_gifts_recipient_created_idx").on(table.recipientUserId, table.createdAt)]
);

export const promoCodes = pgTable("promo_codes", {
  code: text("code").primaryKey(),
  label: text("label").notNull(),
  beansAmount: integer("beans_amount").notNull().default(0),
  itemIdsJson: jsonb("item_ids_json").$type<string[]>().notNull().default([]),
  maxUses: integer("max_uses").notNull().default(1),
  usesCount: integer("uses_count").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdByUserId: text("created_by_user_id").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const promoRedemptions = pgTable(
  "promo_redemptions",
  {
    id: text("id").primaryKey(),
    code: text("code")
      .notNull()
      .references(() => promoCodes.code, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    redeemedAt: timestamp("redeemed_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("promo_redemptions_code_user_idx").on(table.code, table.userId),
    index("promo_redemptions_user_id_idx").on(table.userId),
  ]
);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: text("id").primaryKey(),
    adminUserId: text("admin_user_id").notNull(),
    action: text("action").notNull(),
    targetUserId: text("target_user_id"),
    detailsJson: jsonb("details_json").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("admin_audit_logs_created_idx").on(table.createdAt)]
);

export const userAchievements = pgTable(
  "user_achievements",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementId: text("achievement_id").notNull(),
    beansAwarded: integer("beans_awarded").notNull().default(0),
    cosmeticAwarded: text("cosmetic_awarded"),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().notNull().default({}),
    unlockedAt: timestamp("unlocked_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_achievements_user_ach_idx").on(table.userId, table.achievementId),
    index("user_achievements_user_id_idx").on(table.userId),
  ]
);
