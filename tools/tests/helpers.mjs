// Shared set-up for the rules tests: a fresh copy of the game per file, and blank boards to build positions on.
import { loadGame } from '../load.mjs';

export const G = loadGame();
export const R = G.Rules;
export const { BAL } = G;
export const sq = name => R.sqOf(name);

// A match on an all-Open-Field board with only the two Leaders (D1, D7). Player 1 (index 0) goes first.
export function blank(opts = {}) {
  const cfg = R.testConfig(opts.seed || 1, { map: 'open', first: 0 });
  const s = R.newMatch(cfg, opts.seed || 1);
  R.dev.fillTerrain(s, '.');
  return s;
}
// apply with the legality check, returning the new state and its events
export function act(s, a) { return R.apply(s, a); }
export const actionsOf = (s, uid) => R.legal(s, s.active).filter(a => a.u === uid);
export const destsOf = (s, uid) => [...actionsOf(s, uid).filter(a => a.t === 'move' && a.via == null).map(a => R.sqName(a.to))].sort();
export const engagesOf = (s, uid) => [...actionsOf(s, uid).filter(a => a.t === 'move' && a.via != null).map(a => `${R.sqName(a.via)}>${R.sqName(a.to)}`)].sort();
export const unitOn = (s, name) => R.unitAt(s, sq(name));
export const endTurn = s => act(s, { t: 'end' }).state;
