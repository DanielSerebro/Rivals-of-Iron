// Headless duels: the real rules engine and js/ai.js players, like Spillover's balance sim. Runs in parallel worker
// processes and merges their results (Spillover's CAREER_OUT / CAREER_MERGE pattern: OUT= / MERGE=).
//
//   node tools/duel-sim.js 1000                       greedy vs greedy, random decks, Leaders and maps
//   AI1=greedy AI2=random node tools/duel-sim.js 1000 a matchup (random | greedy | squire | knight)
//   P1=plains P2=gravemoor node tools/duel-sim.js 500  domain- (or class-) themed decks for side A / side B
//   MAP=vale node tools/duel-sim.js 500               one map
//   SIZE=60 CAP=1800 node tools/duel-sim.js 500       deck size and DC cap
//   RESOLVE=40,60,80 node tools/duel-sim.js 500       sweep starting Resolve, one report per value
//   SCALE=10 node tools/duel-sim.js 500               every stat and stat knob ×10: must play the same, game for game
//   CARD=pl_cavalier node tools/duel-sim.js 1000      one card's impact (paired games with and without it)
//   TUNE="BAL.triangle=4; AI_W.press=0.4" node tools/duel-sim.js 1000
//   QUIET=1    headline lines only          CHECK=1   check legality and every invariant after every action
//   SEED=7     a different batch            WORKERS=4 processes (default: cores − 1; 1 runs in this process)
//   OUT=a.json save the games' records      MERGE=a.json,b.json  report saved records together
//   REPLAY=bad-game.json                    replay one game ({ cfg, seed, actions }) with a log
//   SAVE=12    write game 12 of the batch as a replay file (sim-game-12.json)
//
// Sides and seats: side A is AI1 with deck theme P1, side B is AI2 with P2. They swap seats (board sides) every other
// game; who goes first is random (R2), so seat and first-player bias cancel out of the side comparison.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { fork } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const env = process.env;
const clock = () => Number(process.hrtime.bigint()) / 1e6;

// SCALE=k: a TUNE snippet that multiplies every stat and stat knob by k (see STAT_KNOBS in data.js)
const scaleTune = k => `(() => { const k = ${k};
  for (const key of STAT_KNOBS) BAL[key] *= k;
  for (const c of CARDS) {
    c.might *= k; c.ctr *= k; if (c.dcOver != null) c.dcOver *= k; if (c.lcOver != null) c.lcOver *= k;
    for (const a of c.abilities || []) if (a && typeof a === 'object') { if (a.do === 'buff') a.n *= k; if (a.max != null) a.max *= k; }
  }
  for (const o in OATHS) OATHS[o].w *= k;
  AI_W.unit *= k;
})()`;

let loadGame = null;
async function game(job) {
  if (!loadGame) ({ loadGame } = await import(pathToFileURL(path.join(__dirname, 'load.mjs')).href));
  const tune = [env.TUNE, job.resolve ? `BAL.resolve=${job.resolve}` : '', job.scale > 1 ? scaleTune(job.scale) : ''].filter(Boolean).join(';\n');
  return loadGame({ tune });
}

