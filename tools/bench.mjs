// Performance bench (PLAN "Performance and optimization"). Times the rules engine and the greedy AI's turn (board
// build and card rendering join as those packages land), compares with tools/bench-baseline.json and fails if
// anything is more than 15% slower, or over its budget.
//   node tools/bench.mjs             run and compare
//   node tools/bench.mjs --save      run and write the baseline (a deliberate step: say so in the commit)
//   node tools/bench.mjs --save-new  add measures the baseline doesn't have yet, keeping the others
// Each figure is the best of several rounds, so a busy machine reads slow less often.
import fs from 'node:fs';
import path from 'node:path';
import { loadGame, ROOT } from './load.mjs';

const BASE = path.join(ROOT, 'tools', 'bench-baseline.json');
const TOLERANCE = 0.15;
// budgets: lower is better for µs, higher for games/s
// ai_turn_ms: a whole greedy turn with no time limit, inside Squire's 50 ms limit (PLAN "AI")
// look_refresh_us: everything a board refresh does before drawing (view → determinize → legal → scene), well inside a
// 16 ms frame; look_preview_us: one clash preview. Canvas drawing itself can't run headless: see CLAUDE.md "Board".
const BUDGET = { legal_us: 1000, apply_us: 1000, games_per_s: 100, ai_turn_ms: 50, ai_action_us: 10000, look_refresh_us: 2000, look_preview_us: 1000 };

const G = loadGame(), R = G.Rules;
const now = () => Number(process.hrtime.bigint()) / 1e3;   // µs

// a pool of mid-game positions from random play
function positions(count) {
  const out = [];
  for (let g = 0; out.length < count; g++) {
    const cfg = R.testConfig(g), s0 = R.newMatch(cfg, g), rnd = R.rng32(g + 99);
    let s = s0;
    for (let k = 0; k < 400 && !s.over; k++) {
      const L = R.legal(s, s.active);
      R.step(s, L[(rnd() * L.length) | 0], null);
      if (k % 40 === 39 && !s.over) out.push(R.clone(s));
    }
  }
  return out;
}
function best(rounds, fn) { let b = Infinity; for (let i = 0; i < rounds; i++) b = Math.min(b, fn()); return b; }

const pos = positions(300);
// warm up the JIT
for (let i = 0; i < 3; i++) for (const s of pos) R.legal(s, s.active);
const legal_us = best(5, () => {
  const t = now(); let n = 0;
  for (let k = 0; k < 10; k++) for (const s of pos) { R.legal(s, s.active); n++; }
  return (now() - t) / n;
});
const acts = pos.map((s, i) => { const L = R.legal(s, s.active); return L[(i * 7) % L.length]; });
const apply_us = best(5, () => {
  const t = now(); let n = 0;
  for (let k = 0; k < 5; k++) for (let i = 0; i < pos.length; i++) { R.apply(pos[i], acts[i]); n++; }
  return (now() - t) / n;
});
const games_per_s = Math.max(...[0, 1, 2].map(r => {
  const t = now(), N = 300;
  for (let i = 0; i < N; i++) R.randomGame(R.testConfig(r * 1000 + i), r * 1000 + i);
  return N / ((now() - t) / 1e6);
}));

// greedy AI: whole turns from the turn starts of greedy-vs-greedy games (from the view, as it plays)
const AI = G.AI, turnStarts = [];
for (let g = 0; turnStarts.length < 80; g++) {
  const s = R.newMatch(R.testConfig(500 + g), 500 + g), P = [AI.player('greedy'), AI.player('greedy')];
  let last = -1;
  while (!s.over && turnStarts.length < 80) {
    if (s.turn !== last) { last = s.turn; if (s.turn > 2) turnStarts.push(R.clone(s)); }
    R.step(s, P[s.active].act(R.view(s, s.active)), null);
  }
}
let aiActs = 0;
const aiTurn = () => {
  const t = now();
  for (const s0 of turnStarts) {
    const s = R.clone(s0), p = s.active, P = AI.player('greedy');
    while (!s.over && s.active === p) { R.step(s, P.act(R.view(s, p)), null); aiActs++; }
  }
  return (now() - t) / 1000 / turnStarts.length;
};
aiTurn();
aiActs = 0;
const ai_turn_ms = best(3, aiTurn), ai_action_us = ai_turn_ms * 1000 * turnStarts.length * 3 / aiActs;

