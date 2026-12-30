# TableFolk Shared TV Cast & Phone Controller Architecture

TableFolk supports Jackbox Party / AirConsole-style Living Room casting: a TV browser at `/tv` displays the shared 10-foot board/arena (zero private leaks), while players scan the QR code on their phones to act as controllers.

## Permanent Rule for All Current & Future Games

Every game in TableFolk **MUST** have an entry in `TV_CAST_GAME_POLICIES` in `packages/shared/src/tvCastPolicy.ts` declaring one of **4 TV Cast categories**:

| Category | `hideBoardOnPhoneController` | When to Choose This Category | Current Games |
|---|---:|---|---|
| **`airconsole-gamepad`** | **`true`** | Real-time movement/action games where players watch the TV arena and hold a tactile thumbstick + action buttons (+ secret identity/compass if asymmetric). | **Cook Rush** (`skillet-rush`), **Crowd Hunt** (`crowd-hunt`) |
| **`jackbox-hand`** | **`true`** | Card, party, drawing, drafting, or social-deduction games where players act from private cards, hold-to-peek secret roles, full-screen drawing/text pads, or giant vote/claim buttons while watching reveals on TV. | **Draw Chain** (`sketch-relay`), **One Card** (`chroma-flip`), **Deal Steal** (`gilded-deeds`), **Spy Vote** (`lantern-watch`), **Mask Swap** (`velvet-masque`), **Wonder Draft** (`dawnspire`) |
| **`personal-station`** | **`true`** | Games with a shared public board/order rail on TV where each player manages a personal station, cutting board, wallet, owned deeds, dice roll, or live auction paddle on their phone. | **Chef Pass** (`bistro-pass`), **Rent King** (`grand-promenade`) |
| **`shared-board`** | **`false`** | Dense spatial-placement or multi-card cost-comparison strategy games where zooming/inspecting hexes, grid intersections, or exact card costs directly on phone is strictly better than blind TV selection. TV still casts the live shared spectator board. | **Tile Town** (`hearthvale`), **Hex Island** (`harborreach`), **Gold Mole** (`treasure-trails`), **Gem Craft** (`sunstone-guild`) |

## Decision Checklist When Adding Any New Game

Ask these 3 questions when registering a new game slug:
1. **Can a player take every turn cleanly by looking UP at the TV and tapping buttons/cards/joystick on their phone?**
   - If **Yes** → pick `airconsole-gamepad`, `jackbox-hand`, or `personal-station` (`hideBoardOnPhoneController: true`) and implement `controllerMode` inside `<NewGameOverlay />` wrapped in `<TvControllerShell />`.
2. **Does the player need to inspect tiny grid/hex topology or compare 10+ multi-resource card costs closely to tap an exact coordinate?**
   - If **Yes** → pick `shared-board` (`hideBoardOnPhoneController: false`). The TV still casts cleanly with `tvMode={true}` while phones keep the interactive board.
3. **Never leak secrets on TV:**
   - Ensure `GameModule.getPublicState()` hides all private hands, hidden roles, spyglass visions, and unjailed Hider identities. TV always joins as an isolated spectator (`tv_*` token stored in `sessionStorage` only).

## Runtime Contract
- **Server (`CafeState.ts` / `CafeRoom.ts`):** `TableSchema.hasTvDisplay` tracks live attached TV screens per table.
- **Phone (`CafeExperience.tsx`):** Automatically enters controller mode when joined via QR (`?controller=1`) OR when `mySeatedTable.hasTvDisplay` is `true` (unless user clicks the 1-tap `Full View` override). Skips booting the Phaser café canvas in QR lobby mode and renders `<TvPhoneLobby />`.
- **Overlays (`*Overlay.tsx`):** Accept optional `controllerMode?: boolean`, `tvMode?: boolean`, and `onToggleControllerMode?: () => void`. Solo and online non-TV gameplay (`controllerMode = false`, `tvMode = false`) remains 100% unchanged.