/* ---------- decks ---------- */
// a legal deck themed on a domain or class: its Leader and most of its knights from the theme
function themedDeck(G, rnd, theme, size, cap) {
  const R = G.Rules, C = R.cards();
  const fits = c => c.k === 'K' && (G.DOMAINS[c.dom] === theme || G.CLASSES[c.cls] === theme);
  const mine = C.filter(fits), others = C.filter(c => c.k === 'K' && !fits(c)), sets = C.filter(c => c.k !== 'K');
  if (!mine.length) throw new Error(`no knights for theme ${theme} (a domain or class)`);
  for (let tries = 0; tries < 400; tries++) {
    const leader = mine[(rnd() * mine.length) | 0];
    const count = { [leader.i]: 1 }, cards = [];
    const take = (pool, k) => {
      for (let g = 0; g < 4000 && k > 0 && cards.length < size; g++) {
        const c = pool[(rnd() * pool.length) | 0];
        if ((count[c.i] || 0) >= (c.legend ? G.BAL.legendCopies : G.BAL.copies)) continue;
        count[c.i] = (count[c.i] || 0) + 1; cards.push(c.id); k--;
      }
    };
    take(mine, Math.round(size * 0.6));
    take(sets, Math.round(size * 0.2));
    take(others, size - cards.length);
    take(sets, size - cards.length);
    if (cards.length === size && R.deckLegal(cards, leader.id, size, cap).ok) return { leader: leader.id, cards };
  }
  throw new Error(`could not build a legal ${theme} deck`);
}
function mainDomain(G, deck) {
  const R = G.Rules, n = new Array(G.NDOMAIN).fill(0);
  for (const id of deck.cards) { const c = R.card(R.cardIndex(id)); if (c.k === 'K' && c.dom >= 0) n[c.dom]++; }
  let b = 0; for (let d = 1; d < n.length; d++) if (n[d] > n[b]) b = d;
  return b;
}
// the match config for game i: side A sits in seat sideA
function config(G, job, i, sideA) {
  const R = G.Rules, size = job.size || G.BAL.deckSize, cap = job.cap || G.BAL.dcCap;
  const extra = {};
  if (job.map) extra.map = job.map;
  if (job.size) extra.size = size;
  if (job.cap) extra.cap = cap;
  const cfg = R.testConfig(job.seed0 + i, extra);
  if (job.size || job.cap) { const rnd = R.rng32(job.seed0 + i + 31); cfg.decks = [R.randomDeck(rnd, size, cap), R.randomDeck(rnd, size, cap)]; }
  const rnd = R.rng32((job.seed0 + i) * 13 + 5);
  if (job.p1) cfg.decks[sideA] = themedDeck(G, rnd, job.p1, size, cap);
  if (job.p2) cfg.decks[1 - sideA] = themedDeck(G, rnd, job.p2, size, cap);
  if (job.card) {        // CARD: side A's deck with none of the card (variant 0) or as many copies as allowed (variant 1)
    const ci = R.cardIndex(job.card), c = R.card(ci), d = cfg.decks[sideA];
    const pool = R.cards().filter(x => x.k === c.k && x.i !== ci && !x.legend);
    const cards = d.cards.map(id => id === job.card ? pool[(rnd() * pool.length) | 0].id : id);
    if (job.variant) {
      const lim = (c.legend ? G.BAL.legendCopies : G.BAL.copies) - (d.leader === job.card ? 1 : 0);
      for (let k = 0; k < lim; k++) cards[(rnd() * cards.length) | 0] = job.card;
    }
    cfg.decks[sideA] = { leader: d.leader, cards };
    cfg.noDeckCheck = true;
  }
  return cfg;
}

