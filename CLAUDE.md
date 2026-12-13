# Rivals of Iron

A desktop tactics card duel, a spiritual successor to *Yu-Gi-Oh! The Duelists of the Roses*. 1v1 on a 7×7 grid with terrain: your Leader walks the board and musters knights around itself, and you win by breaking the enemy Leader's Resolve (or boxing it in). **`PLAN.md` is the source of truth** for rules, numbers, rulings, maps and the work packages; this file says how the code works and where the build is up to. Refer to plan sections by name, not number.

Reference project (read-only): `C:\Users\dsere\Documents\GitProjects\Splatter` (Spillover). Copy files out of it and adapt them here; **never write, build or run git in that folder.**

## Progress tracker

Work packages are from PLAN "Build plan with Claude Opus 5.5". They're a guide to order, not a contract: deviations are logged here.

| WP | Package | Status | Branch | Notes |
|---|---|---|---|---|
| 0 | Scaffold | done | `wp0-scaffold` | Manuscript title screen; web, single file, dev file and `RivalsOfIron.exe` build. |
| 1 | Rules core | done, reviewed | `wp1-rules` | R1–R22, R31–R36 pass; 8 maps pass; 10,000 checked random games end cleanly; bench far inside budget (see Performance). |
| 2 | Effects | done | `main` (commit "w2") | R1–R36 all pass; every verb, trigger, `on` and Oath has a test (`tools/tests/effects.test.mjs`). Its readings (16–30) are confirmed. |
| 3 | Sim + baseline AI | done | `main` (commit "wp3") | `js/ai.js` (random + greedy), `tools/duel-sim.js` (workers, every report), AI in the bench. Greedy beats random 99.8% (2,000 games, both seats, CHECK on); greedy vs greedy first player 50.6% ±2.2; `SCALE=10` plays 2,000/2,000 greedy games action for action like ×1; 87 tests, 8 maps, 10,000 checked random games clean; bench within baseline. **Engine API now frozen** (see "Engine API changes in WP3"). |
| 4 | Board + HUD | done; R5/R6 change uncommitted | | Playable in the browser: setup (map picker, random test decks, Squire/Knight) → match (layered canvas board, HUD, hand, clash preview and close-up, event queue) → result, Hotseat and vs AI. Mouse, keyboard and pad. 93 tests (5 new in `look.test.mjs`, incl. the hidden-info leak test; 1 for `fizzle`), 8 maps, bench within baseline, `build --web` passes. |
| 5–17 | | not started | | WP5/6/7 can start in parallel (PLAN "Running sessions side by side"). |

