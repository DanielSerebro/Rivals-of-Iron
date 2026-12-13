// Shared set-up for the rules tests: a fresh copy of the game per file, and blank boards to build positions on.
import { loadGame } from '../load.mjs';

export const G = loadGame();
export const R = G.Rules;
export const { BAL } = G;
export const sq = name => R.sqOf(name);

// A match on an all-Open-Field board with only the two Leaders (D1, D7). Player 1 (index 0) goes first.
// Both Leaders are an Oath-free knight unless opts.leaders = [P1 card, P2 card] says otherwise.
export function blank(opts = {}) {
  const cfg = R.testConfig(opts.seed || 1, { map: 'open', first: 0 });
  const s = R.newMatch(cfg, opts.seed || 1);
  R.dev.fillTerrain(s, '.');
  const [l1, l2] = opts.leaders || ['wd_outlaw', 'wd_outlaw'];
  R.dev.setLeader(s, 0, l1); R.dev.setLeader(s, 1, l2);
  return s;
}
// trims the hand to k cards, the rest to the bottom of the deck (so draws aren't capped by a full hand)
export function trimHand(s, p, k) { const P = s.p[p]; while (P.hand.length > k) P.deck.unshift(P.hand.pop()); }
// apply with the legality check, returning the new state and its events
export function act(s, a) { return R.apply(s, a); }
// the actions a card on the board can take itself (an 'arm' action's u is its target, not its actor)
export const actionsOf = (s, uid) => R.legal(s, s.active).filter(a => a.u === uid && a.t !== 'arm');
export const destsOf = (s, uid) => [...actionsOf(s, uid).filter(a => a.t === 'move' && a.via == null && !a.up).map(a => R.sqName(a.to))].sort();
export const engagesOf = (s, uid) => [...actionsOf(s, uid).filter(a => a.t === 'move' && a.via != null).map(a => `${R.sqName(a.via)}>${R.sqName(a.to)}`)].sort();
export const unitOn = (s, name) => R.unitAt(s, sq(name));
export const endTurn = s => act(s, { t: 'end' }).state;
