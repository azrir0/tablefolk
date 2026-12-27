# TableFolk UI audit

27 December 2026 · Web, desktop and mobile

## Initial café and platform audit

| Priority | Area | Finding | Change |
| --- | --- | --- | --- |
| High | Welcome and invitations | The phone layout put a long introduction ahead of the guest form. Direct café links opened a separate, guest-only gate. | The same entry panel now handles guests, accounts, private invitations and guided practice. The optional code expands on demand. Players can edit their character before entering. |
| High | Rules and practice | At 390 px, the practice button covered the selected title. The game and section choices took up most of the first screen. | A game selector and five section buttons stay above the scrolling content. Practice has one launch action. The header, clips and controls fit narrow screens. |
| High | Café controls | Mobile players lost the tour, rules and account actions. The movement control and door prompt overlapped. | A compact toolbar keeps the café, sharing, profile and menu available. The menu includes games, tables, help, account saving, sound and joystick settings. The nearby prompt moves away from the joystick. |
| High | Seating and match setup | The main action wrapped into a narrow column. Small game abbreviations made switching hard to read. | Each table shows the current cover, game name and supported group size. Hosts get a full-name game selector. Start and ready actions stay visible while players scroll the settings on short screens. |
| High | Match play | Some turn indicators ran off narrow screens. Coach panels covered controls and the highlighted step could be below the fold. | Match tools wrap, compact guidance expands on request, the coach follows the toolbar height, and new targets scroll into view. Players can reposition or minimize the coach. |
| Medium | Discovery | Seven long rule summaries made it difficult to find a game for a particular group. | A cover shelf leads to a filterable library. Each game retains highlights, a quick tour, rules, video clips and guided practice. |
| Medium | Dialogs and input | Small swatches, hidden report buttons, weak keyboard focus and fixed heights made touch and keyboard navigation difficult. | Shared café dialogs use native modal focus handling and Escape. Form labels, visible focus, larger controls, scrolling panels and reduced motion styles improve access. Browser zoom is enabled. |
| Medium | Feedback | Errors could leave a player repeatedly retrying an invalid invitation or looking at an empty shelf. | Connection errors offer a café switch. The wardrobe offers a retry. Avatar errors stay in the editor. |
| Medium | Visual consistency | The landing page, library and privacy page used separate navigation and repeated labels. | Shared navigation, warm paper surfaces, deeper greens, original café art and seven illustrated covers connect the public pages and in-café game selection. |

## Initial browser checks

Chrome rendered the production web build at desktop, tablet and touch-emulated phone sizes. The test harness served compiled files locally and passed API and room messages to the project's server code with isolated PGlite databases. The checks used the installed fallback fonts with external font requests unavailable.

| Surface | Coverage |
| --- | --- |
| Home, library and privacy | Guest, register, sign in, avatar editing, optional invitation, help, player-count filtering and navigation. Checked narrow layouts from 320 px, landscape at 740 × 360, tablets, laptops and desktop up to 1920 × 1080. |
| Café | Entered the walkable room, opened the café switcher, account form, game wardrobe, table board and rulebook, sent café chat, took a seat, added a bot and switched the table game. Recovered from an invalid invitation by creating a private café. |
| Guides | Opened the Tour, Rules, Clips, Guide and FAQ sections for the seven titles available at the time. Checked keyboard dismissal. |
| Game overlays | Launched guided bot sessions for Lantern Watch, Dawnspire, Harborreach, Sunstone Guild, Velvet Masque, Hearthvale and Treasure Trails. Inspected initial play states at 320 × 640, 390 × 844, 740 × 360 and 1280 × 720. |

## In-game audit of all 13 titles

This pass covered the game screens after joining a table. I used the existing rules, scoring and room messages. The changes affect what players see, how they choose an action, and how they recover from a mistake or a dropped connection.

### Findings by game

