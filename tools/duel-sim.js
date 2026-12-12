// Headless duels: the real rules engine, played by random players for now (the greedy and Squire/Knight/Warlord
// AIs arrive in WP3 and WP9). Like Spillover's balance sim.
//
//   node tools/duel-sim.js 10000                 random vs random, random decks and maps
//   MAP=vale node tools/duel-sim.js 2000         one map
//   RESOLVE=40,60,80 node tools/duel-sim.js 2000 sweep starting Resolve, one report per value
//   TUNE="BAL.triangle=4" node tools/duel-sim.js 2000
//   CHECK=1 node tools/duel-sim.js 1000          check every invariant after every action (slower)
//   SEED=7 node tools/duel-sim.js 500            a different batch
//   REPLAY=bad-game.json node tools/duel-sim.js  replay one game ({ cfg, seed, actions }) with a turn log
//
// Reports: games/s, first-player win rate, average turns, how games ended.
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

(async () => {
  const { loadGame } = await import(pathToFileURL(path.join(__dirname, 'load.mjs')).href);
  const env = process.env;
  const games = +process.argv[2] || 200;

  if (env.REPLAY) {
    const G = loadGame({ tune: env.TUNE }), R = G.Rules;
    const r = JSON.parse(fs.readFileSync(env.REPLAY, 'utf8'));
    let s = R.newMatch(r.cfg, r.seed);
    for (const a of r.actions) {
      const { state, events } = R.apply(s, a);
      for (const e of events) if (['clash', 'fall', 'damage', 'turn', 'over', 'check'].includes(e.e)) console.log(`t${s.turn} p${s.active + 1}`, JSON.stringify(e));
      s = state;
    }
    console.log('final', R.hash(s), s.over ? `winner ${s.winner} (${s.reason})` : 'not over');
    return;
  }

  const sweeps = env.RESOLVE ? env.RESOLVE.split(',').map(Number) : [null];
  for (const resolve of sweeps) {
    const tune = [env.TUNE, resolve ? `BAL.resolve=${resolve}` : ''].filter(Boolean).join(';');
    const G = loadGame({ tune }), R = G.Rules;
    const seed0 = +(env.SEED || 1) * 100000;
    let firstWins = 0, decided = 0, turns = 0;
    const reasons = {}, winners = [0, 0, 0];
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < games; i++) {
      const cfg = R.testConfig(seed0 + i, env.MAP ? { map: env.MAP } : {});
      const s = R.randomGame(cfg, seed0 + i, { check: !!env.CHECK });
      turns += s.turn;
      reasons[s.reason] = (reasons[s.reason] || 0) + 1;
      winners[s.winner]++;
      if (s.winner < 2) { decided++; if (s.winner === s.first) firstWins++; }
    }
    const secs = Number(process.hrtime.bigint() - t0) / 1e9;
    const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '-';
    console.log([
      `${games} random games${resolve ? ` (Resolve ${resolve})` : ''}${env.MAP ? ` on ${env.MAP}` : ''}: ${(games / secs).toFixed(0)} games/s`,
      `first player wins ${pct(firstWins, decided)} of decided games`,
      `avg ${(turns / games).toFixed(1)} turns`,
      `ended by ${Object.entries(reasons).map(([k, v]) => `${k} ${pct(v, games)}`).join(', ')}`,
      `draws ${pct(winners[2], games)}`,
    ].join(' | '));
  }
})().catch(e => { console.error(e); process.exit(1); });
