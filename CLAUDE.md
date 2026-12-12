# Rivals of Iron

A desktop tactics card duel, a spiritual successor to *Yu-Gi-Oh! The Duelists of the Roses*. 1v1 on a 7×7 grid with terrain: your Leader walks the board and musters knights around itself, and you win by breaking the enemy Leader's Resolve (or boxing it in). **`PLAN.md` is the source of truth** for rules, numbers, rulings, maps and the work packages; this file says how the code works and where the build is up to. Refer to plan sections by name, not number.

Reference project (read-only): `C:\Users\dsere\Documents\GitProjects\Splatter` (Spillover). Copy files out of it and adapt them here; **never write, build or run git in that folder.**

## Progress tracker

Work packages are from PLAN "Build plan with Claude Opus 5.5". They're a guide to order, not a contract: deviations are logged here.

| WP | Package | Status | Branch | Notes |
|---|---|---|---|---|
| 0 | Scaffold | done | `wp0-scaffold` | Manuscript title screen; web, single file, dev file and `RivalsOfIron.exe` build. |
| 1 | Rules core | done, reviewed | `wp1-rules` | R1–R22, R31–R36 pass; 8 maps pass; 10,000 checked random games end cleanly; bench far inside budget (see Performance). |
| 2 | Effects | **done, uncommitted** (working tree on `main`) | | R1–R36 all pass (80 tests, no todos); every verb, trigger, `on` and Oath has a test (`tools/tests/effects.test.mjs`); 8 maps pass; 10,000 checked random games end cleanly; bench within baseline (faster). Its readings (16–30) are confirmed. |
| 3 | Sim + baseline AI | next | | Greedy AI, sim reports. Random players now cast Edicts, arm knights and spring Snares, so the random-play numbers below are a smoke test only. |
| 4–17 | | not started | | |