| Game | What got in the way | Change and browser check |
| --- | --- | --- |
| Bistro Pass | The chef list pushed the active dish and counter down the phone screen. Small arrows made it easy to pass the wrong way. | The dish, neighbours and counter come first on phones. Enlarged the pass controls, made ingredient selection keyboard accessible and checked a pass to the right. |
| Chroma Flip | The only playable card could sit outside the visible hand. In landscape the pile covered other players and actions. | The hand reveals a playable option when a decision begins. The pile and hand sit side by side in landscape. Played a Wild +4 and chose a colour. |
| Dawnspire | A growing kingdom pushed the hand and build choices down the page. Totals were at the far end of a wide score table. | Moved the hand and costs forward, surfaced pending choices and put a seven-category breakdown under each total. Checked a paid build. |
| Gilded Deeds | The action dock overlapped the bank and ledger in portrait. The hand could be several scrolls away in landscape. | Grouped decisions and the hand at the top on small screens and gave the estate room to grow. Checked the reaction window and paid rent using the minimum-payment shortcut. |
| Grand Promenade | A timed offer was below the board, standings and deeds. Selecting a tile could open details out of view. | An active offer comes first in the command column. The recipient sees the trade and selected tiles reveal their details. Checked a trade decline, a purchase decision and a town event. |
| Harborreach | Roads and corners were difficult to target on a phone. Dense resource decisions needed more space. | Added zoom, larger map targets, keyboard actions and scrolling choice panels. Placed a road with Enter and checked the discard and bandit screens. |
| Hearthvale | Long maps exceeded the frame. Similar claim targets on one tile were hard to distinguish. | The board fits the available space with optional zoom. Numbered pins correspond to separate claim buttons. Claimed the first town using its numbered control. |
| Lantern Watch | An extra pick could replace a drafted courier without warning. Private decisions could remain visible when hiding a role. | Kept the original crew when full, showed the selected names and hid private feedback with the role. Checked that a third pick kept the first two, then proposed the team. |
| Sketch Relay | The tools sat far from the canvas on phones. Global shortcuts could change the drawing behind a dialog. | Kept the tool drawer beside or below the sheet, increased tap sizes and guarded shortcuts. Drew a stroke, undid it, restored it and submitted the drawing. Inspected the gallery. |
| Skillet Rush | The briefing covered kitchen stations. Held actions, chat and the result buttons were difficult to manage on short screens. | Moved the briefing into the control area, tightened the landscape controls and handled interrupted touches. Checked cooking keys, dialog isolation, grab and replay. Both kitchen choices remain available after a shift. |
| Sunstone Guild | The gem tray covered the market in landscape. It was hard to tell which gems were staged. | Showed selected gem names and valid choices, protected staged picks and made room for the market. Took two matching gems and inspected the patron screen. |
| Treasure Trails | One tap discarded a card and ended the turn. A new card could inherit the old rotation. | Added a confirmation step, reset rotation on card changes and clarified valid map actions. Checked that the first discard tap sent no action and the second sent one. |
| Velvet Masque | A claim could be made before reading its power. The final screen could omit the winner’s name. | Added a power preview, explicit claim action and keyboard seat controls. Previewed and claimed the Monarch, then checked the winner and gold totals. Moved the standings control clear of the revealed masks. |

### Shared checks

- Generated four-player matches through completion with the project engines, bots and timeout handlers. Chrome rendered the actual React overlays using those states and a simulated room connection. The harness recorded outgoing actions locally.
- Checked opening, middle, late and finished states at 320 × 640, 390 × 844, 740 × 360 and 1280 × 720. This produced 208 layout checks. The scan checked for controls outside the viewport without a scroll path, overflowing buttons and inaccessible score footers. The final scan flagged no remaining overflow in those checks. Selected screenshots were also inspected for overlaps and readability.
- In every game, sent a chat message through the simulated connection, cancelled a leave request, triggered reconnection, clicked replay and checked that spectator results omitted replay controls. The results list scrolls separately from the review and exit controls. Also opened the table, ledger or gallery from results and returned to the standings at 320 × 640 for all 13 games using larger rosters where supported.
- Tested representative phases and actions. The pass did not exhaust every preset, player count, unusual rules combination or sequence of simultaneous actions. Browser emulation used fallback fonts.

### Recheck locally

