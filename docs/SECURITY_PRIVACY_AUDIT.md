# TableFolk Security, Privacy & Anti-Cheat Audit Report

**Audit Date:** December 30, 2026  
**Scope:** Authentication & sessions, user privacy & social presence, HTTP server/CORS/headers/rate limiting, Colyseus WebSocket rooms, Café Beans economy & cosmetics ownership, and all 14 game engines.  
**Status:** All identified vulnerabilities across server/API/web, Colyseus rooms, economy/Personal Rooms, and all 14 game engines have been patched and verified with typechecks and unit regression tests.

---

## Executive Summary

| Domain | Critical | High | Medium | Low | Status |
|---|---:|---:|---:|---:|---|
| Authentication & Sessions | 1 | 1 | 4 | 1 | Patched & Verified |
| User Privacy & Social Presence | 0 | 1 | 0 | 0 | Patched & Verified |
| HTTP Server, CORS, Headers & Rate Limiting | 0 | 2 | 3 | 1 | Patched & Verified |
| Economy, Cosmetics & Admin Gating | 0 | 1 | 0 | 1 | Patched & Verified |
| Colyseus WebSocket Rooms & Personal Room TV Access | 0 | 2 | 2 | 0 | Patched & Verified |
| All 14 Game Engines (Anti-Cheat & Privacy) | 0 | 4 | 4 | 3 | Patched + Regression Tests |

---

## 1. Authentication & Session Hardening

Audited files: `apps/game-server/src/services/auth.ts`, `apps/game-server/src/routes/api.ts`, `apps/game-server/src/index.ts`.

### Findings & Patches

