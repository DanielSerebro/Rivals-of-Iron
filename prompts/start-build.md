We're building **Rivals of Iron**, a desktop tactics card duel and a spiritual successor to Yu-Gi-Oh! The Duelists of the Roses. The full design and build plan is `C:\Users\dsere\Documents\Restricted\DOTR\PLAN.md`. Read all of it before doing anything; it is the source of truth for rules, numbers, rulings, maps and the work packages.

**Reference project (read-only):** `C:\Users\dsere\Documents\GitProjects\Splatter` is my previous game, Spillover. Read its `CLAUDE.md` and use it as the model for setup, conventions and tooling (build script, Electron shell, dev panel gating, Store/save, FX, pad input, encyclopedia, trailer director). **Never write, edit, build or run git commands inside that folder.** Copy files out of it into this project and adapt them here.

**This session: work packages 0 and 1 from the plan's "Build plan with Claude Opus 5.5" section.**

- **WP0, scaffold:**
  - `git init` in the DOTR folder and work on a branch `wp0-scaffold`.
  - Lay out the folders as in the "Architecture" section (no `android/`; desktop only).
  - Write a `CLAUDE.md` in the same shape as Spillover's, describing this project.
  - Add `index.html`, `js/version.js` and bundled OFL fonts (a display face for titles and a readable serif).
  - Add `js/dev.js` gated exactly like Spillover's.
  - Add `tools/build.mjs`, adapted from Spillover's, producing the web build, the single-file HTML, the dev file and the Electron `RivalsOfIron.exe` from `desktop/`.
  - Add a `.claude/launch.json` preview entry on **port 8780**.
  - Done when an empty title screen builds to web, single file and `.exe`, and opens in the preview with no console errors.
- **WP1, rules core:** then make a branch `wp1-rules` and build `js/rules.js` as the pure engine described in the "Architecture" section:
  - `newMatch(cfg, seed)`, `legal(state, p)`, `apply(state, action)` returning `{ state, events }`, and `view(state, p)`.
  - Seeded RNG and replays.
  - No DOM and no timers.
  - It covers the turn, mustering, movement, Clash/Counter, terrain, the weapon triangle, traits, the Leader Cost rules and win/loss.
  - Put every number in `BAL` in `js/data.js`, at the scale in "Number scale" (under "Core rules").
  - Add the rulings from the "Rulings" section as `RULINGS` data, with one `node --test` test per ruling id in `tools/tests/`.
  - Add the 8 maps from the "Map layouts" section and a `tools/maps-check.mjs`.
  - Use ~30 test cards.
  - Done when rulings R1–R22 and R31–R36 pass as tests, the maps pass their checks, 10,000 random-vs-random games run to the end without errors, and the bench meets the rules-engine budget (a minimal `tools/duel-sim.js` is fine for that).

**Rules for how you work:**
- Desktop only: one Windows build, with Linux and the Steam Deck through Proton, and no Mac build. No dependencies in the game, Node only for tools.
- **Performance is a priority in every task.** Meet the budgets in "Performance and optimization" (under "Architecture"). In WP1, build `tools/bench.mjs` with a saved baseline and make the engine fast from the start: a compact board, no allocation in hot loops, and at least 100 random games per second in the sim. Report the bench numbers at the checkpoint.
- Every number lives in `BAL`, and no rules logic goes in UI code.
- Commit at the end of each work package with a clear message, on its branch. Don't push anywhere.
- Keep `CLAUDE.md` current as you go, so the next session can pick up from it.
- If the plan is unclear or two parts of it disagree, pick the reading that fits the rulings, note it in `CLAUDE.md` under "Open questions", and carry on. Don't stop to ask unless it blocks the work.
- Refer to plan sections by their names, not their numbers, because the numbers can change.
- **Stop at WP1's review checkpoint.** Report what you built, the test, map-check and sim results, any rulings you had to interpret, and anything that needs my decision. Then wait for me before starting WP2.