### Deviations from the plan
- **WP0 pulled in from WP1:** `MAPS` and `RULINGS` text went into `data.js` during the scaffold so the title could count them.
- **Key art (temporary):** `art/store/key-art.jpg` (the user's working key art, AI-generated: declare on Steam). For store art only (WP16): **don't use it as an in-game background**, the user disliked it behind the title. The title is the manuscript page. App icons are placeholder shields from `tools/make-icons.mjs` until `tools/store-art.mjs` exists.
- **Pulled forward from WP2 into WP1** (needed by rulings in R1–R22): setting veiled Snares/Edicts (as the turn's muster) so R10 can erase or spring them; `on: 'unveil'` effects `shackle` / `push` / `destroy` on the attacker so R15 is real; Shackle state (`sh`) so R1/R27 timing works. Snare/Edict effects, Arms, Oath effects and set cards acting are still WP2.
- **Pulled forward from WP5:** the 8 maps and `tools/maps-check.mjs` (the start brief asked for them in WP1). `genMap` and the editor stay in WP5.
- **Art direction changed before WP5:** medieval tapestry, with card art sliced from the Gemini sheets in `CharacterSheets/` instead of procedural SVG portraits (PLAN "From sheets to cards", WP7; prompt in `tools/art-prompt.md`). The board repaint is WP11; nothing drawn so far has changed. WP7's slicer and catalogue come before WP6.
- **No PWA:** the web build is for desktop browsers and itch.io, so there's no service worker or manifest (Spillover had both for phones).
- **WP2 additions to the plan's vocabulary:** `grant` (Arms only: give a trait), a `winged` trait (flies like the Wing class; the Griffin Saddle grants it), `buff` options `stat` / `perm` / `set` (R13's "set to N"), `destroy`'s `max`, `terrain`'s `to: 'home'`, and five Snare triggers (`step engage muster near turn`) plus `lasting` / `any`. Arms are a fourth card kind (`A(...)` rows). All are documented at the top of `js/cards.js`.
- **No branch or commit for WP2:** the start brief asked for a `wp2-effects` branch and a commit, but the "No git writes" rule (Repo notes, memory) wins. The user committed it by hand on `main` ("w2").
- **WP3 extras:** `AI.explain(view)` (every candidate's score, for the dev panel and tuning), `tools/tests/ai.test.mjs`, `tools/serve.mjs` (the preview server now takes the port the preview assigns, so a second session on 8780 no longer breaks it), a `--save-new` bench flag. Squire/Knight exist only as time-limit presets of greedy (50 / 250 ms); their mistakes, replies and bluffing are WP9.
- **SCALE found two roundings** (`ceil(A / ironWill)` and the Leader Cost's `ceil`) that played differently at ×10. Both now round up to a multiple of a new knob `BAL.statStep` (1; SCALE sets it to k). At scale 1 nothing changes. See reading 31.

- **WP4 extras:** a pure `js/look.js` layer between the view and the screen (so the leak test runs in Node), gamepad (`js/pad.js`: cheap, so it came now), dev panel "AI plays me", "slow", "copy replay" and "enemy Resolve 1". House colours (`HOUSES`) and UI timings (`UI_T`) in `data.js`.
- **WP4 left out (for later WPs):** undo, the threat overlay (squares the enemy can reach), card art (glyphs and house colours stand in), sound, settings screen (the in-match menu has speed, close-ups, shake and "confirm end turn"). The AI thinks on the main thread: Knight's 250 ms limit is a per-turn budget, so a turn can hold one frame for up to that long; a worker comes with WP9/WP10.
- **WP4: one engine API change** (the `fizzle` event, see "Engine API changes in WP4"). The clash preview steps a copy of `AI.determinize(view)` with the real `Rules.step` (`Look.preview`), so it's exact without a new export. `tools/load.mjs` also loads `look.js` (exports `Look`, `UI_T`, `HOUSES`).

### Engine API changes in WP4
- **R5 and R6 changed by the user after the first play.** A card acts the turn it's played (no muster weariness; `BAL.musterWeary: true` brings the old rule back for sim comparisons). A veiled knight may **move and unveil** as one action: new action field `move { u, to, up: 1 }` (only for plain moves; an engage unveils anyway). Its events are `move` then `unveil` (not free). **Charge** is now +`BAL.chargeMove` (1) move on the turn it's mustered, revealed or unveiling as it moves (reading 33); a move-and-unveil gets a revealed knight's range (reading 32: `SHOWN` in `moveRange`). A raised knight (reading 28) is still wearied: it gets `a = 1` when it rises on its owner's turn. In the UI: V (or the "Move and unveil" button) switches a veiled knight's move targets to the move-and-unveil ones.
- New event **`fizzle { u?, do, why }`**: an effect that does nothing says so, after its `effect` / `cast` event. `why`: `heavy` (a push on a Heavy knight), `blocked` (nowhere to push), `bulwark` (Bulwark stops an enemy Snare or Edict, reading 20), `wraith` (a Wraith can't be Shackled), `strong` (over a `destroy`'s `max`), `full` (`draw` with a full hand), `none` (no card in reach; `raise` with no knight to raise), `gone` (the target left before it resolved). Only pushed when events are collected, so the sim and AI are unchanged (a test checks the state hash). `viewEvents` drops `why` when the unit is the viewer's opponent's veiled card (it would tell a trait or domain). The log shows "Nothing happens. Ochre Bruiser is Heavy and can't be pushed" and the card shakes with "No effect". `raise()` inside rules.js now returns whether a knight came back.

### Engine API changes in WP3 (the API is frozen from here; later changes get a note here)
- `Rules.view(s, p)`: each player's `p[q].rmax` (starting Resolve, public), and **every** unit with Arms carries `arc` (its Arms card index; before, only veiled enemy units did). Both are public information the AI and the HUD need.
- New knob `BAL.statStep` and list `STAT_KNOBS` in `data.js` (which BAL knobs SCALE multiplies). No change to `newMatch`, `legal`, `apply`, `step` or the events.

### Readings (confirmed)
Readings picked where the plan was unclear. **All of 1–34 are confirmed by the user** (1–15 after WP1, 16–30 after WP2, 31 after WP3, 32–34 after WP4's R5/R6 change): treat them as rules, like PLAN's rulings. New readings go below as open questions until confirmed. Each is a one-line change.
1. **R2 second player's Command:** starts on 5 with no gain that turn (not 5 + 3), then +3 a turn.
2. **R1 vs "A turn" (Shackles tick at the end):** R1 wins. Shackle is stored as "until the end of turn N" (`u.sh`), which gives R27's "until the end of its owner's next turn" exactly.
3. **"Pushed back" / "goes back to where it came from" (R15, R18):** the attacker stays on the square it engaged from. For a 1-step engage that's its start square; a Mounted knight that moved 1 then engaged stays on the middle square.
4. **Mounted** moves in a straight line for every step, including a home-terrain third step.
5. **Winged engages** are made from a square it could stand on (or its own) one step short of the target; the action's `via` says which, so the player picks the terrain (R14).
6. **Direct hits on a Leader:** no weapon triangle (Leaders don't fight); terrain of the square engaged from and Siege +5 apply.
7. **Heavy:** +3 Counter always (`BAL.heavyCounter`; the plan gave no number), and always sinks in the Mire whatever its Might.
8. **Wraith on the Mire:** +5 (`BAL.wraithMire`), no extra move.
9. **Setting a Snare/Edict** uses the turn's one muster (DOTR: one summon a turn), costs 0 Command, goes into the Muster ring.
10. **Moving into any enemy veiled card is an Engage** (R20: you can't tell what it is). A Snare/Edict there is erased (or springs) and the knight moves in.
11. **Mire suicide is legal:** a knight may end on a Mire square it sinks in; paths never route *through* one.
12. **R31 "boxed"** counts squares, not resources: an empty ring square counts as musterable even with no knight or Command in hand.
13. **Plains knights are never hindered:** no terrain in the plan's table hinders Plains (`HINDERS`).
14. **Turn limit** (60) counts player-turns.
15. **Leader Cost** of an Oath with no scope is ×1. Snares/Edicts/Arms can't lead.
16. **Snare triggers** (R10, R23): `step` (an enemy moves onto it), `engage` (an enemy engages it or one of your cards in the 8 squares round it), `muster` (the opponent musters a knight in those 8), `near` (an enemy knight ends a step in those 8), `turn` (the opponent's turn starts with an enemy knight in those 8). Only knights set them off; Leaders never do.
17. **Lasting Snares** stay revealed and spring at most once a turn. A revealed Snare can't move.
18. **Set Snares and Edicts move** 1 square orthogonally onto an empty square ("A turn", R3) and never engage. *(Changed with R5 after WP4: they can act the turn they're set, so a set Edict can be cast at once.)*
19. **Edict targets:** a chosen unit can be anywhere on the board (`foe`: any enemy card but the Leader, veiled ones too; `ally`: a friendly knight). Area targets (`foes` / `allies`) and terrain squares are limited to the caster's Banner range. Edicts cost no Command, and any number can be cast in a turn.
20. **Bulwark vs a Snare:** the Snare doesn't spring (a `step` Snare is then erased, R10). **Vs an Edict:** the effect fizzles on that knight. It can still be targeted, so `legal()` doesn't give away a veiled knight's domain.
21. **Arms** cost Command, don't use the turn's muster, may go on a veiled knight, and are public (`view` gives a veiled unit's `arc`). Any number can be played per turn.
22. **Knight abilities:** `turnStart` works only while the knight is revealed. `muster` resolves with the knight still veiled (the opponent sees only that an effect happened). An `on: 'unveil'` effect aimed at the `attacker` needs one: unveiled by choice or by an effect, it fizzles.
23. **"Enters range"** (R28) is checked on each step for knights on foot and Mounted knights. A Shackle or Smite there ends the move (and any engage). Flyers count only where they land. Pushes and moving in after a clash count as steps; mustering doesn't. When one step fires both, Oaths go before Snares (same player).
24. **R30 reading order for Player 2** is a half turn of Player 1's (G7 first): left to right from its own seat.
25. **Oath scopes and numbers:** Rally, Bulwark, Forced March and Quartermaster with no scope cover the Leader's own domain; Dread, Chains and Smite cover the class the Leader's class beats. Rally +3, Dread −3, Smite at Might ≤ 12, Quartermaster down to 0, Second Wind never above the starting Resolve (all `BAL`).
26. **Rearguard's "adjacent"** means the 8 squares round the Leader: an orthogonal friend already stops the box (R9).
27. **Chains and Smite on a veiled knight** unveil it first, so the effect is visible.
28. **draw** never fills past the hand size (5). **raise** brings back the latest knight in the Barrow with Command ≤ n into the first free Muster-ring square in R30 order. It's wearied, respects the field cap, and never raises the card whose effect it is.
29. **push** goes along the longer axis away from the source (the row on a tie). An Edict pushes away from the caster's Leader.
30. **An attacker's `engage` effect that removes or moves the defender** cancels the clash, and the attacker stays put. A Snare defender that springs and goes to the Barrow lets a free attacker move in (a lasting one keeps it back).
31. **"Whole numbers, round up"** (PLAN "Number scale") rounds up to a multiple of `BAL.statStep`, the smallest stat step (1 at the normal scale, so Iron Will still gives `ceil(A/2)`). This is what makes `SCALE=10` play exactly like ×1: at ×10 a half of 150 rounds to 80, as 15 → 8.

32. **Move and unveil** moves with a revealed knight's range: a veiled knight on its home terrain moves 2 (the bonus counts from the square it starts on) and unveils where it stops (if a Shackle or Smite ends the move early, there). A plain veiled move never gets the home bonus.
33. **Charge** needs the knight revealed, or moving and unveiling: a plain veiled move never gets the extra square.
34. **A raised knight** still can't act the turn it rises (reading 28 kept), though mustered ones now can.

## Running it

- Vanilla HTML/CSS/JS. No build step, no dependencies in the game. Node (v24) only for tools.
- Preview: the `rivals` config in `.claude/launch.json` runs `node tools/serve.mjs` (static, no-cache) on **port 8780**, or on the port the preview assigns (`PORT`) when another session holds 8780. `index.html?dev` turns on the dev panel. Hard-reload after edits.
- Fonts are bundled in `fonts/` (`node tools/fetch-fonts.mjs`, SIL OFL): **Uncial Antiqua** (display: titles, callouts) and **Alegreya** (everything else, old-style figures).

## Building for players

`build.cmd` or `node tools/build.mjs` writes to `dist/` (git-ignored):

| Output | What it is |
|---|---|
| `dist/web/` + `dist/RivalsOfIron-web.zip` | Static files for desktop browsers / itch.io. |
| `dist/RivalsOfIron.html` | The whole game in one file (fonts, CSS, images, JS inlined). |
| `dist/desktop/` | `RivalsOfIron.exe` (portable) and `RivalsOfIron.zip` (unpacked app). Windows only; Linux and Steam Deck through Proton. |
| `dist/RivalsOfIron-Dev.html` | The game in one file **plus the dev panel**. Testing only. |

- Flags: `--web` / `--no-desktop` skip Electron; `--no-dev` skips the dev file; `--no-check` skips the maps check and rules tests (which otherwise fail the build).
- **Version:** `js/version.js` (`VERSION`) is the only place it lives. Every build adds 1 to the last number and copies it into `desktop/package.json`.
- The build strips `<script src="js/dev.js"></script>` (keep that tag exactly as it is in `index.html`) and the file from every player output, and fails if the panel leaks.
- Desktop shell: `desktop/main.js` / `preload.js` (Spillover's: fullscreen by default kept in `<userData>/window.json`, F11 / Alt+Enter, dev tools only with `--devtools`, one instance, saves as files in `<userData>/saves` written temp-then-rename). The page sees `window.rivalsDesktop`. First build runs `npm install` in `desktop/`.
- To come: demo edition (WP16), `dist/server/` server exe (WP10), store art (WP16).

## Architecture

Plain `<script>` files sharing globals. **Load order matters** (`index.html`):
`dev → version → data → cards → rules → ai → look → save → board → hud → play → pad → ui → main` (fx, net, icons, audio, coach arrive with their WPs).
Node tools load `data.js`, `cards.js`, `rules.js`, `ai.js` and `look.js` into a fresh `vm` context through `tools/load.mjs` (`loadGame({ tune, dir })`), so every tool runs the real engine. Arrays from that context have another `Array` prototype: in tests compare with `[...x]` or lengths, not `deepStrictEqual` on raw engine arrays.

| File | Global(s) | Role |
|---|---|---|
| `js/dev.js` | `Dev` | Dev panel (`` ` `` key or the DEV tab). Inert unless `window.RIVALS_DEV` (dev build, or `?dev`). Never shipped. |
| `js/version.js` | `VERSION` | Rewritten by every build. |
| `js/data.js` | `BAL`, `STAT_KNOBS`, `AI_W`, `TERRAIN`, `HINDERS`, `CLASSES`, `BEATS`, `TRAITS`, `OATHS`, `MAPS`, `MAP_CHECK`, `RULINGS`, `DEMO`, `DEV` | Every balance knob, the AI's weights and static tables. |
| `js/cards.js` | `CARDS` (+ row helpers `K`, `L`, `S`, `E`, `A`) | Card data: the 67-card test set (40 knights, 9 Snares, 12 Edicts, 6 Arms; 41 carry effects, counting Charge). The ability vocabulary is documented at the top. |
| `js/rules.js` | `Rules` | The pure rules engine: no DOM, no timers, no `Math.random`. |
| `js/ai.js` | `AI` | Players that see only `Rules.view`: `AI.player('random' \| 'greedy' \| 'squire' \| 'knight', { ms, seed, beam, noise })` → `{ act(view) }`; `AI.explain`, `AI.determinize`, `AI.evaluate`. No DOM, no timers (a clock for the limit). |
| `js/look.js` | `Look` | Pure (no DOM): everything the screen shows, worked out from `Rules.view` only. `det(view)`, `legal(view, d)`, `scene(view, d, acts)` (units, players, hand), `targets(view, acts, sel)`, `preview(view, d, engage)`, `breakdown`, card and event text. Loaded in Node for the tests and bench. |
| `js/board.js` | `Board` | The war-table canvas board (see "Board and HUD"). Draws only what `Look.scene` and `Play`'s marks give it. |
| `js/hud.js` | `HUD` | Stage DOM built once: player panels (Resolve bar, Command candles, counts, Barrow), turn, log, inspect, clash preview, action buttons, end turn, hand, clash close-up, banners, floaters, dialogs, Hotseat curtain. |
| `js/play.js` | `Play`, `Queue` | The match controller: the only holder of the real state (`Play.truth`), input, selection, the event queue, AI turns, Hotseat, result. |
| `js/pad.js` | `Pad` | Gamepad → the same key events as the keyboard; polls only while a pad is connected. |
| `js/save.js` | `Store`, `Save` | Spillover's Store (localStorage on the web, files on desktop, `.bak` / `.broken`). Keys `rivals.*`, `rivals-dev.*`, `rivals-demo.*`. |
| `js/ui.js` | `UI`, `$`, `esc` | Screens: `UI.show(name)` calls `render_<name>` for `#scr-<name>`. No rules logic. |
| `js/main.js` | | Boot. |

Conventions:
- **Every number lives in `BAL`.** No rules logic in UI code; the UI sends actions to `Rules.apply` and animates the events it returns.
- Big windows: `UI.applyZoom()` sets `--uz` (1–1.8 from the window vs 1280×720); menus `zoom` with it.
- Menus are an illuminated manuscript (cream vellum, gilt, red rubrics); dark mode (`html.menu-dark`, default) is the same by candlelight.

## Board and HUD (WP4)

**UI ↔ engine flow.** `Play.truth` is the real state and nothing else holds it. Input → an action from `Look.legal(view)` → `Rules.apply(truth, action)` → `Rules.viewEvents(…, viewer)` → `Queue.play(events)` animates them in order (each handler moves board units / HUD numbers and returns how long it takes) → `Play.refresh()`: `view = Rules.view(truth, viewer)` → `Look.det` / `Look.legal` / `Look.scene` → `Board.sync(scene)`, `HUD.sync(…)`, hand, marks. The refresh at the end makes the screen exact whatever the animations did, so a skipped or broken animation can never leave it wrong. AI turns: `aiStep` asks `AI.player(...).act(view)` for one action, applies it, plays its events, then the next (`UI_T.aiPause` between). Hotseat: at a seat change the hand hides and a curtain asks the next player to take the seat; the board flips so each player's back row is at the bottom.
- **Hidden info:** board.js, hud.js and look.js never see the real state (a test greps for it); `look.test.mjs` scrambles everything hidden in 120 positions for both players and checks scene, targets and previews come out identical.
- **Board** (`js/board.js`): four stacked canvases: terrain (drawn once per board, or when terrain changes), marks (selection, targets, Banner range, Muster ring, engage arrows, via numbers, cursor), units (cards from cached face bitmaps keyed by card / stats / stance / side, so a redraw is a few `drawImage`s), fx (particles, flashes). Each layer redraws only when marked dirty; the rAF loop runs only while a tween, particle, flash or shake is alive, so an idle board draws **0 frames**. Units carry display positions (`fr`/`fc`, float row/col) that tweens move (`moveUnit` hop / gallop / fly / push, `flipUnit`, `removeUnit`, `jolt`, `glow`, `paintSq`, `shake`). `Board.stats` counts frames and draws per layer and the frame time (the dev perf overlay shows them).
- **Clash preview:** hovering an engage target shows exact numbers and the R13 breakdown (`Look.preview` runs the real engine on a copy of the determinized view); a veiled defender shows only the attacker's side ("Veiled: unknown"). The close-up on commit shows both cards, every modifier chip in order, the totals and the result, with a hit-stop.
- **Input:** click / drag from hand / right-click cancel; keyboard arrows (cursor), Enter/Space, Esc, Tab (next card that can act), 1–5 / `[` `]` (hand), L, U/S/C (unveil, stance, cast), 1–9 to pick the via square, E, F (speed), ? (keys), Shift (fast-forward). Engages with several possible `via` squares ask which (numbered). R9 (Leader onto its own card) and ending a turn with knights that can still act ask first.
- **Timings** are `UI_T` in `data.js`; speed 1×, 2× or instant (F, or the menu); AI turns play at `UI_T.aiSpeed`; any animation is skippable (click, Space, Enter, Esc).

## Rules engine (`js/rules.js`)

The contract everything hangs off (PLAN "Architecture"):
- `Rules.newMatch(cfg, seed)` → state. `cfg = { map: id | {rows}, decks: [{ leader, cards }, …], size?, cap?, first?, resolve?, noDeckCheck? }`. Checks both decks (R36) unless `noDeckCheck`.
- `Rules.legal(state, p)` → actions. `Rules.apply(state, action)` → `{ state, events }`: copies the state (`clone`, shares the immutable `cards`), checks the action is legal (`{ trusted: true }` skips that), never touches the input. `Rules.step(state, action, events|null)` is the in-place version the sim and AI use (null = no event objects).
- `Rules.view(state, p)` / `Rules.viewEvents(state, events, p)`: what a player may see. Opponent's veiled units are `{ id, o, sq, v: 1 }` only (no kind, card or stance, R20); no `rng`, decks or opponent hand.
- Replays: `{ cfg, seed, actions }` → `Rules.replay(r)`; `Rules.hash(state)` (FNV-1a of the JSON) for regression and desync checks.
- **Actions:** `muster` / `set` `{ iid, sq }`, `lmove { sq }`, `move { u, to, via? }` (with `via`: an Engage made from that square; set Snares/Edicts move too), `unveil { u }`, `stance { u }`, `breach { u, sq }`, `cast { iid | u, tu?, tsq? }` (an Edict from hand, or a set one by unveiling it; `tu` / `tsq` its chosen unit / square), `arm { iid, u }`, `end`, plus `timeout` and `concede { p }` (accepted, never offered by `legal`). Hand actions are deduped by card, not copy. Note an `arm` action's `u` is its target, not its actor.
- **Events** (for `board.js` to animate): `muster set place move push unveil stance acted breach clash repelled spring shackle fall damage draw command turn end check timeout over`, from WP2 `cast arm unarm effect buff raise terrain oath heal`, and from WP4 `fizzle`. `clash` carries `av`/`dv` and the modifier breakdown (`amods`/`dmods`: `[{ src, n }]` in R13 order, srcs `might counter arms terrain triangle pike siege faith heavy rally dread effect set ironwill`) for the clash close-up. `effect { src, card, do }` comes before the results of each triggered ability; `spring { u, card, sq }` before a Snare's.
- **State** is plain JSON of small ints (documented at the top of rules.js): `board[sq]` → unit id, `units[id]` (null once gone), `cards[iid]` → card index, squares `r*n + c` with row 0 = Player 1's back row. Coordinates in names: `Rules.sqName(sq)` / `Rules.sqOf('D1')`.
- **Stats:** `Rules.stat(s, unit, 0|1, sq, foe, mods)` applies R13's order: printed → Arms → terrain → triangle and traits (Pike vs Mounted, Siege vs Leader, Faith vs Undead, Heavy Counter) → Oaths (Rally, Dread, by Banner range of `sq`) → effects (`bm/bc` lasting, `tm/tc` this turn) → "set to" (`sv`), floored at 0. Traits include Arms' grants (`trOf`).
- **Cards** are prepared once (`Rules.prep()`, called by `newMatch` or the loader) into numeric fields: `dom`, `cls`, `tr` (trait bits), `km` (domain bit | class bit << 8, for Oath scopes), `dc` (`Might + Counter + 5/ability + 3/trait`, or the override), `lc` (Leader Cost: `leaderBase + Σ Oath weight × scope`, rounded up), `om` (the Oaths it swears as Leader: a scope mask per scoped Oath, 1 for the rest), effects normalised and split by `on` (`unveilFx engageFx musterFx fallFx startFx`; Snares/Edicts keep `fx`), `needs` (an Edict's chosen target: 0 none, 1 foe, 2 ally, 3 square), Arms' `armM armC gtr`. `prep` throws on any word outside the vocabulary (`Rules.VOCAB`).
- **Effects** never run per-card code: `resolveFx` reads the effect object. Triggered ones go into a module-level queue (`PEND`) that `flush` resolves in R30 order (the waiting player first, then reading order from each side's back row via `readKey`). Each trigger checks its source and target still exist when it resolves. Flushes happen before a clash (R15: unveil effects, Snares, engage effects; the clash goes ahead only if the attacker is still there, unmoved and unshackled), after a fall, and at the end of every `step`. `stepped()` runs after every step a card takes (moves, pushes, moving in after a clash) for "enters range" Oaths (Scout's Eye, Chains, Smite) and `near` Snares. `Rules.check` fails if the queue isn't empty.
- **Oaths** are read from the Leader card (`OM(s, p)`): Banner range = Chebyshev distance ≤ `BAL.bannerRange` (`wideRange` with Wide Command), Swift Steed lets the Leader move 2 (`leaderReach`), Iron Will halves direct hits, Second Wind heals at the end of its owner's turn, Pathfinder paints the squares the Leader leaves, Rearguard is checked when checkmate would land.
- Searches use module-level typed scratch arrays (`DIST`, `PREV`, `QUEUE`, sized for 9×9) and per-size geometry tables (`geo(n)`: orthogonal neighbours and the 8-square ring), so `legal()` allocates only its output.
- `Rules.dev` (also for the dev panel): `place` (opts `veiled stance mustered acted shackled arms`), `moveLeader`, `setLeader` (swap a Leader's card, for Oath tests), `terrain`, `fillTerrain`, `give` (to hand), `bury` (to the Barrow). Also exported: `inRange`, `musterCost`, `VOCAB`. `Rules.check(state)` asserts invariants. `Rules.randomGame(cfg, seed, { check, log })`, `Rules.testConfig(seed, extra)` (random legal decks from the test set, random map).

## AI (`js/ai.js`)

- **Plays from the view only** (a test proves two positions with the same view get the same move). Each call to `act(view)` returns one action; the caller applies it and calls again until `end`, so every decision sees fresh information (draws, reveals). Stateless apart from the turn clock and a seeded rng.
- **Determinized search** (the choice asked for in the WP3 brief: fast and honest): `determinize(view)` rebuilds a full engine state and the search runs the real `Rules.legal` / `clone` / `step`. Own cards exact. Each veiled enemy card is a **proxy**: a plain test knight (no abilities, no traits, not Wing, the median one) tagged `px`, whose Might/Counter are set through its lasting-bonus fields (`bm`/`bc`) to the mean of the enemy knights seen so far (revealed, or in their Barrow), blended with the whole card set (`AI_W.prior` cards' worth). Opponent hand and both decks are filler cards (counts only; decks capped at the hand size). Barrows are public. **Blind engages** (into a proxy) score as an expected value: Advance or Counter stance (`pCounter`) at the guess ± one standard deviation (`spread`), or a Snare/Edict that's erased (`1 − pKnight`).
- **Turn planning:** score every legal action by stepping a copy and evaluating it; for the best `AI_W.beam` (3) non-blind ones, also try every follow-up action and keep the best line (finds "Leader moves, then musters", "cast, then engage"); end the turn when nothing gains `eps`. Ties go to the action that's best by itself. Candidates are tried engages → casts → Arms → musters → Leader moves → moves → stance/unveil, so a time limit cuts the least likely first.
- **`evaluate(s, me)`** scores the position as it will stand on the opponent's turn (it bumps `s.turn` while it looks, so this-turn buffs are gone and Shackles are judged for their turn): Resolve (extra weight below half), material (DC of knights and their Arms, plus current Might+Counter through `Rules.stat`: terrain, triangle, Oaths), hand and unspent Command, veiled knights, set Snares/Edicts (more near enemies), advance toward the enemy Leader, the Leader's row and free Muster-ring squares, the enemy Might that can reach my Leader next turn (and lethal), my knights an enemy can beat next turn (`hang`), what mine can hit next (`press`, `pressKnight`), blocked squares round each Leader and boxed Leaders (R31). All weights are `AI_W` in `data.js`; "per point" weights divide by `AI_W.unit`.
- Scores are rounded to 1e-6 (with a 0.371 offset off the short decimals) so float noise never picks between equal actions; that and `statStep` make `SCALE=10` identical.
- **Time limit:** `ms` per turn (a deadline from the turn's first call); the search stops at it and plays the best so far. The sim runs with none (deterministic). Speed: ~1.5 ms an action, ~7 ms a whole turn on the dev machine (bench), ~12 ms/turn in sim games (bigger boards late on).
- Known weak spots (for WP9): no opponent reply search; the threat model is Manhattan reach (ignores blocking); veiled enemies are treated as foot knights at range 1 (2 at half weight); it doesn't bluff with Counter stance on purpose; Warhorse plays look poor (its "DC off" is −12).

## Tests, maps, sim, bench

```
node --test "tools/tests/*.test.mjs"   # rulings (one test per id) + engine contract; the build runs this
node tools/maps-check.mjs              # every map against the six map rules; the build runs this
node tools/duel-sim.js 1000            # greedy vs greedy on all cores; every option is in the file's header
AI1=greedy AI2=random node tools/duel-sim.js 1000   # AI1/AI2 random|greedy|squire|knight; P1=/P2= themes; MAP= SIZE= CAP= RESOLVE=40,60
SCALE=10 node tools/duel-sim.js 500    # runs the batch at ×1 and ×10 and compares every game action for action
CARD=pl_cavalier node tools/duel-sim.js 2000        # paired games with and without the card in side A's deck
node tools/bench.mjs                   # vs tools/bench-baseline.json, fails if >15% slower or over budget; --save / --save-new
```
- **duel-sim.js:** forks `WORKERS` (default cores − 1) processes that each play every k-th game and send back one compact record per game; the parent merges and reports. `OUT=file` saves the records, `MERGE=a,b` reports saved ones together (Spillover's `CAREER_OUT` / `CAREER_MERGE`). Side A (AI1, deck P1) and side B swap seats every other game; who goes first is random (R2). `CHECK=1` checks legality and every invariant after every action. `SAVE=i` writes game i as a replay; `REPLAY=file` prints its log. `QUIET=1` prints the headline lines only.
- **Reports:** side and seat win rates, first-player win rate with ±95% (flags 50 ±3 and ±5), turns (avg/median/min/max), R35 timeouts, endings (Resolve, checkmate, deck-out, turn limit), clashes and direct hits per game, Counter-stance clash wins, triangle rate and the favoured side's wins, Snares set and sprung, AI time per turn; then per Leader (win rate vs Leader Cost and a fitted line, ⚠ over 58%), by Leader domain and class, by deck domain (the domain with the most knights; ⚠ over 55%), a deck-domain matchup grid, and per card win rate when drawn / when played with a "DC off" estimate: the knights' fitted pp-per-DC-point line is the exchange rate for every kind, each kind keeps its own level, ⚠ when 5+ DC off and 2+ standard errors. Per-card numbers mean something only when both sides run the same AI.
- **SCALE=k** is a TUNE snippet (in duel-sim.js) that multiplies `STAT_KNOBS`, every card's Might/Counter/DC overrides, buff and destroy-max numbers, Oath weights and `AI_W.unit`.
- `tools/tests/helpers.mjs`: `blank({ leaders })` is a match on an all-Open-Field board with only the Leaders (D1, D7), Player 1 to act. Both Leaders are the Oath-free `wd_outlaw` unless `leaders: [p1Card, p2Card]` says otherwise. Build positions with `R.dev.place(s, cardId, owner, 'C3', { veiled, stance, arms })`. `trimHand(s, p, k)` makes room in a hand for draws.
- `tools/tests/look.test.mjs` (WP4): the hidden-info leak test, `Look.legal` = `Rules.legal`, the clash preview = what the engine then does, and a source guard that the drawing files never reach `Play.truth`.
- A ruling's test has its id at the start of its name (`'R11 …'`); a meta-test fails if any `RULINGS` id has none.
- `tools/tests/effects.test.mjs`: one test per verb (`'verb buff: …'`), Snare trigger (`'trigger near: …'`), `on` (`'on fall: …'`) and Oath (`'Oath smite: …'`); a meta-test fails if any word in `Rules.VOCAB` or `OATHS` has none. A new verb or Oath needs its test.
- Shell note: `node --test tools/tests/` doesn't find the folder on Windows; use the quoted glob.

### Performance

Budgets in PLAN "Performance and optimization". The baseline (`tools/bench-baseline.json`) is still WP1's; WP2 runs inside it on the bigger card set, so it wasn't re-saved (re-save with `--save` to lock in the gain).
| Measure | Baseline | WP3 now | Budget |
|---|---|---|---|
| `legal()` | 1.39 µs (WP1) | ~1.42 µs | < 1 ms |
| `apply()` (legality check + copy) | 3.71 µs (WP1) | ~3.4 µs | < 1 ms |
| Random games, one core | 1,660/s (WP1) | ~2,000/s | ≥ 100/s |
| Greedy AI, whole turn (no limit) | 7.2 ms (WP3) | 7.2 ms | < 50 ms (Squire's limit) |
| Greedy AI, per action | 1,537 µs (WP3) | ~1,540 µs | < 10 ms |
| Board refresh, pure part (`look_refresh_us`: view → determinize → legal → scene) | 8 µs (WP4, re-saved) | 8 µs | < 2 ms |
| Clash preview (`look_preview_us`) | 6.2 µs (WP4, re-saved) | 6.2 µs | < 1 ms |

The two look figures were re-saved after the R5/R6 change (different random-play positions) and steadier timing (many repeats, best of 9): see `rebaselined_look` in the baseline file.

**WP4 profiling (browser, dev perf overlay and `Board.stats`).** Canvas drawing can't run in Node, so the bench measures only the pure part; the canvas was profiled in the preview at 1280×720: a whole clash (select, preview, commit, close-up, fall, damage, Resolve bar) took **no long tasks**, the longest board frame was **0.8 ms** (2.7 ms worst seen, the first frame of a match that draws the terrain), the terrain layer was drawn **once** per match, and an idle board drew **0 frames** over 2 s. Card faces: about 10 cached bitmaps a match. Re-run with the perf overlay (dev panel → perf) after big board changes; a hidden browser pane throttles rAF, so read frame pacing only with the window visible.

The WP3 AI figures were added with `--save-new` (the rules figures stay WP1's). They were first saved at 6.1 ms before a fix that made the AI play its Arms (more actions a turn), then re-saved once; that's the only rebaseline. Sim speed: ~45 greedy-vs-greedy games/s on 19 workers, ~140/s greedy vs random, ~1,440/s random vs random.

What paid for WP2: flyers scan only the diamond in reach (it was all 49 squares, and Griffin Saddles made flyers common), the legality check compares actions field by field instead of building string keys, `legal()` dedupes hand cards with a stamped `Int32Array` (no `Set`) and pushes moves without a per-knight closure. The effect queue allocates only when something triggers.

Random-play results (10,000 games, seeds 100000+): first player wins 50.2%, average 53.7 turns, 44% end on Resolve, 56% at the turn limit, 0.1% checkmate, no draws. A smoke test only.

### After the R5/R6 change (2,000 greedy-vs-greedy games, CHECK on)
Games got shorter: average 27 player-turns, **median 23** (was 31 / 27), Resolve 87%, turn limit 12% (was 16%), clashes 5.3 a game (was 4.7). **First player wins 52.1% ±2.2**, still inside 50 ±3 but up from 50.6: worth watching in WP9 (acting at once favours whoever gets the first muster in range). AI ~15 ms a turn in sim games (veiled knights have twice the moves to look at).

### First sim report (WP3: 2,000 greedy-vs-greedy games, random legal decks, Leaders and maps, seeds 100000+)
- **First player wins 50.6% ±2.2** (inside 50 ±3). Sides 49.5 / 50.5, seats 50.3 / 48.6: no seat bias.
- **Pace:** average 31 player-turns, **median 27** (PLAN target: median 20–30 at deck size 50). Ends: Resolve 83%, turn limit 16%, checkmate 1%, deck-out 0%. Resolve 60 (on `vale`): median 27 vs 23 at 40.
- **Clashes:** 4.7 a game plus 2.0 direct hits. Counter stance wins only **~10%** of its clashes (3% ties): the greedy AI rarely attacks a revealed Counter-stance knight it can't beat, so most Counter clashes are blind engages that the attacker wins. The triangle shows up in 35% of knight clashes and the favoured side wins 86%. Snares: 2.6 set a game, 62% spring.
- **Leaders:** win rate barely tracks Leader Cost (+0.16 pp per LC point). Over 58%: Keep Paladin (59%, LC 30), Chapel Cleric (58%, LC 13), Forest Horse Archer (58%, LC 5) at ~100 games each, so within noise of the line. Weakest: Castle Engineer 40%, Harbour Marine 42%.
- **Domains** (by most knights in the deck): Highlands 55% ⚠, Plains 53%; Stronghold 45%, Gravemoor 47%. Plains decks are a third of all decks (Plains has 8 test knights).
- **Cards, the big signal: mobility is under-costed.** Every Mounted or Winged knight looks 20–37 DC too cheap (Tourney Jouster +37, Griffin Rider +36, Eagle Knight +31, Sir Aldric +28, Cavalier +20); slow Heavy knights and most Lore effect knights look 9–27 too dear (Bone Caller −27, Keep Paladin −21, Plague Knight −18, Hedge Wizard −18). The DC formula prices traits at a flat 3 and movement not at all. Snares/Edicts/Arms mostly sit near their DC; flagged: Alarm Bell +15, Signal Flare +14, Iron Shackles +11 (cheap), Ambush Party −16, Spiked Barricade −15, Holy Judgement −13 (dear). For WP6/WP9 with the real card set; the greedy AI's own blind spots (no reply search) colour this.

## Repo notes

- **No git writes: never commit and never create or switch branches.** The user does all commits and branching by hand. Leave changes in the working tree and say what changed so they can commit it. Read-only git (`status`, `diff`, `log`) is fine. Never push.
- WP0 and WP1 were committed on `wp0-scaffold` and `wp1-rules` before this rule; the Branch column in the tracker records that history only.
- Secrets (signing keys, Steam keys, server passwords) are git-ignored.