1. **[CRITICAL] Authenticated Account Takeover via `POST /api/auth/upgrade` (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** Unlike `upgradeGuestWithGoogle`, `upgradeGuestToAccount` did not verify `currentUser.isGuest`. Any authenticated registered user (or attacker possessing a stolen session JWT) could call `POST /api/auth/upgrade` to overwrite the account's email and password without supplying `currentPassword`.
   - **Patch:** Enforced `if (!currentUser.isGuest) throw new AuthValidationError("This account is already registered.", 400);` before modifying credentials.

2. **[HIGH] Unauthenticated TV Display JWT Accepted by REST API Endpoints (`apps/game-server/src/routes/api.ts`, `apps/game-server/src/index.ts`)**
   - **Vulnerability:** `POST /api/tv/create` is intentionally unauthenticated for Living Room TV mode and mints a signed JWT (`sub: "tv_..."`, `isTvDisplay: true`). Because `requireAuth` and `getOptionalAuth` accepted any valid JWT from `verifyAuthToken`, an unauthenticated caller could mint a TV token and invoke authenticated endpoints (`GET /api/users/search`, `POST /api/reports`, `POST /api/cafes/private`, `POST /api/queue/enter`, `POST /api/rooms/personal/:code/join`).
   - **Patch:** Rejected `payload.isTvDisplay` inside `api.ts` (`requireAuth` returns `403`; `getOptionalAuth` returns `null`) AND added a global `/api` guard middleware in `apps/game-server/src/index.ts` that blocks TV display tokens across both `createApiRouter()` and `createEconomyRouter()`.

3. **[MEDIUM] Password Reset Token TOCTOU Replay Race (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** `completePasswordReset` read `password_reset_tokens`, checked `!tokenRow.usedAt`, ran asynchronous `scrypt`, updated the user, and only then updated `used_at`, allowing concurrent requests with the same reset link to race.
   - **Patch:** Replaced with an atomic single-statement claim (`UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL RETURNING id, user_id, expires_at`) prior to hashing and updating credentials.

4. **[MEDIUM] Missing JWT Algorithm Pinning (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** `jwtVerify(token, getJwtSecretBytes())` did not pin `algorithms: ["HS256"]`.
   - **Patch:** Pinned `{ algorithms: ["HS256"] }` in `verifyAuthToken`.

5. **[MEDIUM] Login Email Enumeration Timing Side-Channel (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** `loginAccount` returned immediately when no user matched `normalizedEmail` instead of running `scrypt`.
   - **Patch:** Executes `verifyPassword(password, DUMMY_PASSWORD_HASH)` on user miss so missing-account and wrong-password timings match.

6. **[MEDIUM] Unbounded `tokenVersionCache` Memory Growth (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** `tokenVersionCache` had no capacity cap and could grow without bound under churn.
   - **Patch:** Added `TOKEN_VERSION_CACHE_MAX_SIZE = 10_000` with expired-entry sweeping and FIFO eviction in `setCachedTokenVersion`.

7. **[LOW] Test-Only Google Verifier Override Exposed Without Production Guard (`apps/game-server/src/services/auth.ts`)**
   - **Patch:** `setGoogleTokenVerifierForTests` now throws if invoked when `process.env.NODE_ENV === "production"`.

### Verified Clean Controls
- **Password hashing:** Per-user 16-byte random salt + `crypto.scrypt` (64-byte key) + `crypto.timingSafeEqual` verification.
- **Session revocation:** `tokenVersion` is checked on both HTTP (`verifyAuthToken`) and WebSocket (`onAuth`), incremented on password change, reset, guest upgrade, and `POST /api/auth/revoke-sessions`.
- **Google OAuth:** Verified via Google's official JWKS endpoint with `issuer`, `audience`, and `email_verified` checks.
- **Account deletion:** Requires explicit `"DELETE"` confirmation and password verification for registered password accounts, anonymizes historical `game_players` rows, clears live presence/active-game/token cache, and cascades deletes across all profile, social, and economy tables (`onDelete: "cascade"`).
- **Privilege & PII non-exposure:** `isAdmin` is never writable from any client route or payload; `email`, `passwordHash`, `googleSub`, and `supabaseUid` are never returned by public profile (`/api/profile/:userId`), friends, search, or leaderboard endpoints.

---

## 2. User Privacy & Social Presence Hardening

Audited files: `apps/game-server/src/services/social.ts`, `apps/game-server/src/services/roomRegistry.ts`.

### Findings & Patches

1. **[HIGH] Private Café `accessCode` & `cafeRoomId` Leaked to Strangers & Pending Requests (`apps/game-server/src/services/social.ts`)**
   - **Vulnerability:** `getUserPresence(userId)` returns `isPrivateCafe`, `accessCode`, `cafeRoomId`, and `cafeName`. `getPlayerProfileStats` (unauthenticated `GET /api/profile/:userId`), `searchRegisteredUsers` (`GET /api/users/search`), and `getFriendsOverview` (including `PENDING` incoming/outgoing requests) returned raw presence objects without relationship checks, allowing unauthenticated visitors or non-friends to scrape private café access codes and join private rooms.
   - **Patch:** Added `sanitizePresenceForRelationship(presence, relationship)` across `mapFriendshipRow`, `searchRegisteredUsers`, and `getPlayerProfileStats`:
     - Blocked relationships receive `createOfflinePresence()`.
     - Non-friends (`none`, `incoming`, `outgoing`) viewing a user in a private café have `accessCode: null`, `cafeRoomId: null`, `cafeName: "Private Café"`, and a sanitized label (`"Playing <Game>"` or `"In a Private Café"`).
     - Only accepted `"friends"` and `"self"` receive joinable private café codes.

---

## 3. HTTP Server, Security Headers, CORS, Error Hygiene & Rate Limiting

Audited files: `apps/game-server/src/index.ts`, `apps/game-server/src/routes/api.ts`, `apps/game-server/src/middleware/rateLimit.ts`, `apps/web/next.config.ts`.

### Findings & Patches

1. **[HIGH] Production CORS Credential Reflection When `WEB_ORIGIN` Is Unset (`apps/game-server/src/index.ts`)**
   - **Vulnerability:** `resolveAllowedOrigins()` returned `true` whenever `WEB_ORIGIN` was unset, reflecting any arbitrary `Origin` header alongside `credentials: true` in production.
   - **Patch:** Replaced with `resolveCorsOrigin()`: validates every configured origin via `new URL(...)` (`http:` / `https:` only, rejects `*`), logs a security warning and returns `false` (blocking cross-origin reflection) if `NODE_ENV === "production"` and no valid `WEB_ORIGIN` is configured, and enforces an exact allowlist callback when configured.

2. **[HIGH] Raw Internal & SQL Error Messages Returned to Clients (`apps/game-server/src/routes/api.ts`, `apps/game-server/src/index.ts`)**
   - **Vulnerability:** `sendRouteError` returned `(err as Error).message` for unhandled exceptions (exposing PostgreSQL/Drizzle details); `/auth/forgot-password` exposed internal Render environment variable names (`MAIL_WEBHOOK_URL`, `RESEND_API_KEY`); malformed JSON could hit Express's default HTML error handler.
   - **Patch:** `sendRouteError` now returns only domain errors (`AuthValidationError`, `SocialServiceError`) or DB connectivity notices (`503`) and logs unexpected errors server-side while returning generic `"Internal server error."` / `"Request failed."`. Removed env-var/hosting names from `/auth/forgot-password`. Added a safe JSON fallback error middleware in `index.ts`.

3. **[MEDIUM] Missing HTTP Security Headers (`apps/game-server/src/index.ts`, `apps/web/next.config.ts`)**
   - **Patch (`apps/game-server/src/index.ts`):** Disabled `X-Powered-By` (`app.disable("x-powered-by")`) and added security headers middleware setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: same-site`, `Permissions-Policy: camera=(), geolocation=(), payment=(), usb=(), microphone=(self)`, and production `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Added `Cache-Control: no-store` on `/api/auth/*`, `/api/me*`, `/api/friends`, and `/api/users/search`.
   - **Patch (`apps/web/next.config.ts`):** Set `poweredByHeader: false` and added `async headers()` on `/(.*)` with `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (preserving `microphone=(self)` for built-in WebRTC voice chat), and `Strict-Transport-Security`.

4. **[MEDIUM] Rate Limiter Unbounded Memory Map (Spoofed-IP OOM Risk) (`apps/game-server/src/middleware/rateLimit.ts`)**
   - **Vulnerability:** `buckets` Map had no entry limit and swept only every 5 minutes.
   - **Patch:** Added `maxEntries` cap (default `10_000`), tightened sweep interval to 60 seconds (`.unref()`), and added inline expired-sweep + FIFO eviction before insertion at capacity.

5. **[MEDIUM] Missing Rate Limits on Sensitive Auth, Code-Lookup & Profile Routes (`apps/game-server/src/routes/api.ts`)**
   - **Vulnerability:** `POST /api/cafes/resolve-code` (6-char access code brute force), `POST /api/auth/reset-password`, `POST /api/auth/change-password`, `POST /api/auth/revoke-sessions`, `DELETE /api/auth/account`, `PATCH /api/me/avatar`, `PATCH /api/profile*`, `GET /api/me`, `GET /api/friends`, `GET /api/users/search`, and `GET /api/leaderboard` had no rate limiters attached.
   - **Patch:** Attached `passwordAuthLimiter` to all password/session/deletion endpoints, added `privateCodeResolveLimiter` (30/15m) on `/cafes/resolve-code`, `profileWriteLimiter` (45/15m) on profile/avatar PATCH routes, and `profileReadLimiter` on read/search/leaderboard routes.

6. **[LOW] Unbounded Moderation Report Payload (`apps/game-server/src/routes/api.ts`)**
   - **Patch:** Bounded `ReportSchema.targetUserId` to 64 chars, blocked self-reporting (`targetUserId === userId`), and capped serialized `context` at 4,096 bytes.

---

## 4. Economy, Cosmetics Ownership & Admin API Integration

Audited & integrated files: `apps/game-server/src/index.ts`, `apps/game-server/src/services/auth.ts`, `apps/game-server/src/routes/economyApi.ts` (read-only), `apps/game-server/src/services/economy.ts` (read-only).

### Findings & Patches

1. **[HIGH] Unowned Cosmetic Equip Bypass via Avatar Config Payloads (`apps/game-server/src/services/auth.ts`)**
   - **Vulnerability:** `AvatarConfigSchema` supports optional cosmetic slots (`hat`, `aura`, `frame`, `title`). Without server-side ownership validation on account creation and avatar update endpoints (`POST /api/auth/guest`, `POST /api/auth/register`, `POST /api/auth/google`, `PATCH /api/me/avatar`, `PATCH /api/profile/avatar`, `PATCH /api/profile`), a client could equip unowned shop/exclusive cosmetics for free.
   - **Patch:**
     - New accounts (`createGuestAccount`, `registerAccount`, brand-new `signInWithGoogle`) run `sanitizeNewUserAvatarConfig()` to strip any non-starter or category-mismatched cosmetic slot.
     - Existing profile/avatar updates (`updateUserProfileAndAvatar`) run `await sanitizeAvatarConfigForUser(userId, updates.avatarConfig)` from `services/economy.ts` before persisting to `avatar_configs`.
     - Mounted `createEconomyRouter()` at `app.use("/api", createEconomyRouter())` in `apps/game-server/src/index.ts` behind the HTTP security headers and TV-token block middleware.

### Verified Clean Controls in Economy & Admin Services
- Shop purchases use atomic conditional debits (`WHERE user_id = $2 AND beans >= $1`) inside PostgreSQL transactions to prevent negative balances and concurrent double-spending.
- Gift claims and promo redemptions use atomic conditional updates/inserts (`WHERE claimed_at IS NULL`, `ON CONFLICT DO NOTHING`) to prevent replay races.
- All `/api/admin/*` routes enforce server-side `assertAdminUser` (`users.is_admin`, `ADMIN_USER_IDS`, `ADMIN_EMAILS`, rejecting guests), set `Cache-Control: no-store`, and avoid leaking raw SQL errors.

---

## 5. WebSocket Anti-Cheat, Flood Protection & Personal Room TV Hardening

Created file: `apps/game-server/src/middleware/wsRateLimit.ts`.  
Patched & verified files: `apps/game-server/src/routes/api.ts`, `apps/game-server/src/rooms/CafeRoom.ts`, `apps/game-server/src/rooms/*Room.ts` (all 14 game rooms), `apps/game-server/src/services/personalRooms.ts`.

### Middleware & Landed Patches
- **Sliding-Window WS Rate Limiter (`apps/game-server/src/middleware/wsRateLimit.ts`):** Created `createWsRateLimiter(overrides?, options?)` supporting per-session buckets (`move`, `action`, `chat`, `emote`, `table`, `voice`, `sync`, `marker`) with bounded session capacity (`maxSessions = 512`), periodic `.unref()` sweep, `allow()`, `check()`, `clearSession(sessionId)` (wired into `onLeave`), and `dispose()` (wired into `onDispose`).
- **[HIGH] Personal Room TV-Attach & `onAuth` Access-Control Hardening (`apps/game-server/src/routes/api.ts`, `apps/game-server/src/rooms/CafeRoom.ts`):**
  - `POST /api/tv/attach` now detects `roomInfo.metadata?.isPersonalRoom`, verifies the supplied code matches `personalRoomCode`, and queries live DB state (`getPersonalRoomByCode`) to reject minting a TV JWT whenever `accessMode !== "open"`.
  - `CafeRoom.onCreate`/`onAuth`/`canControlTable` isolate Personal Rooms from public private-code registries, enforce live `accessMode === "open"` for TV display sessions, and restrict TV table control strictly to non-Personal private cafés and the attached table.
- **[HIGH] `CafeRoom.ts` Movement & Avatar Hardening:** Clamped `player.move` `dtSec <= 0.5` to prevent movement teleportation; enforced server-side cosmetic ownership via `validateAvatarCosmeticsOwnership`/`sanitizeAvatarConfigForUser` across `onAuth`, `player.refreshProfile`, and `profile.updateAvatar`; restricted `isTvDisplay` table controls to private non-personal cafés.
- **[MEDIUM] All 15 Colyseus Rooms (`CafeRoom.ts` + 14 Game Rooms):** Wired `wsRateLimit` across every message handler (`move`, `action`, `chat`, `emote`, `table`, `voice`, `sync`, `marker`) with session cleanup on `onLeave` and timer disposal on `onDispose`.
- **[MEDIUM] `SkilletRushRoom.ts` Spectator Isolation:** `onJoin` now sends `privateState: null` to spectators rather than passing `auth.userId` to `getPrivateState`.

---

## 6. Anti-Cheat & Privacy Audit of All 14 Game Engines

Every game engine under `packages/games/*/src/` was audited for hidden-state leakage (`getPublicState`, `events`, `log`) and action validation exploits (`validateAction`, `applyAction`: out-of-turn, `NaN`, `Infinity`, negative values, floats, integer overflow, impossible coordinates, wall clipping, client-injected `TICK`).

| # | Game Engine | Privacy (`getPublicState` / `events` / `log`) | Validation / Anti-Cheat Findings | Severity | Patch & Regression Test |
|---|---|---|---|---|---|
| 1 | `harborreach` | Clean (hands & VP scrolls hidden until `GAME_END`) | `DISCARD_RESOURCES` & `OFFER_TRADE` allowed negative/`NaN`/float resource pools (minting free resources); `MOVE_BANDIT` allowed float `hexId`; `RESPOND_TRADE` skipped proposer balance check in `validateAction`; `BANK_TRADE` lacked resource allowlist check. | **HIGH** | Added `isValidResourcePool()` (integer `0..99`), integer `hexId`, proposer balance check on `RESPOND_TRADE`, resource allowlist check + regression test. |
| 2 | `grand-promenade` | Clean (`sealedBids` hidden until reveal) | `SUBMIT_BID` allowed `NaN`/negative/float bids (poisoning auction & cash to `NaN`); `PROPOSE_TRADE` allowed negative/`NaN` `offerCash`/`requestCash` (minting free cash); `CHOOSE_EVENT_OPTION` did not validate `choiceIndex ∈ {0, 1}`. | **HIGH** | Enforced integer `>= 0` on `SUBMIT_BID` and `PROPOSE_TRADE` cash amounts, array checks on deed lists, and `choiceIndex ∈ {0, 1}` + regression test. |
| 3 | `sunstone-guild` | Clean (blind reserves mask `card` & `cardId`; decks hidden) | `TAKE_GEMS` lacked `1..3` length bound and `BASE_GEM_COLORS` check (allowing 5+ gems or wild `"gold"` in one turn, or 0-gem skip); `DISCARD_GEMS` lacked `TOKEN_COLORS` check (`NaN` corruption); `RESERVE_DECK` lacked tier check; `BUY_CARD` lacked source check. | **HIGH** | Enforced `1..3` base gem colors only in `TAKE_GEMS`, `TOKEN_COLORS` in `DISCARD_GEMS`, tier `1|2|3` in `RESERVE_DECK`, source `"market"|"reserved"` in `BUY_CARD` + regression test. |
| 4 | `hearthvale` | Clean (hands & deck hidden; only counts exposed) | `CLAIM_FEATURE` did not validate `folkKind ∈ {"VILLAGER", "MAYOR"}` (bypassing supply checks for infinite Folk tokens); `PLACE_TILE` did not validate integer `x, y` or `rotation ∈ {0, 90, 180, 270}` (`rotation: 45` turned any tile into all-`FIELD` edges). | **HIGH** | Enforced `folkKind ∈ {"VILLAGER", "MAYOR"}`, integer `x, y`, and quarter-turn `rotation` + regression test. |
| 5 | `crowd-hunt` | **Fixed leak:** `sprintTrails` ID embedded `p.seatIndex`; free Hiders otherwise properly masked as opaque `guest` actors | `TICK` lacked `playerId === "system"` & finite positive `dtMs` check; `MOVE_INPUT` lacked finite checks for `dx`/`dy`/`x`/`y`/`seq`; `BLEND_ACTION` lacked phase check (`HEAD_START`/`HUNTING`) and snapped to spots within 1.25 tiles without checking wall traversal (wall-clip exploit). | **MEDIUM** | Enforced system-only finite `TICK`, finite `MOVE_INPUT` validation & sanitization, `canSnapToSpot()` via `sweepMoveValidated` to block wall-clipping, phase/activity checks on `BLEND_ACTION`, and removed `p.seatIndex` from `sprintTrails` IDs + regression test. |
| 6 | `skillet-rush` | Clean (`rngState` & `orderDeck` stripped) | `INPUT` lacked finite validation on `moveX`/`moveY`/`x`/`y`/`seq` (`NaN` corrupted chef vectors); `TICK` lacked finite positive `dtMs`; `SHOUT`, `PING_TILE`, `SET_ROLE` lacked key/integer/role validation. | **MEDIUM** | Added finite/integer/allowlist validation across `TICK`, `INPUT`, `SHOUT` (own-property check), `PING_TILE`, and `SET_ROLE` + regression test. |
| 7 | `bistro-pass` | Clean (cooperative open-info game) | `TICK` did not verify `playerId === "system"`; `SHOUT` lacked `BISTRO_SHOUT_KEYS` and `INGREDIENT_IDS` checks (crash on bad key); `PASS_INGREDIENT` lacked `"left"|"right"` check. | **MEDIUM** | Enforced `playerId === "system"` on `TICK`, allowlist checks on `SHOUT` and `PASS_INGREDIENT` + regression test. |
| 8 | `velvet-masque` | Clean (masks, peeks & swaps properly isolated) | `isValidSlot` lacked `Number.isInteger(slot.stageIndex)` (float crashed `getMaskAtSlot`); `validateAction` switch lacked a `default:` return (`undefined` on unknown action type). | **LOW-MED** | Enforced `Number.isInteger(slot.stageIndex)` and `kind === "STAGE"` in `isValidSlot`, added `default:` rejection in `validateAction` + regression test. |
| 9 | `treasure-trails` | Clean (unrevealed vaults & hidden roles stripped) | `ADVANCE_ROUND` did not verify `playerId` is seated; `PLACE_PATH` / `PLAY_SPYGLASS` / `PLAY_BOULDER_CLEAR` lacked integer coordinate & `0|180` rotation checks in `validateAction`. | **LOW-MED** | Enforced seated-player check on `ADVANCE_ROUND`, integer coords, and `0|180` rotation on `PLACE_PATH` + regression test. |
| 10 | `sketch-relay` | Clean (`books: []` and `pendingSubmissions` hidden during `ROUND`) | `SHOWCASE_SELECT_BOOK` lacked `Number.isInteger(action.bookIndex)`; `TOGGLE_REACTION` lacked `SKETCH_REACTION_EMOJIS.includes(action.emoji)` check (prototype-key injection risk). | **LOW-MED** | Added integer `bookIndex` check and `SKETCH_REACTION_EMOJIS` allowlist validation + regression test. |
| 11 | `lantern-watch` | Clean (spyglass reports private, mission ballots anonymous, roles hidden until `FINISHED`) | Audited — no vulnerabilities found (Loyal cannot sabotage, Nightblade must target Loyal). | None | Verified clean |
| 12 | `chroma-flip` | Clean (hands & `wild4Context.wasGuilty` stripped) | Audited — no vulnerabilities found (strict turn, phase, card ownership & playability checks). | None | Verified clean |
| 13 | `gilded-deeds` | Clean (hands hidden) | Audited — no vulnerabilities found (payment sufficiency, duplicate guards, Round 1 Deal Breaker & complete-set protections intact). | None | Verified clean |
| 14 | `dawnspire` | Clean (hands, `caravanHand`, and `pendingAction` payloads hidden) | Audited — no vulnerabilities found (`DawnspireActionSchema.safeParse` enforced directly in `validateAction`). | None | Verified clean |

---

## 7. Verification

- **Typechecking:** `pnpm --filter @tablefolk/game-server typecheck` and `pnpm --filter @tablefolk/web typecheck`
- **Unit & Anti-Cheat Regression Tests:** `pnpm -r test` (all 14 game engines + shared package tests including 10 newly added anti-cheat regression test suites)
