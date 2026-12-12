// Performance bench (PLAN "Performance and optimization"). Times the rules engine (AI turns, board build and
// card rendering join as those packages land), compares with tools/bench-baseline.json and fails if anything is
// more than 15% slower, or over its budget.
//   node tools/bench.mjs           run and compare
//   node tools/bench.mjs --save    run and write the baseline (a deliberate step: say so in the commit)
// Each figure is the best of several rounds, so a busy machine reads slow less often.
import fs from 'node:fs';
import path from 'node:path';
import { loadGame, ROOT } from './load.mjs';

const BASE = path.join(ROOT, 'tools', 'bench-baseline.json');
const TOLERANCE = 0.15;
// budgets: lower is better for µs, higher for games/s
const BUDGET = { legal_us: 1000, apply_us: 1000, games_per_s: 100 };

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

const res = { legal_us: +legal_us.toFixed(2), apply_us: +apply_us.toFixed(2), games_per_s: Math.round(games_per_s) };
const higherBetter = { games_per_s: true };
console.log('rules.legal()      ', res.legal_us, 'µs per call (budget', BUDGET.legal_us, 'µs)');
console.log('rules.apply()      ', res.apply_us, 'µs per call, with the legality check and state copy (budget', BUDGET.apply_us, 'µs)');
console.log('random games       ', res.games_per_s, 'per second on one core (budget ≥', BUDGET.games_per_s, ')');

let fail = false;
for (const k in BUDGET) if (higherBetter[k] ? res[k] < BUDGET[k] : res[k] > BUDGET[k]) { console.log(`✗ ${k} over budget`); fail = true; }
if (process.argv.includes('--save')) {
  fs.writeFileSync(BASE, JSON.stringify({ ...res, saved: new Date().toISOString().slice(0, 10), node: process.version }, null, 2) + '\n');
  console.log('baseline saved →', path.relative(ROOT, BASE));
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
