# Rivals of Iron

A desktop tactics card duel, a spiritual successor to *Yu-Gi-Oh! The Duelists of the Roses*. 1v1 on a 7×7 grid with terrain: your Leader walks the board and musters knights around itself, and you win by breaking the enemy Leader's Resolve (or boxing it in). **`PLAN.md` is the source of truth** for rules, numbers, rulings, maps and the work packages; this file says how the code works and where the build is up to. Refer to plan sections by name, not number.

Reference project (read-only): `C:\Users\dsere\Documents\GitProjects\Splatter` (Spillover). Copy files out of it and adapt them here; **never write, build or run git in that folder.**

## Progress tracker

Work packages are from PLAN "Build plan with Claude Opus 5.5". They're a guide to order, not a contract: deviations are logged here.

| WP | Package | Status | Branch | Notes |
|---|---|---|---|---|
| 0 | Scaffold | done | `wp0-scaffold` | Manuscript title screen; web, single file, dev file and `RivalsOfIron.exe` build. |
| 1 | Rules core | **done, awaiting your review** (checkpoint) | `wp1-rules` | R1–R22, R31–R36 pass; 8 maps pass; 10,000 checked random games end cleanly; bench far inside budget (see Performance). |
| 2 | Effects | next | | R23–R30 are `test.todo` in `tools/tests/rulings.test.mjs`. Hooks marked `WP2` in rules.js. |
| 3–17 | | not started | | |