// the UI's pure layer (js/look.js): a whole refresh from the player's view, and clash previews
const Look = G.Look;
const refresh = s => { const v = R.view(s, s.active), d = Look.det(v), a = Look.legal(v, d); Look.scene(v, d, a); return [v, d, a]; };
for (const s of pos) refresh(s);
const look_refresh_us = best(9, () => { const t = now(); for (let k = 0; k < 4; k++) for (const s of pos) refresh(s); return (now() - t) / pos.length / 4; });
const pvJobs = [];
for (const s of pos) { const [v, d, a] = refresh(s); for (const x of a) if (x.t === 'move' && v.board[x.to] >= 0 && pvJobs.length < 400) pvJobs.push([v, d, x]); }
for (const [v, d, x] of pvJobs) Look.preview(v, d, x);
// a few µs each, so many repeats per round and the best of 9 rounds, or timer noise alone moves it past 15%
const look_preview_us = best(9, () => { const t = now(); for (let k = 0; k < 8; k++) for (const [v, d, x] of pvJobs) Look.preview(v, d, x); return (now() - t) / pvJobs.length / 8; });

const res = { legal_us: +legal_us.toFixed(2), apply_us: +apply_us.toFixed(2), games_per_s: Math.round(games_per_s), ai_turn_ms: +ai_turn_ms.toFixed(2), ai_action_us: Math.round(ai_action_us), look_refresh_us: Math.round(look_refresh_us), look_preview_us: +look_preview_us.toFixed(1) };
const higherBetter = { games_per_s: true };
console.log('rules.legal()      ', res.legal_us, 'µs per call (budget', BUDGET.legal_us, 'µs)');
console.log('rules.apply()      ', res.apply_us, 'µs per call, with the legality check and state copy (budget', BUDGET.apply_us, 'µs)');
console.log('random games       ', res.games_per_s, 'per second on one core (budget ≥', BUDGET.games_per_s, ')');
console.log('greedy AI turn     ', res.ai_turn_ms, 'ms per whole turn, no time limit (budget', BUDGET.ai_turn_ms, 'ms); about', res.ai_action_us, 'µs per action');

console.log('board refresh (Look)', res.look_refresh_us, 'µs: view, determinize, legal, scene (budget', BUDGET.look_refresh_us, 'µs)');
console.log('clash preview      ', res.look_preview_us, 'µs each,', pvJobs.length, 'engages (budget', BUDGET.look_preview_us, 'µs)');

let fail = false;
for (const k in BUDGET) if (higherBetter[k] ? res[k] < BUDGET[k] : res[k] > BUDGET[k]) { console.log(`✗ ${k} over budget`); fail = true; }
if (process.argv.includes('--save')) {
  fs.writeFileSync(BASE, JSON.stringify({ ...res, saved: new Date().toISOString().slice(0, 10), node: process.version }, null, 2) + '\n');
  console.log('baseline saved →', path.relative(ROOT, BASE));
} else if (process.argv.includes('--save-new') && fs.existsSync(BASE)) {
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8')), added = Object.keys(res).filter(k => base[k] == null);
  for (const k of added) base[k] = res[k];
  if (added.length) { let key = 'added_' + new Date().toISOString().slice(0, 10); while (base[key] != null) key += '+'; base[key] = added.join(', '); }
  fs.writeFileSync(BASE, JSON.stringify(base, null, 2) + '\n');
  console.log(added.length ? 'added to the baseline: ' + added.join(', ') : 'nothing new to add');
} else if (fs.existsSync(BASE)) {
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  for (const k in res) {
    if (base[k] == null) continue;
    const worse = higherBetter[k] ? base[k] / res[k] - 1 : res[k] / base[k] - 1;
    const tag = worse > TOLERANCE ? '✗' : '✓';
    if (worse > TOLERANCE) fail = true;
    console.log(`${tag} ${k}: ${res[k]} vs baseline ${base[k]} (${worse > 0 ? '+' : ''}${(worse * 100).toFixed(0)}% ${worse > 0 ? 'slower' : 'faster'})`);
  }
} else console.log('no baseline yet: run with --save');
process.exit(fail ? 1 : 0);
