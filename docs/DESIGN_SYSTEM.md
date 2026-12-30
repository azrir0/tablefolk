# TableFolk design system

## Sunlit Oak

TableFolk is a board game café. The cup and die identify the venue. The painted boxes invite players to pick up a game. Once a box is open, players need to recognise the pieces, see whose turn it is and know what they can do.

![The café, shared palette, eight expressions, artwork and game covers](TableFolk-design.webp)

Keep the orange cat, the timber counter, the shelf and the window plants as details a visitor can recognise on a second visit. Use the game stamps in tight spaces. Reserve large illustrations for the welcome page, the shelf and the rulebook. Keep decorative gradients, highlights and shadows off the type.

## Interface foundations

The canonical CSS values live in [system.css](../apps/web/app/system.css). Use the existing variable for each job. Game inks and player colours are independent of interface state.

| Role | Token and reference | Application |
| --- | --- | --- |
| Base | `--canvas` #FAF4EA, `--paper` #FFFAF0, `--porcelain` #FDFBF7 | Page, panel, card face |
| Copy | `--ink` #3B2B26, `--ink-soft` #665047, `--ink-muted` #755E51 | Headings and copy, secondary information, captions |
| Identity | `--pine` #215440, `--brass` #EBB354 | Brand, small highlights or scores with dark lettering |
| Action | `--action` #245F46, `--danger` #9B392D | Primary and destructive actions with white labels |
| Edges | `--rule` #E4D1B5, `--focus` #1965AD | Grouping line, keyboard outline with light separation |
| Type | `--book` Fraunces, `--body` Nunito | Page and panel titles, then instructions, actions and numeric information. Georgia and system sans cover slow or missing font delivery. |
| Scale | `--type-caption`, `--type-control`, `--type-text`, `--type-heading` | 13, 15, 16 and 20–24 px at the default root size. Use tabular digits for running scores and timers. |
| Spacing | `--gap-xs` through `--gap-xl` | 4, 8, 12, 16 and 24 px. Keep related label and control pairs closer together than neighbouring actions. |
| Corners | `--radius-control`, `--radius-panel`, `--radius-dialog` | 10, 16 and 22 px. Use a fully round shape for counters, chips and circular pieces. |
| Elevation | `--shadow-rest`, `--shadow-raised`, `--shadow-dialog` | A card on paper, a floating surface, a modal above the game |

## Interaction patterns

- **Navigation and forms** — Use the compact menu at small widths. Keep the main entry action and sign-in visible. Name icon buttons, show busy and error states in text, and preserve entered values during validation.
- **Buttons** — Aim for 44 px targets. Use the 36 px compact control for dense toolbars. Very short screens have smaller exceptions. Preserve separation between voice settings, mute and leave. Show hover feedback only for pointing devices that can hover. Keep the focus ring visible and pair selected states with a label, checkmark or pressed state.
- **Dialogs** — Use the shared dialog pattern. Keep the heading and escape action reachable, scroll the body and return focus when closed. Allow safe areas and the on-screen keyboard. A quick tour owns interaction until dismissed. Keep its text and highlighted action in view.
- **Game tables** — Preserve the turn prompt and primary move before adding decoration. Allow tools to wrap. Scroll hands and oversized boards within their own region. Keep decorative SVG paths out of hit testing. Make team, suit, urgency and ownership identifiable with a symbol or text as well as colour.
- **Voice and co-op** — The dock shows channel and mic state. Use a visible participant indicator while someone speaks. Keep push-to-talk and shout shortcuts out of text entry. Retain touch actions for pinging, claiming and selecting a role. Keep channel labels explicit when a team splits or rejoins.
- **Results and interruptions** — Use the game's stamp and ink on the results heading. Leave, reconnect and replay should have separate labels and actions. Keep private player choices off the shared TV display.

See [interface.css](../apps/web/app/interface.css), [site.css](../apps/web/app/site.css), [matches.css](../apps/web/app/matches.css), [voice.css](../apps/web/app/voice.css) and [tv.css](../apps/web/app/tv.css) for the surface-specific rules.

## Characters, light and motion

- [avatarArt.ts](../packages/shared/src/avatarArt.ts) supplies the editor and the café. Preserve the same feet anchor, face orientation and outfit layers in front, side and back views. Check the silhouette with a box in hand. Never draw eyes on a back view.
- [avatarRenderer.ts](../packages/cafe-engine/src/avatarRenderer.ts) handles walking, posture, blinking and gestures. Reactions last 2.6 seconds. Wave, Laugh, Dance, Celebrate, Cry, Love, Surprise and High-Five use the IDs from the shared event list. Check the face, the gesture and the symbol together. Show a steady expression and symbol when reduced motion is preferred.
- [interiorArt.ts](../packages/cafe-engine/src/interiorArt.ts) supplies cached decorations. Window light crosses the floor with gaps at the panes. Keep the darkest contact shadow under the feet or furniture. Keep nameplates, seat indicators and speech above the floor lighting.
- Use short, 140 ms transitions for ordinary controls. Avoid repeated bounce on idle controls. Keep urgent information visible with motion disabled. Canvas and Phaser animations need their own motion checks alongside CSS.