### Deviations from the plan
- **WP0 pulled in from WP1:** `MAPS` and `RULINGS` text went into `data.js` during the scaffold so the title could count them.
- **Key art (temporary):** `art/store/key-art.jpg` (the user's working key art, AI-generated: declare on Steam). For store art only (WP16): **don't use it as an in-game background**, the user disliked it behind the title. The title is the manuscript page. App icons are placeholder shields from `tools/make-icons.mjs` until `tools/store-art.mjs` exists.
- **Pulled forward from WP2 into WP1** (needed by rulings in R1–R22): setting veiled Snares/Edicts (as the turn's muster) so R10 can erase or spring them; `on: 'unveil'` effects `shackle` / `push` / `destroy` on the attacker so R15 is real; Shackle state (`sh`) so R1/R27 timing works. Snare/Edict effects, Arms, Oath effects and set cards acting are still WP2.
- **Pulled forward from WP5:** the 8 maps and `tools/maps-check.mjs` (the start brief asked for them in WP1). `genMap` and the editor stay in WP5.
- **No PWA:** the web build is for desktop browsers and itch.io, so there's no service worker or manifest (Spillover had both for phones).

### Open questions
(Readings picked where the plan was unclear; confirm or overrule. Each is a one-line change.)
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

## Running it

- Vanilla HTML/CSS/JS. No build step, no dependencies in the game. Node (v24) only for tools.
- Preview: the `rivals` config in `.claude/launch.json` (python `http.server` on **port 8780**, directory pinned to this repo). `index.html?dev` turns on the dev panel. Hard-reload after edits.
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
`dev → version → data → cards → rules → save → ui → main` (board, fx, ai, net, icons, audio, pad, coach arrive with their WPs).
Node tools load `data.js`, `cards.js` and `rules.js` into a fresh `vm` context through `tools/load.mjs` (`loadGame({ tune, dir })`), so every tool runs the real engine. Arrays from that context have another `Array` prototype: in tests compare with `[...x]` or lengths, not `deepStrictEqual` on raw engine arrays.

| File | Global(s) | Role |
|---|---|---|
| `js/dev.js` | `Dev` | Dev panel (`` ` `` key or the DEV tab). Inert unless `window.RIVALS_DEV` (dev build, or `?dev`). Never shipped. |
| `js/version.js` | `VERSION` | Rewritten by every build. |
| `js/data.js` | `BAL`, `TERRAIN`, `HINDERS`, `CLASSES`, `BEATS`, `TRAITS`, `OATHS`, `MAPS`, `MAP_CHECK`, `RULINGS`, `DEMO`, `DEV` | Every balance knob and static table. |
| `js/cards.js` | `CARDS` (+ row helpers `K`, `L`, `S`, `E`) | Card data: the 33-card test set (30 knights, 2 Snares, 1 Edict). |
| `js/rules.js` | `Rules` | The pure rules engine: no DOM, no timers, no `Math.random`. |
| `js/save.js` | `Store`, `Save` | Spillover's Store (localStorage on the web, files on desktop, `.bak` / `.broken`). Keys `rivals.*`, `rivals-dev.*`, `rivals-demo.*`. |
| `js/ui.js` | `UI`, `$`, `esc` | Screens: `UI.show(name)` calls `render_<name>` for `#scr-<name>`. No rules logic. |
| `js/main.js` | | Boot. |

Conventions:
- **Every number lives in `BAL`.** No rules logic in UI code; the UI sends actions to `Rules.apply` and animates the events it returns.
- Big windows: `UI.applyZoom()` sets `--uz` (1–1.8 from the window vs 1280×720); menus `zoom` with it.
- Menus are an illuminated manuscript (cream vellum, gilt, red rubrics); dark mode (`html.menu-dark`, default) is the same by candlelight.

## Rules engine (`js/rules.js`)

The contract everything hangs off (PLAN "Architecture"):
- `Rules.newMatch(cfg, seed)` → state. `cfg = { map: id | {rows}, decks: [{ leader, cards }, …], size?, cap?, first?, resolve?, noDeckCheck? }`. Checks both decks (R36) unless `noDeckCheck`.
- `Rules.legal(state, p)` → actions. `Rules.apply(state, action)` → `{ state, events }`: copies the state (`clone`, shares the immutable `cards`), checks the action is legal (`{ trusted: true }` skips that), never touches the input. `Rules.step(state, action, events|null)` is the in-place version the sim and AI use (null = no event objects).
- `Rules.view(state, p)` / `Rules.viewEvents(state, events, p)`: what a player may see. Opponent's veiled units are `{ id, o, sq, v: 1 }` only (no kind, card or stance, R20); no `rng`, decks or opponent hand.
- Replays: `{ cfg, seed, actions }` → `Rules.replay(r)`; `Rules.hash(state)` (FNV-1a of the JSON) for regression and desync checks.
- **Actions:** `muster` / `set` `{ iid, sq }`, `lmove { sq }`, `move { u, to, via? }` (with `via`: an Engage made from that square), `unveil { u }`, `stance { u }`, `breach { u, sq }`, `end`, plus `timeout` and `concede { p }` (accepted, never offered by `legal`). Muster/set actions are deduped by card, not copy.
- **Events** (for `board.js` to animate): `muster set place move push unveil stance acted breach clash repelled spring shackle fall damage draw command turn end check timeout over`. `clash` carries `av`/`dv` and the modifier breakdown (`amods`/`dmods`: `[{ src, n }]` in R13 order) for the clash close-up.
- **State** is plain JSON of small ints (documented at the top of rules.js): `board[sq]` → unit id, `units[id]` (null once gone), `cards[iid]` → card index, squares `r*n + c` with row 0 = Player 1's back row. Coordinates in names: `Rules.sqName(sq)` / `Rules.sqOf('D1')`.
- **Stats:** `Rules.stat(s, unit, 0|1, sq, foe, mods)` applies R13's order: printed → Arms → terrain → triangle and traits (Pike vs Mounted, Siege vs Leader, Faith vs Undead, Heavy Counter) → Oaths → effects, floored at 0. WP2 fills the Arms / Oath / effect slots (they add 0 now).
- **Cards** are prepared once (`Rules.prep()`, called by `newMatch` or the loader) into numeric fields: `dom`, `cls`, `tr` (trait bits), `dc` (`Might + Counter + 5/ability + 3/trait`, or the override), `lc` (Leader Cost: `leaderBase + Σ Oath weight × scope`, rounded up).
- Searches use module-level typed scratch arrays (`DIST`, `PREV`, `QUEUE`, sized for 9×9) and per-size geometry tables (`geo(n)`: orthogonal neighbours and the 8-square ring), so `legal()` allocates only its output.
- `Rules.dev` (also for the dev panel): `place`, `moveLeader`, `terrain`, `fillTerrain`, `give`. `Rules.check(state)` asserts invariants. `Rules.randomGame(cfg, seed, { check, log })`, `Rules.testConfig(seed, extra)` (random legal decks from the test set, random map).

## Tests, maps, sim, bench

```
node --test "tools/tests/*.test.mjs"   # rulings (one test per id) + engine contract; the build runs this
node tools/maps-check.mjs              # every map against the six map rules; the build runs this
node tools/duel-sim.js 10000           # random vs random; MAP=, RESOLVE=40,60, TUNE=, CHECK=1, SEED=, REPLAY=file.json
node tools/bench.mjs                   # vs tools/bench-baseline.json, fails if >15% slower or over budget; --save to rebaseline
```
- `tools/tests/helpers.mjs`: `blank()` is a match on an all-Open-Field board with only the Leaders (D1, D7), Player 1 to act. Build positions with `R.dev.place(s, cardId, owner, 'C3', { veiled, stance })`.
- A ruling's test has its id at the start of its name (`'R11 …'`); a meta-test fails if any `RULINGS` id has none. WP2 rulings are `test.todo` until then.
- Shell note: `node --test tools/tests/` doesn't find the folder on Windows; use the quoted glob.

### Performance

Budgets in PLAN "Performance and optimization". WP1 baseline (`tools/bench-baseline.json`, Node 24, this machine):
| Measure | Now | Budget |
|---|---|---|
| `legal()` | ~1.4 µs | < 1 ms |
| `apply()` (legality check + copy) | ~3.7 µs | < 1 ms |
| Random games, one core | ~1,650/s (~1,400/s with `CHECK=1`) | ≥ 100/s |

Random-play results (10,000 games, seeds 100000+): first player wins 49.2%, average 53 turns, 47% end on Resolve, 53% at the turn limit, 0.2% checkmate, no draws. Random players rarely attack, so pace and first-player balance need the greedy AI (WP3) before they mean anything.

## Repo notes

- **No git writes: never commit and never create or switch branches.** The user does all commits and branching by hand. Leave changes in the working tree and say what changed so they can commit it. Read-only git (`status`, `diff`, `log`) is fine. Never push.
- WP0 and WP1 were committed on `wp0-scaffold` and `wp1-rules` before this rule; the Branch column in the tracker records that history only.
- Secrets (signing keys, Steam keys, server passwords) are git-ignored.
