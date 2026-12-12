// Checks every map in MAPS against the rules every standard map follows (PLAN "Map layouts"):
//   1. mirrored by a half turn (A1 ↔ G7), unless tagged 'asym'
//   2. Leader starts (D1, D7) are Open Field, with at least 4 of their 8 Muster ring squares enterable (no Rampart or Mire)
//   3. every square that isn't a Rampart can be reached on foot from both Leaders
//   4. no Mire in a starting Muster ring
//   5. no domain over 40% of the board, and at least a third Open Field
//   6. the board size is BAL.board
// Exits 1 on any failure (the build runs this).   node tools/maps-check.mjs
import { loadGame } from './load.mjs';

export function checkMap(G, id) {
  const { BAL, MAPS, MAP_CHECK, TERRAIN_BY_CH, T_OPEN, T_RAMPART, T_MIRE, NDOMAIN, Rules } = G;
  const m = MAPS[id], n = BAL.board, errs = [];
  if (!m.rows || m.rows.length !== n || m.rows.some(r => r.length !== n)) return [`not ${n}×${n}`];
  const t = new Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const v = TERRAIN_BY_CH[m.rows[n - 1 - r][c]];
    if (v == null) errs.push(`unknown square '${m.rows[n - 1 - r][c]}'`);
    t[r * n + c] = v;
  }
  if (errs.length) return errs;
  const name = sq => Rules.sqName(sq, n);
  if (!(m.tags || []).includes('asym')) for (let sq = 0; sq < n * n; sq++) if (t[sq] !== t[n * n - 1 - sq]) { errs.push(`not mirrored: ${name(sq)} ≠ ${name(n * n - 1 - sq)}`); break; }
  const mid = (n - 1) >> 1, starts = [mid, (n - 1) * n + mid], g = Rules.geo(n);
  for (const s of starts) {
    if (t[s] !== T_OPEN) errs.push(`Leader start ${name(s)} is not Open Field`);
    const open = g.ring[s].filter(q => t[q] !== T_RAMPART && t[q] !== T_MIRE).length;
    if (open < MAP_CHECK.minRingOpen) errs.push(`only ${open} enterable squares round ${name(s)}`);
    if (g.ring[s].some(q => t[q] === T_MIRE)) errs.push(`Mire in the Muster ring of ${name(s)}`);
    // flood fill on foot
    const seen = new Uint8Array(n * n), q = [s]; seen[s] = 1;
    while (q.length) { const x = q.pop(); for (const y of g.orth[x]) if (!seen[y] && t[y] !== T_RAMPART) { seen[y] = 1; q.push(y); } }
    for (let sq = 0; sq < n * n; sq++) if (t[sq] !== T_RAMPART && !seen[sq]) { errs.push(`${name(sq)} can't be reached on foot from ${name(s)}`); break; }
  }
  const count = new Array(10).fill(0);
  for (const v of t) count[v]++;
  for (let d = 0; d < NDOMAIN; d++) if (count[d] > MAP_CHECK.maxDomainShare * n * n) errs.push(`${G.TERRAIN[d].name} covers ${count[d]} of ${n * n} squares`);
  if (count[T_OPEN] < MAP_CHECK.minOpenShare * n * n) errs.push(`only ${count[T_OPEN]} Open Field squares`);
  return errs;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('maps-check.mjs')) {
  const G = loadGame();
  let bad = 0;
  for (const id of Object.keys(G.MAPS)) {
    const errs = checkMap(G, id);
    if (errs.length) { bad++; console.log(`✗ ${id} (${G.MAPS[id].name})\n    ${errs.join('\n    ')}`); }
    else console.log(`✓ ${id} (${G.MAPS[id].name})`);
  }
  console.log(bad ? `${bad} map(s) failed` : `all ${Object.keys(G.MAPS).length} maps pass`);
  process.exit(bad ? 1 : 0);
}
