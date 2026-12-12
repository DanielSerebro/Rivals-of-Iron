We're building **Rivals of Iron**, a desktop tactics card duel. Working directory: `C:\Users\dsere\Documents\GitProjects\Rivals-of-Iron`.

**Read first:** `CLAUDE.md` (how the code works, the progress tracker, deviations and open questions), then `PLAN.md` (design, rules, rulings, build plan). PLAN.md is the source of truth for rules; CLAUDE.md is where the build is up to. Refer to plan sections by name, not number.

**Reference project (read-only):** `C:\Users\dsere\Documents\GitProjects\Splatter` (Spillover). Copy files out of it and adapt them here when a package borrows from it. **Never write, edit, build or run git in that folder.** WP2 shouldn't need it.

**State:** WP0 and WP1 are done and committed on `wp0-scaffold` and `wp1-rules`. I've reviewed WP1: the 15 open questions in CLAUDE.md stand as written unless I've changed them there.

**This session: WP2, Effects** (PLAN "Build plan with Claude Opus 5.5" → Work packages, and "Card set" for the ability vocabulary):
- The ability vocabulary in the rules engine: `on: 'unveil' | 'engage' | 'muster' | 'fall' | 'turnStart'`, `do: 'buff' | 'shackle' | 'push' | 'draw' | 'destroy' | 'raise' | 'terrain' | 'unveil'`, with `target` and `n`, read from card data so the engine, AI and encyclopedia share it (no per-card functions).
- Snares (triggers and springing, R23), Edicts (cast from hand, set and cast by unveiling, R24), field caps (R25), Arms (R26), Shackle (R27), Oaths (all 14 in PLAN "Oaths", including Banner range and "enters range", R28, R29), simultaneous-effect order (R30). Fill the `WP2` hooks in `js/rules.js` (Arms / Oath / effect slots in `stat`, end-of-turn and start-of-turn effects).
- Grow the test set to about 30 effect-carrying cards alongside the knights (Snares, Edicts, Arms, knights with abilities and Oaths), in `js/cards.js`.
- **Done when:** R23–R30 pass as tests (replace the `test.todo`s), every verb and every Oath has a test, R1–R22 and R31–R36 still pass, the maps check passes, 10,000 random games end cleanly with `CHECK=1`, and `node tools/bench.mjs` stays within 15% of its baseline (if a slowdown is unavoidable, say why before rebaselining).

**How to work:**
- Desktop only, no dependencies in the game, Node only for tools. Every number in `BAL`, no rules logic in UI code. Performance is a priority: no allocation in hot loops.
- The work packages are a guide, not a contract: if it's better to pull something forward or overlap packages, do it and log it under "Deviations" in CLAUDE.md.
- If the plan is unclear or contradicts itself, pick the reading that fits the rulings, add it to "Open questions" in CLAUDE.md and carry on; only stop if it blocks the work.
- Keep CLAUDE.md current as you go (tracker, engine notes, bench numbers) so the next session can pick up from it.
- **Don't commit and don't create or switch branches**: I do all git writes by hand. Leave the work in the working tree and, at the end, suggest a commit message.
- At the end, tell me where we're up to, any rulings you interpreted, anything that needs my decision, and whether to continue in this chat or start a new one.