Run `pnpm dev` from the repository root after installing dependencies with `pnpm install` if needed. Open [TableFolk](http://localhost:3000), enter as a guest, open the rulebook and start a practice match from a game’s guide. For a live-room check, use separate browser profiles at the same table.

1. Start at 390 × 844 and rotate to 740 × 360 during play. Check the timer, selected item, legal actions and chat input.
2. At 320 × 640, use long player names and play through a decision from the table above. Confirm the active control is reachable by touch or keyboard.
3. At 1280 × 720, check later turns with a large board or hand. Review the final scores, return to the board, reopen results and vote for another game.
4. Repeat the project checks with `pnpm typecheck`, `pnpm exec turbo run test --force --concurrency=2` and `pnpm --filter @tablefolk/web build`.

## Co-op communication and voice follow-up

| Area | Issue found | Change |
| --- | --- | --- |
| Skillet Rush | The canvas stopped drawing in narrow Mirrored Versus games when a station’s corner radius went negative. Small tiles made pings hard to aim. | Station details scale together. At 540 px or narrower, players start on their own half and can choose **Both sides**. Touch coordinates follow the selected view. Spectators see the whole board. |
| Kitchen teamwork | A chef could lose access to roles on mobile after preview. Team messages could reach opponents even when the canvas hid the pins. | The live role picker shows teammates’ current assignments. Claims and roles expose their selected state. The server filters live and reconnect payloads for pings, claims, role tags and shouts, including recent events. |
| Bistro Pass | Number-key shouts sent the wrong action format. Request highlights could point to a lane that needed something else. | Keys 1–5 and buttons use the same action. Pass lanes label the exact ingredient and highlight a request when the player has it and the receiver has space. |
| Voice dock | The floating control competed with game actions. At 320 px the extra controls also pushed Leave off the Treasure Trails toolbar. | The dock sits in each game toolbar and the results header. Voice settings keep Join or Leave available while the member list scrolls. Mic status follows the local player. |
| Microphone and channels | Modified shortcuts, canceled holds, slow permissions, device removal and broken peer connections could give a misleading mic state. | Choose a mic mode before joining. Canceled holds release the mic and abandoned prompts stop late streams. The panel shows paused, connecting and failed audio states with a retry action. The server checks the chef assignment for team voice. |

### Follow-up checks

- Ran 112 Chrome layout checks across the café action bar and 13 game toolbars at 320 × 640, 390 × 844, 740 × 360 and 1280 × 720, both joined and outside voice. The test used the actual overlays, simulated room data and a café control fixture. It checked visible controls for viewport bounds and whether the button center could receive input. Also inspected the eight-person panel, results, short landscape screens and long names.
- Used engine-generated states and touch events for both kitchen sides, preview and live roles, claiming and releasing an order, a crate ping and an urgent fire ping. Checked spectator controls, 11 keyboard shouts, shortcut suppression in text fields and dialogs, ingredient requests, team labels and the return to table voice at results. Checked sound triggers for pings, claims, shouts and voice entry and exit.
- Used two local Chrome clients with fake microphone inputs, browser WebRTC and the café server handlers called in process. Verified offer and answer exchange, peer rosters, channel switching, team rejection, gain and pan settings, local mute, deafen, mic track state, push-to-talk cancellation and cleanup. Simulated denial, late permissions, device removal and peer failure.
- **Media delivery remains unverified.** The browsers exchanged signaling data but local ICE connectivity checks received no responses. Audio settings and cue triggers were inspected without listening to real streams. This pass did not use external STUN or TURN, physical phones or a deployed signaling service.

### Voice release check

Use two devices on different networks and a secure test origin with microphone access. Confirm both directions of speech, café distance and stereo balance, and full volume when seated. In a four-player Versus shift, verify only teammates can hear each other and everyone can hear each other at results. Try a rematch, background and restore a phone, then leave and confirm the system microphone indicator clears. Repeat on a network that needs TURN if relay service is configured.

## Project checks

The production web build, 20 type-check tasks and 121 automated tests passed, including a new test for team visibility in Skillet Rush. A Skillet Rush bot simulation exceeded its five-second timeout during a heavily parallel run. All tests passed when rerun with two concurrent tasks and the same timeout. The browser checks were a separate local audit.

## Release checks still needed

- Use a physical Android phone and iPhone to check the software keyboard, browser bars, system font scaling and touch gestures during play.
- Play through a full match with multiple human clients. Check late joins, spectator and moderation flows, room recovery after backgrounding, and end-of-game results.
- Repeat with production fonts, slow connections, screen readers and high zoom.