### Deviations from the plan
- **WP0 pulled in from WP1:** `MAPS` and `RULINGS` text went into `data.js` during the scaffold so the title could count them.
- **Key art (temporary):** `art/store/key-art.jpg` (the user's working key art, AI-generated: declare on Steam). For store art only (WP16): **don't use it as an in-game background**, the user disliked it behind the title. The title is the manuscript page. App icons are placeholder shields from `tools/make-icons.mjs` until `tools/store-art.mjs` exists.
- **Pulled forward from WP2 into WP1** (needed by rulings in R1–R22): setting veiled Snares/Edicts (as the turn's muster) so R10 can erase or spring them; `on: 'unveil'` effects `shackle` / `push` / `destroy` on the attacker so R15 is real; Shackle state (`sh`) so R1/R27 timing works. Snare/Edict effects, Arms, Oath effects and set cards acting are still WP2.
- **Pulled forward from WP5:** the 8 maps and `tools/maps-check.mjs` (the start brief asked for them in WP1). `genMap` and the editor stay in WP5.
- **No PWA:** the web build is for desktop browsers and itch.io, so there's no service worker or manifest (Spillover had both for phones).
- **WP2 additions to the plan's vocabulary:** `grant` (Arms only: give a trait), a `winged` trait (flies like the Wing class; the Griffin Saddle grants it), `buff` options `stat` / `perm` / `set` (R13's "set to N"), `destroy`'s `max`, `terrain`'s `to: 'home'`, and five Snare triggers (`step engage muster near turn`) plus `lasting` / `any`. Arms are a fourth card kind (`A(...)` rows). All are documented at the top of `js/cards.js`.
- **No branch or commit for WP2:** the start brief asked for a `wp2-effects` branch and a commit, but the "No git writes" rule (Repo notes, memory) wins. WP2 is uncommitted in the working tree on `main`.

### Readings (confirmed)
Readings picked where the plan was unclear. **All of 1–30 are confirmed by the user** (1–15 after WP1, 16–30 after WP2): treat them as rules, like PLAN's rulings. New readings go below as open questions until confirmed. Each is a one-line change.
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
18. **Set Snares and Edicts move** 1 square orthogonally onto an empty square ("A turn", R3) and never engage. R5 weariness applies to them, so a set Edict can't be cast the turn it's set.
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
| `js/cards.js` | `CARDS` (+ row helpers `K`, `L`, `S`, `E`, `A`) | Card data: the 67-card test set (40 knights, 9 Snares, 12 Edicts, 6 Arms; 41 carry effects, counting Charge). The ability vocabulary is documented at the top. |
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
- **Actions:** `muster` / `set` `{ iid, sq }`, `lmove { sq }`, `move { u, to, via? }` (with `via`: an Engage made from that square; set Snares/Edicts move too), `unveil { u }`, `stance { u }`, `breach { u, sq }`, `cast { iid | u, tu?, tsq? }` (an Edict from hand, or a set one by unveiling it; `tu` / `tsq` its chosen unit / square), `arm { iid, u }`, `end`, plus `timeout` and `concede { p }` (accepted, never offered by `legal`). Hand actions are deduped by card, not copy. Note an `arm` action's `u` is its target, not its actor.
- **Events** (for `board.js` to animate): `muster set place move push unveil stance acted breach clash repelled spring shackle fall damage draw command turn end check timeout over`, and from WP2 `cast arm unarm effect buff raise terrain oath heal`. `clash` carries `av`/`dv` and the modifier breakdown (`amods`/`dmods`: `[{ src, n }]` in R13 order, srcs `might counter arms terrain triangle pike siege faith heavy rally dread effect set ironwill`) for the clash close-up. `effect { src, card, do }` comes before the results of each triggered ability; `spring { u, card, sq }` before a Snare's.
- **State** is plain JSON of small ints (documented at the top of rules.js): `board[sq]` → unit id, `units[id]` (null once gone), `cards[iid]` → card index, squares `r*n + c` with row 0 = Player 1's back row. Coordinates in names: `Rules.sqName(sq)` / `Rules.sqOf('D1')`.
- **Stats:** `Rules.stat(s, unit, 0|1, sq, foe, mods)` applies R13's order: printed → Arms → terrain → triangle and traits (Pike vs Mounted, Siege vs Leader, Faith vs Undead, Heavy Counter) → Oaths (Rally, Dread, by Banner range of `sq`) → effects (`bm/bc` lasting, `tm/tc` this turn) → "set to" (`sv`), floored at 0. Traits include Arms' grants (`trOf`).
- **Cards** are prepared once (`Rules.prep()`, called by `newMatch` or the loader) into numeric fields: `dom`, `cls`, `tr` (trait bits), `km` (domain bit | class bit << 8, for Oath scopes), `dc` (`Might + Counter + 5/ability + 3/trait`, or the override), `lc` (Leader Cost: `leaderBase + Σ Oath weight × scope`, rounded up), `om` (the Oaths it swears as Leader: a scope mask per scoped Oath, 1 for the rest), effects normalised and split by `on` (`unveilFx engageFx musterFx fallFx startFx`; Snares/Edicts keep `fx`), `needs` (an Edict's chosen target: 0 none, 1 foe, 2 ally, 3 square), Arms' `armM armC gtr`. `prep` throws on any word outside the vocabulary (`Rules.VOCAB`).
- **Effects** never run per-card code: `resolveFx` reads the effect object. Triggered ones go into a module-level queue (`PEND`) that `flush` resolves in R30 order (the waiting player first, then reading order from each side's back row via `readKey`). Each trigger checks its source and target still exist when it resolves. Flushes happen before a clash (R15: unveil effects, Snares, engage effects; the clash goes ahead only if the attacker is still there, unmoved and unshackled), after a fall, and at the end of every `step`. `stepped()` runs after every step a card takes (moves, pushes, moving in after a clash) for "enters range" Oaths (Scout's Eye, Chains, Smite) and `near` Snares. `Rules.check` fails if the queue isn't empty.
- **Oaths** are read from the Leader card (`OM(s, p)`): Banner range = Chebyshev distance ≤ `BAL.bannerRange` (`wideRange` with Wide Command), Swift Steed lets the Leader move 2 (`leaderReach`), Iron Will halves direct hits, Second Wind heals at the end of its owner's turn, Pathfinder paints the squares the Leader leaves, Rearguard is checked when checkmate would land.
- Searches use module-level typed scratch arrays (`DIST`, `PREV`, `QUEUE`, sized for 9×9) and per-size geometry tables (`geo(n)`: orthogonal neighbours and the 8-square ring), so `legal()` allocates only its output.
- `Rules.dev` (also for the dev panel): `place` (opts `veiled stance mustered acted shackled arms`), `moveLeader`, `setLeader` (swap a Leader's card, for Oath tests), `terrain`, `fillTerrain`, `give` (to hand), `bury` (to the Barrow). Also exported: `inRange`, `musterCost`, `VOCAB`. `Rules.check(state)` asserts invariants. `Rules.randomGame(cfg, seed, { check, log })`, `Rules.testConfig(seed, extra)` (random legal decks from the test set, random map).

## Tests, maps, sim, bench

```
node --test "tools/tests/*.test.mjs"   # rulings (one test per id) + engine contract; the build runs this
node tools/maps-check.mjs              # every map against the six map rules; the build runs this
node tools/duel-sim.js 10000           # random vs random; MAP=, RESOLVE=40,60, TUNE=, CHECK=1, SEED=, REPLAY=file.json
node tools/bench.mjs                   # vs tools/bench-baseline.json, fails if >15% slower or over budget; --save to rebaseline
```
- `tools/tests/helpers.mjs`: `blank({ leaders })` is a match on an all-Open-Field board with only the Leaders (D1, D7), Player 1 to act. Both Leaders are the Oath-free `wd_outlaw` unless `leaders: [p1Card, p2Card]` says otherwise. Build positions with `R.dev.place(s, cardId, owner, 'C3', { veiled, stance, arms })`. `trimHand(s, p, k)` makes room in a hand for draws.
- A ruling's test has its id at the start of its name (`'R11 …'`); a meta-test fails if any `RULINGS` id has none.
- `tools/tests/effects.test.mjs`: one test per verb (`'verb buff: …'`), Snare trigger (`'trigger near: …'`), `on` (`'on fall: …'`) and Oath (`'Oath smite: …'`); a meta-test fails if any word in `Rules.VOCAB` or `OATHS` has none. A new verb or Oath needs its test.
- Shell note: `node --test tools/tests/` doesn't find the folder on Windows; use the quoted glob.

### Performance

Budgets in PLAN "Performance and optimization". The baseline (`tools/bench-baseline.json`) is still WP1's; WP2 runs inside it on the bigger card set, so it wasn't re-saved (re-save with `--save` to lock in the gain).
| Measure | WP1 baseline | WP2 now | Budget |
|---|---|---|---|
| `legal()` | 1.39 µs | ~1.4 µs (and about 15% more actions per position) | < 1 ms |
| `apply()` (legality check + copy) | 3.71 µs | ~3.3 µs | < 1 ms |
| Random games, one core | 1,660/s | ~2,050/s (~1,630/s with `CHECK=1`) | ≥ 100/s |

What paid for WP2: flyers scan only the diamond in reach (it was all 49 squares, and Griffin Saddles made flyers common), the legality check compares actions field by field instead of building string keys, `legal()` dedupes hand cards with a stamped `Int32Array` (no `Set`) and pushes moves without a per-knight closure. The effect queue allocates only when something triggers.

Random-play results (10,000 games, seeds 100000+): first player wins 50.1%, average 53.8 turns, 43% end on Resolve, 57% at the turn limit, 0.2% checkmate, no draws. In 200 games every verb fires (about 340 Snare springs, 1,160 casts, 570 Arms). Random players rarely attack, so pace and balance need the greedy AI (WP3).

## Repo notes

- **No git writes: never commit and never create or switch branches.** The user does all commits and branching by hand. Leave changes in the working tree and say what changed so they can commit it. Read-only git (`status`, `diff`, `log`) is fine. Never push.
- WP0 and WP1 were committed on `wp0-scaffold` and `wp1-rules` before this rule; the Branch column in the tracker records that history only.
- Secrets (signing keys, Steam keys, server passwords) are git-ignored.