## Artwork at each scale

Store cover paintings in `apps/web/public/games/<slug>.webp`. Keep the main silhouette near the centre so it survives a tight shelf crop. Put the title in live text. Use [gameMarks.ts](../packages/shared/src/gameMarks.ts) for the matching 24-unit stamp on the café box, toolbar and result. Use [GameIcons.tsx](../apps/web/components/GameIcons.tsx) for pieces and actions, [KitchenArt.tsx](../apps/web/components/KitchenArt.tsx) for shared kitchen symbols, and [CardArt.tsx](../apps/web/components/CardArt.tsx) for printed motifs. Keep the protocol key separate from how the symbol is drawn.

| Game | Visual cue | Check when editing |
| --- | --- | --- |
| Chef Pass | Counter ingredients, ticket icons and neighbour requests | Fill all six positions and check the timer, both handoff lanes, Prep and Compost. Keep a tap alternative for gestures. |
| Cook Rush | Pine enamel, brass ticket clips, oak counters and copper cookware | Check the station art at 24 and 64 px. Test the shout picker and adjustable thumb controls in landscape. Keep the enlarged station outside the play area. |
| Crowd Hunt | Venue landmarks, guest silhouettes and activity badges | Use identical activity marks for guests and hiders. Keep the player's role outside the map and show the full roster at reveal. |
| Draw Chain | Ruled sketchbook and binding | Leave the drawing surface and prompt readable. |
| One Card | Suit shapes under numbers | The suit and number remain distinct when the hand overlaps. |
| Deal Steal | Deeds, keys and coins | The illustration leaves the name, price and property set visible. |
| Rent King | Boulevard, trees and centre lettering | Building and ownership markers stay above the scenery. |
| Hex Island | Compass, boat and shore | Routes, ports, junctions and resource numbers take priority. |
| Tile Town | Grass and clusters of trees | A join reads correctly at each rotation. |
| Spy Vote | Harbour lighthouse | Voting, private information and time remaining stay prominent. |
| Wonder Draft | Skylines by category | Names, resource costs and draft choices survive narrow widths. |
| Gem Craft | Facets and tier markings | Costs and points remain distinguishable from the engraving. |
| Gold Mole | Brass fittings and leaf details | Route edges, blockages and tools remain obvious. |
| Mask Swap | Filigree and uniform backs | A face-down card never reveals the mask through its decoration. |

## Cook Rush station feedback

The kitchen uses [SkilletKitchenArt.ts](../apps/web/components/SkilletKitchenArt.ts) for surfaces, equipment and effects. Draw each station inside a 64-unit tile. Cache the floor and counters, then paint the moving parts from the current match state. A change in the sliding counters, view, board or screen size must invalidate the backdrop.

- Show a single stroke for a tap and repeated strokes for held work. Stop movement when work ends. Leave progress, readiness and warnings visible with reduced motion.
- Keep the pot, pan and oven distinct at small sizes. Cooking fills the green gauge. A check marks ready food and the amber gauge counts down to burning. A red exclamation mark warns the chef to act.
- Use spare space for a close-up of the active station. Fire and imminent burning take priority. Never display the opposing team's close-up. Keep the drawing and tile hit tests on the same coordinate system.
- Check a 320 px preview with two adjacent stations, a four-ingredient ticket, a claimed order, an active sink and both single and split kitchen views in landscape.

## Review before release

Run `pnpm typecheck`, `pnpm test` and `pnpm --filter @tablefolk/web build` from the repository root. For interactive checks run `pnpm dev`, then open [the local café](http://localhost:3000). Compare [desktop](TableFolk-desktop.webp) and [mobile](TableFolk-games.webp) with the [audit](../UI_AUDIT.md).

1. Test 320 px portrait and a short landscape viewport first. Use a long player name, a full hand and an active voice dock. Check desktop at 1280 px or wider.
2. Try the menu, wardrobe, shelf and instructions with a keyboard and a touch screen. Check zoom, focus return and reduced motion.
3. Enter a practice match. Dismiss the first-run tour, make a move and check the next prompt, results, rematch and exit.
4. Use separate devices for microphone permissions, proximity, team separation, reconnects and TV pairing. Record the screen size, game phase and device for any failure.