/* ---------- one game → a record ---------- */
function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); }
function play(G, job, i) {
  const R = G.Rules, AI = G.AI, seed = job.seed0 + i, sideA = i % 2;
  const cfg = config(G, job, i, sideA);
  const s = R.newMatch(cfg, seed);
  const players = [];
  players[sideA] = AI.player(job.ai1, { seed: seed * 2 + 1 });
  players[1 - sideA] = AI.player(job.ai2, { seed: seed * 2 + 2 });
  const ev = [], log = [];
  const st = { clash: 0, ctr: 0, ctrWin: 0, ctrTie: 0, tri: 0, triWin: 0, triTie: 0, snareSet: 0, spring: 0, hits: 0 };
  const ms = [0, 0], dec = [0, 0], turnsBy = [0, 0];
  let lastTurn = -1;
  while (!s.over) {
    const p = s.active;
    if (s.turn !== lastTurn) { lastTurn = s.turn; turnsBy[p]++; }
    const t = clock();
    const a = players[p].act(R.view(s, p));
    ms[p] += clock() - t; dec[p]++;
    if (job.check && !R.isLegal(s, a)) throw new Error(`game ${i}: illegal action from ${players[p].kind}: ${JSON.stringify(a)}`);
    ev.length = 0;
    R.step(s, a, ev);
    if (job.check) R.check(s);
    log.push(a);
    if (log.length > 40000) throw new Error(`game ${i} did not end`);
    for (const e of ev) {
      if (e.e === 'set' && R.card(e.card).k === 'S') st.snareSet++;
      else if (e.e === 'spring') st.spring++;
      else if (e.e === 'clash') {
        if (e.leader) { st.hits++; continue; }
        st.clash++;
        const aw = e.av > e.dv, dw = e.dv > e.av;
        if (e.dst === 1) { st.ctr++; if (dw) st.ctrWin++; else if (!aw) st.ctrTie++; }
        let tri = 0;
        for (const m of e.amods) if (m.src === 'triangle') tri = m.n > 0 ? 1 : -1;
        if (tri) { st.tri++; if (tri > 0 ? aw : dw) st.triWin++; else if (!aw && !dw) st.triTie++; }
      }
    }
  }
  const drawn = [], played = [];
  for (let q = 0; q < 2; q++) {
    const P = s.p[q], d = new Set(), pl = new Set();
    for (const iid of P.barrow) { d.add(s.cards[iid]); pl.add(s.cards[iid]); }
    for (const u of s.units) if (u && u.o === q && u.k !== 'L') { d.add(u.c); pl.add(u.c); if (u.ar >= 0) { d.add(s.cards[u.ar]); pl.add(s.cards[u.ar]); } }
    for (const iid of P.hand) d.add(s.cards[iid]);
    drawn.push([...d]); played.push([...pl]);
  }
  const rec = {
    i, seed, map: cfg.map, first: s.first, winner: s.winner, reason: s.reason, turns: s.turn, sideA, variant: job.variant || 0,
    leaders: [R.cardIndex(cfg.decks[0].leader), R.cardIndex(cfg.decks[1].leader)], ddom: [mainDomain(G, cfg.decks[0]), mainDomain(G, cfg.decks[1])],
    resolve: [s.p[0].resolve, s.p[1].resolve], drawn, played, st, ms, dec, turnsBy, hash: fnv(JSON.stringify(log)),
  };
  if (job.keepLog) rec.log = log;
  if (job.save === i) fs.writeFileSync(path.join(process.cwd(), `sim-game-${i}.json`), JSON.stringify({ cfg, seed, actions: log }));
  return rec;
}
async function runSlice(job, k, step) {
  const G = await game(job), out = [];
  for (let i = k; i < job.games; i += step) out.push(play(G, job, i));
  return out;
}

/* ---------- parallel runs ---------- */
async function run(job) {
  const workers = Math.max(1, Math.min(+env.WORKERS || os.cpus().length - 1, job.games));
  if (workers === 1) return runSlice(job, 0, 1);
  const parts = await Promise.all(Array.from({ length: workers }, (_, k) => new Promise((res, rej) => {
    const child = fork(__filename, [], { env: { ...env, SIM_WORKER: JSON.stringify({ job, k, step: workers }) }, serialization: 'advanced' });
    let got = null;
    child.on('message', m => { if (m.err) rej(new Error(m.err)); else got = m.recs; });
    child.on('exit', code => code === 0 && got ? res(got) : rej(new Error(`worker ${k} failed (exit ${code})`)));
  })));
  return parts.flat().sort((a, b) => a.i - b.i || a.variant - b.variant);
}

