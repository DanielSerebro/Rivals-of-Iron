# Rivals of Iron

A desktop tactics card duel, a spiritual successor to *Yu-Gi-Oh! The Duelists of the Roses*. 1v1 on a 7×7 grid with terrain: your Leader walks the board and musters knights around itself, and you win by breaking the enemy Leader's Resolve (or boxing it in). **`PLAN.md` is the source of truth** for rules, numbers, rulings, maps and the work packages; this file says how the code works and where the build is up to. Refer to plan sections by name, not number.

Reference project (read-only): `C:\Users\dsere\Documents\GitProjects\Splatter` (Spillover). Copy files out of it and adapt them here; **never write, build or run git in that folder.**

## Progress tracker

Work packages are from PLAN "Build plan with Claude Opus 5.5". They're a guide to order, not a contract: deviations are logged here.

| WP | Package | Status | Branch | Notes |
|---|---|---|---|---|
| 0 | Scaffold | done | `wp0-scaffold` | Title screen over the temporary key art; web, single file, dev file and `RivalsOfIron.exe` build. |
| 1 | Rules core | in progress | `wp1-rules` | |
| 2–17 | | not started | | |

### Deviations from the plan
- **WP0 pulled in from WP1:** `MAPS` and `RULINGS` text went into `data.js` during the scaffold so the title could count them.
- **Key art (temporary):** `art/store/key-art.jpg` (the user's working key art, AI-generated: declare on Steam). `img/title-bg.jpg` is a 1600 px copy used as the title backdrop. App icons are still placeholder shields from `tools/make-icons.mjs` until `tools/store-art.mjs` exists (WP16).
- **No PWA:** the web build is for desktop browsers and itch.io, so there's no service worker or manifest (Spillover had both for phones).

### Open questions
(Readings picked where the plan was unclear; confirm or overrule.)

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

| File | Global(s) | Role |
|---|---|---|
| `js/dev.js` | `Dev` | Dev panel (`` ` `` key or the DEV tab). Inert unless `window.RIVALS_DEV` (dev build, or `?dev`). Never shipped. |
| `js/version.js` | `VERSION` | Rewritten by every build. |
| `js/data.js` | `BAL`, `TERRAIN`, `HINDERS`, `CLASSES`, `BEATS`, `TRAITS`, `OATHS`, `MAPS`, `MAP_CHECK`, `RULINGS`, `DEMO`, `DEV` | Every balance knob and static table. |
| `js/cards.js` | `CARDS` | Card data (test set for now). |
| `js/rules.js` | `Rules` | The pure rules engine: no DOM, no timers. |
| `js/save.js` | `Store`, `Save` | Spillover's Store (localStorage on the web, files on desktop, `.bak` / `.broken`). Keys `rivals.*`, `rivals-dev.*`, `rivals-demo.*`. |
| `js/ui.js` | `UI`, `$`, `esc` | Screens: `UI.show(name)` calls `render_<name>` for `#scr-<name>`. No rules logic. |
| `js/main.js` | | Boot. |

Conventions:
- **Every number lives in `BAL`.** No rules logic in UI code; the UI sends actions to `Rules.apply` and animates the events it returns.
- Big windows: `UI.applyZoom()` sets `--uz` (1–1.8 from the window vs 1280×720); menus `zoom` with it.
- Menus are an illuminated manuscript (cream vellum, gilt, red rubrics); dark mode (`html.menu-dark`, default) is the same by candlelight.

## Repo notes

- One branch per work package (`wp0-scaffold`, `wp1-rules`, …), committed at the end of the package. Never push.
- Secrets (signing keys, Steam keys, server passwords) are git-ignored.