/* ---------- reports ---------- */
const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '-';
const pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n);
function median(a) { const b = [...a].sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : 0; }
function table(rows, head) {
  const w = head.map((h, k) => Math.max(h.length, ...rows.map(r => String(r[k]).length)));
  return [head.map((h, k) => k ? lpad(h, w[k]) : pad(h, w[k])).join('  '), ...rows.map(r => r.map((x, k) => k ? lpad(x, w[k]) : pad(x, w[k])).join('  '))].join('\n');
}
function report(G, recs, meta) {
  const R = G.Rules, C = R.cards(), lines = [], say = s => lines.push(s);
  const N = recs.length, decided = recs.filter(r => r.winner < 2);
  const secs = meta.secs;
  say(`\n=== ${N} games: ${meta.ai1} (side A${meta.p1 ? ', ' + meta.p1 : ''}) vs ${meta.ai2} (side B${meta.p2 ? ', ' + meta.p2 : ''})` +
    `${meta.resolve ? ', Resolve ' + meta.resolve : ''}${meta.map ? ', map ' + meta.map : ''}${meta.scale > 1 ? ', SCALE ' + meta.scale : ''}` +
    `${secs ? ` | ${(N / secs).toFixed(1)} games/s on ${meta.workers} workers` : ''}`);
  // sides
  const aWins = recs.filter(r => r.winner === r.sideA).length, bWins = recs.filter(r => r.winner === 1 - r.sideA).length;
  const seatA = q => recs.filter(r => r.sideA === q), firstA = recs.filter(r => r.first === r.sideA);
  say(`side A (${meta.ai1}) wins ${pct(aWins, N)}, side B (${meta.ai2}) ${pct(bWins, N)}, draws ${pct(N - aWins - bWins, N)}` +
    ` | A in seat 1: ${pct(seatA(0).filter(r => r.winner === 0).length, seatA(0).length)}, seat 2: ${pct(seatA(1).filter(r => r.winner === 1).length, seatA(1).length)}` +
    ` | A going first ${pct(firstA.filter(r => r.winner === r.sideA).length, firstA.length)}, second ${pct(recs.filter(r => r.first !== r.sideA && r.winner === r.sideA).length, N - firstA.length)}`);
  // first player
  const fw = decided.filter(r => r.winner === r.first).length, fr = decided.length ? fw / decided.length : 0;
  const se = decided.length ? Math.sqrt(fr * (1 - fr) / decided.length) : 0;
  const tag = meta.ai1 !== meta.ai2 ? ' (mixed AIs: not a balance figure)' : Math.abs(fr - 0.5) > 0.05 ? '  ⚠ outside 50 ±5%' : Math.abs(fr - 0.5) > 0.03 ? '  ⚠ outside the 50 ±3% target' : '  ✓ within 50 ±3%';
  say(`first player wins ${pct(fw, decided.length)} ±${(196 * se).toFixed(1)} of decided games${tag}`);
  // pace and endings
  const turns = recs.map(r => r.turns), reasons = {};
  for (const r of recs) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  say(`turns (player-turns): avg ${(turns.reduce((a, b) => a + b, 0) / N).toFixed(1)}, median ${median(turns)}, min ${Math.min(...turns)}, max ${Math.max(...turns)}` +
    ` | timeouts ${reasons.timeout || 0}`);
  say(`ended by: Resolve ${pct(reasons.resolve || 0, N)}, checkmate ${pct(reasons.checkmate || 0, N)}, deck-out ${pct(reasons.deckout || 0, N)}, turn limit ${pct(reasons.turns || 0, N)}` +
    `${reasons.timeout ? ', timeout ' + pct(reasons.timeout, N) : ''}${reasons.concede ? ', concede ' + pct(reasons.concede, N) : ''}`);
  // clashes
  const st = {};
  for (const r of recs) for (const k in r.st) st[k] = (st[k] || 0) + r.st[k];
  say(`clashes ${(st.clash / N).toFixed(1)}/game, direct hits ${(st.hits / N).toFixed(1)}/game | Counter stance wins ${pct(st.ctrWin, st.ctr)} of its clashes (ties ${pct(st.ctrTie, st.ctr)}, ${st.ctr} clashes)` +
    ` | triangle in ${pct(st.tri, st.clash)} of knight clashes, the favoured side wins ${pct(st.triWin, st.tri)} (ties ${pct(st.triTie, st.tri)})` +
    ` | Snares: ${(st.snareSet / N).toFixed(2)} set/game, ${pct(st.spring, st.snareSet)} spring`);
  // AI time
  const ai = [0, 1].map(side => {
    let ms = 0, dec = 0, tn = 0;
    for (const r of recs) { const q = side ? 1 - r.sideA : r.sideA; ms += r.ms[q]; dec += r.dec[q]; tn += r.turnsBy[q]; }
    return `${side ? meta.ai2 : meta.ai1} ${(ms / Math.max(1, tn)).toFixed(2)} ms/turn (${(1000 * ms / Math.max(1, dec)).toFixed(0)} µs/action)`;
  });
  say(`AI time: side A ${ai[0]}, side B ${ai[1]}`);
  if (meta.quiet) return lines.join('\n');

  // per Leader, domain, class (both seats count; a game gives each side one result)
  const sides = [];
  for (const r of recs) for (let q = 0; q < 2; q++) sides.push({ L: r.leaders[q], dom: r.ddom[q], odom: r.ddom[1 - q], win: r.winner === q ? 1 : r.winner === 2 ? 0.5 : 0 });
  const group = key => { const m = new Map(); for (const x of sides) { const k = key(x); const g = m.get(k) || { n: 0, w: 0 }; g.n++; g.w += x.win; m.set(k, g); } return m; };
  const byL = group(x => x.L);
  const lrows = [...byL].map(([ci, g]) => ({ c: C[ci], ...g, wr: g.w / g.n })).sort((a, b) => b.wr - a.wr);
  // Leader win rate vs Leader Cost: a weighted line through (LC, win rate)
  const fit = (pts) => {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of pts) { sw += p.n; sx += p.n * p.x; sy += p.n * p.y; sxx += p.n * p.x * p.x; sxy += p.n * p.x * p.y; }
    const b = (sw * sxy - sx * sy) / (sw * sxx - sx * sx || 1), a = (sy - b * sx) / sw;
    return { a, b };
  };
  const lf = fit(lrows.map(x => ({ x: x.c.lc, y: x.wr, n: x.n })));
  say(`\n-- Leaders: win rate vs Leader Cost (line: ${(100 * lf.a).toFixed(1)}% ${lf.b >= 0 ? '+' : '−'} ${Math.abs(100 * lf.b).toFixed(2)} pp per LC point; ⚠ over 58%)`);
  say(table(lrows.map(x => [x.c.id, x.n, pct(x.w, x.n) + (x.wr > 0.58 && x.n >= 30 ? ' ⚠' : ''), x.c.lc, G.DOMAINS[x.c.dom], G.CLASSES[x.c.cls]]), ['leader', 'games', 'win', 'LC', 'domain', 'class']));
  const byLD = group(x => C[x.L].dom), byLC = group(x => C[x.L].cls), byD = group(x => x.dom);
  say(`\n-- by Leader domain: ${[...byLD].sort((a, b) => a[0] - b[0]).map(([d, g]) => `${G.DOMAINS[d]} ${pct(g.w, g.n)} (${g.n})`).join(', ')}`);
  say(`-- by Leader class:  ${[...byLC].sort((a, b) => a[0] - b[0]).map(([c, g]) => `${G.CLASSES[c]} ${pct(g.w, g.n)} (${g.n})`).join(', ')}`);
  say(`-- by deck domain (most knights): ${[...byD].sort((a, b) => a[0] - b[0]).map(([d, g]) => `${G.DOMAINS[d]} ${pct(g.w, g.n)}${g.w / g.n > 0.55 && g.n >= 50 ? ' ⚠' : ''} (${g.n})`).join(', ')}  (⚠ over 55%)`);
  // matchup grid: row deck domain vs column deck domain
  const grid = new Map();
  for (const x of sides) { const k = x.dom * 16 + x.odom, g = grid.get(k) || { n: 0, w: 0 }; g.n++; g.w += x.win; grid.set(k, g); }
  const ds = [...new Set(sides.map(x => x.dom))].sort((a, b) => a - b);
  const short = d => G.DOMAINS[d].slice(0, 5);
  say('\n-- matchup grid: row deck domain\'s win rate vs column (games)');
  say(table(ds.map(d => [short(d), ...ds.map(o => { const g = grid.get(d * 16 + o); return g ? `${(100 * g.w / g.n).toFixed(0)}% (${g.n})` : '-'; })]), ['vs', ...ds.map(short)]));
  // per card: win rate when drawn and when played, vs DC
  const cs = C.map(() => ({ dn: 0, dw: 0, pn: 0, pw: 0 }));
  for (const r of recs) for (let q = 0; q < 2; q++) {
    const w = r.winner === q ? 1 : r.winner === 2 ? 0.5 : 0;
    for (const ci of r.drawn[q]) { cs[ci].dn++; cs[ci].dw += w; }
    for (const ci of r.played[q]) { cs[ci].pn++; cs[ci].pw += w; }
  }
  const minN = Math.max(20, Math.round(N * 0.02));
  const cards = C.map((c, i) => ({ c, ...cs[i], wr: cs[i].pn ? cs[i].pw / cs[i].pn : 0, dr: cs[i].dn ? cs[i].dw / cs[i].dn : 0 })).filter(x => x.pn >= minN);
  const kinds = [['K', 'knights'], ['S', 'Snares'], ['E', 'Edicts'], ['A', 'Arms']];
  // one exchange rate for a DC point (the knights' line, the most data); each kind gets its own level
  const kf = fit(cards.filter(x => x.c.k === 'K').map(x => ({ x: x.c.dc, y: x.wr, n: x.pn })));
  say(`\n-- cards: win rate when drawn / when played vs DC (cards played in ≥ ${minN} games; DC off: the DC its win rate when played suggests, ` +
    `at the knights' ${(100 * kf.b).toFixed(2)} pp per DC point; ⚠ outlier: 5+ DC off and 2+ standard errors)`);
  if (kf.b <= 1e-6) say('   ⚠ DC does not predict a knight\'s impact here (slope ≤ 0): no DC estimates');
  const rows = [];
  for (const [k, name] of kinds) {
    const xs = cards.filter(x => x.c.k === k);
    if (!xs.length) continue;
    let sw = 0, sy = 0, sx = 0;
    for (const x of xs) { sw += x.pn; sy += x.pn * x.wr; sx += x.pn * x.c.dc; }
    const f = { b: kf.b, a: (sy - kf.b * sx) / sw };
    for (const x of xs) {
      const exp = f.a + f.b * x.c.dc, res = x.wr - exp, se = 0.5 / Math.sqrt(x.pn);
      x.implied = f.b > 1e-6 ? x.c.dc + res / f.b : null;
      x.off = x.implied == null ? null : x.implied - x.c.dc;
      x.flag = x.off != null && Math.abs(x.off) >= 5 && Math.abs(res) >= 2 * se;
      rows.push([x.c.id, name, x.c.dc, x.dn, pct(x.dw, x.dn), x.pn, pct(x.pw, x.pn), x.off == null ? '-' : (x.off > 0 ? '+' : '') + x.off.toFixed(0), x.flag ? (x.off > 0 ? '⚠ under-costed' : '⚠ over-costed') : '']);
    }
    const own = fit(xs.map(x => ({ x: x.c.dc, y: x.wr, n: x.pn })));
    say(`   ${name}: win ${pct(sy, sw)} when played; their own line ${(100 * own.a).toFixed(1)}% ${own.b >= 0 ? '+' : '−'} ${Math.abs(100 * own.b).toFixed(2)} pp per DC point`);
  }
  say(table(rows, ['card', 'kind', 'DC', 'drawn', 'win', 'played', 'win', 'DC off', '']));
  const flagged = rows.filter(r => r[8]);
  say(`outliers: ${flagged.length ? flagged.map(r => `${r[0]} (${r[7]})`).join(', ') : 'none'}`);
  return lines.join('\n');
}
// CARD=: paired games with (variant 1) and without (variant 0) the card in side A's deck
function cardReport(G, recs, card) {
  const pairs = new Map();
  for (const r of recs) { const p = pairs.get(r.i) || []; p[r.variant] = r.winner === r.sideA ? 1 : r.winner === 2 ? 0.5 : 0; pairs.set(r.i, p); }
  let n = 0, s0 = 0, s1 = 0, sd = 0, sdd = 0;
  for (const [, p] of pairs) if (p.length === 2) { n++; s0 += p[0]; s1 += p[1]; const d = p[1] - p[0]; sd += d; sdd += d * d; }
  const m = sd / n, se = Math.sqrt(Math.max(0, sdd / n - m * m) / n);
  const c = G.Rules.card(G.Rules.cardIndex(card));
  return `\n-- CARD ${card} (DC ${c.dc}): side A wins ${pct(s1, n)} with it, ${pct(s0, n)} without (${n} paired games): ` +
    `${m >= 0 ? '+' : ''}${(100 * m).toFixed(1)} ±${(196 * se).toFixed(1)} pp (decks checked without the DC cap)`;
}

/* ---------- main ---------- */
async function main() {
  if (env.SIM_WORKER) {
    const { job, k, step } = JSON.parse(env.SIM_WORKER);
    try { const recs = await runSlice(job, k, step); process.send({ recs }, () => process.exit(0)); }
    catch (e) { process.send({ err: e.stack || String(e) }, () => process.exit(1)); }
    return;
  }
  const games = +process.argv[2] || 200;
  if (env.REPLAY) {
    const G = await game({}), R = G.Rules;
    const r = JSON.parse(fs.readFileSync(env.REPLAY, 'utf8'));
    let s = R.newMatch(r.cfg, r.seed);
    for (const a of r.actions) {
      const { state, events } = R.apply(s, a);
      for (const e of events) if (['clash', 'fall', 'damage', 'turn', 'over', 'check', 'spring', 'cast'].includes(e.e)) console.log(`t${s.turn} p${s.active + 1}`, JSON.stringify(e));
      s = state;
    }
    console.log('final', R.hash(s), s.over ? `winner ${s.winner} (${s.reason})` : 'not over');
    return;
  }
  const base = {
    games, seed0: +(env.SEED || 1) * 100000, ai1: env.AI1 || 'greedy', ai2: env.AI2 || env.AI1 || 'greedy',
    p1: env.P1 || null, p2: env.P2 || null, map: env.MAP || null, size: +env.SIZE || 0, cap: +env.CAP || 0,
    check: !!env.CHECK, card: env.CARD || null, save: env.SAVE != null ? +env.SAVE : -1, scale: 1,
  };
  const workers = Math.max(1, Math.min(+env.WORKERS || os.cpus().length - 1, games));
  if (env.MERGE) {
    const recs = env.MERGE.split(',').flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).recs);
    const meta = JSON.parse(fs.readFileSync(env.MERGE.split(',')[0], 'utf8')).meta;
    console.log(report(await game(meta), recs.sort((a, b) => a.i - b.i), { ...meta, secs: 0, quiet: !!env.QUIET }));
    return;
  }
  const sweeps = env.RESOLVE ? env.RESOLVE.split(',').map(Number) : [0];
  const all = [];
  for (const resolve of sweeps) {
    const job = { ...base, resolve };
    const t0 = clock();
    let recs;
    if (job.card) recs = (await run({ ...job, variant: 0 })).concat(await run({ ...job, variant: 1 }));
    else recs = await run(job);
    const secs = (clock() - t0) / 1000;
    const G = await game(job), meta = { ...job, workers, secs, quiet: !!env.QUIET };
    if (job.card) {
      console.log(report(G, recs.filter(r => r.variant === 1), { ...meta, secs: secs / 2 }));
      console.log(cardReport(G, recs, job.card));
    } else console.log(report(G, recs, meta));
    all.push(...recs);
    // SCALE=k: the same batch with every stat ×k must play the same, game for game
    if (+env.SCALE > 1) {
      const k = +env.SCALE, sj = { ...job, scale: k };
      const srecs = job.card ? (await run({ ...sj, variant: 0 })).concat(await run({ ...sj, variant: 1 })) : await run(sj);
      const key = r => r.i * 2 + r.variant, m = new Map(srecs.map(r => [key(r), r]));
      const diff = recs.filter(r => { const o = m.get(key(r)); return !o || o.hash !== r.hash || o.winner !== r.winner || o.turns !== r.turns; });
      console.log(`\n-- SCALE ${k}: ${recs.length - diff.length}/${recs.length} games identical to SCALE 1 (action for action)` +
        (diff.length ? `  ✗ differ: games ${diff.slice(0, 12).map(r => r.i).join(', ')}${diff.length > 12 ? '…' : ''} (rerun one with SAVE=i to compare)` : '  ✓'));
      if (diff.length) {
        const G1 = G, Gk = await game(sj);
        const r = diff[0], a = play(G1, { ...job, keepLog: true, variant: r.variant }, r.i), b = play(Gk, { ...sj, keepLog: true, variant: r.variant }, r.i);
        let j = 0; while (j < a.log.length && JSON.stringify(a.log[j]) === JSON.stringify(b.log[j])) j++;
        console.log(`   game ${r.i}: first different action #${j}: ×1 ${JSON.stringify(a.log[j])} vs ×${k} ${JSON.stringify(b.log[j])}`);
      }
    }
  }
  if (env.OUT) fs.writeFileSync(env.OUT, JSON.stringify({ meta: { ...base, resolve: sweeps.length === 1 ? sweeps[0] : 0 }, recs: all }));
}
main().catch(e => { console.error(e.stack || e); process.exit(1); });
