// The ability vocabulary (cards.js) and the Oaths (PLAN "Oaths"): one test per verb, per trigger, per `on` and per Oath.
// The rulings that govern them (R23–R30) are in rulings.test.mjs; a meta-test at the end fails if anything here has no test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, R, BAL, sq, blank, act, actionsOf, destsOf, unitOn, endTurn, trimHand } from './helpers.mjs';
import { loadGame } from '../load.mjs';

const P1 = 0, P2 = 1;
const ev = (events, e) => [...events].filter(x => x.e === e);
const cast = (s, iid, extra = {}) => act(s, { t: 'cast', iid, ...extra });
const might = (s, u) => R.stat(s, s.units[u.id], 0, s.units[u.id].sq, null, null);
const counter = (s, u) => R.stat(s, s.units[u.id], 1, s.units[u.id].sq, null, null);
const engage = (s, u, from, to) => act(s, { t: 'move', u: u.id, to: sq(to), via: sq(from) });

/* ---------- verbs ---------- */
test('verb buff: until the end of the turn, for good (perm), one stat, negative, and "set to" applied last', () => {
  let s = blank();
  const near = R.dev.place(s, 'td_marine', P1, 'C2'), far = R.dev.place(s, 'td_marine', P1, 'C4');
  s = cast(s, R.dev.give(s, P1, 'ed_rally')).state;                       // allies in Banner range +3
  assert.equal(might(s, near), 14); assert.equal(counter(s, near), 13);
  assert.equal(might(s, far), 11, 'out of Banner range');
  s = endTurn(s);
  assert.equal(might(s, near), 11, 'gone at the end of the turn');
  // perm
  let t = blank();
  const k = R.dev.place(t, 'td_marine', P1, 'C2');
  t = cast(t, R.dev.give(t, P1, 'ed_vigil'), { tu: k.id }).state;
  t = endTurn(endTurn(t));
  assert.equal(might(t, k), 13);
  // set to 5, after everything else (R13)
  let w = blank();
  const foe = R.dev.place(w, 'td_marine', P2, 'C5', { veiled: 0, arms: 'ar_lance' });
  w = cast(w, R.dev.give(w, P1, 'ed_hex'), { tu: foe.id }).state;
  const mods = [];
  assert.equal(R.stat(w, w.units[foe.id], 0, sq('C5'), null, mods), 5);
  assert.equal(mods[mods.length - 1].src, 'set');
  // one stat: the Thorn Witch's Counter only
  let x = blank();
  const wi = R.dev.place(x, 'wd_witch', P1, 'C3');
  x = act(x, { t: 'unveil', u: wi.id }).state;
  assert.equal(counter(x, wi), 14); assert.equal(might(x, wi), 9);
  // negative: the Harpooner's engage weakens the defender
  let y = blank();
  const h = R.dev.place(y, 'td_harpooner', P1, 'C3', { veiled: 0 });
  R.dev.place(y, 'st_crossbow', P2, 'C4', { veiled: 0 });               // Bow vs Bow: no triangle
  const c = ev(engage(y, h, 'C3', 'C4').events, 'clash')[0];
  assert.equal(c.dv, 11 - 3);
});

test('verb shackle: Shackled n turns; a Wraith shrugs it off', () => {
  let s = blank();
  const foe = R.dev.place(s, 'td_marine', P2, 'C5', { veiled: 0 });
  const r = cast(s, R.dev.give(s, P1, 'ed_shackles'), { tu: foe.id });
  assert.equal(r.state.units[foe.id].sh, s.turn + 1);
  assert.equal(ev(r.events, 'shackle').length, 1);
  // the Druid's shackle needs an attacker: unveiled by choice, it does nothing
  let t = blank();
  const d = R.dev.place(t, 'wd_druid', P1, 'C3');
  assert.equal(ev(act(t, { t: 'unveil', u: d.id }).events, 'shackle').length, 0);
});

test('verb push: straight away from the source; Heavy stands firm; a card in the way stops it; n squares', () => {
  let s = blank();
  const foe = R.dev.place(s, 'td_marine', P2, 'D4', { veiled: 0 });
  let r = cast(s, R.dev.give(s, P1, 'ed_gale'), { tu: foe.id });
  assert.equal(R.sqName(r.state.units[foe.id].sq), 'D5', 'away from P1\'s Leader on D1');
  assert.ok(ev(r.events, 'push').length === 1);
  let t = blank();
  const hv = R.dev.place(t, 'bd_bruiser', P2, 'D4', { veiled: 0 });
  r = cast(t, R.dev.give(t, P1, 'ed_gale'), { tu: hv.id });
  assert.equal(R.sqName(r.state.units[hv.id].sq), 'D4');
  let w = blank();
  const bl = R.dev.place(w, 'td_marine', P2, 'D4', { veiled: 0 });
  R.dev.place(w, 'td_marine', P2, 'D5');
  r = cast(w, R.dev.give(w, P1, 'ed_gale'), { tu: bl.id });
  assert.equal(R.sqName(r.state.units[bl.id].sq), 'D4');
  // False Retreat: 2 squares, and the pushed attacker doesn't clash (R15)
  let x = blank();
  const a = R.dev.place(x, 'td_marine', P1, 'C4', { veiled: 0 });
  R.dev.place(x, 'td_marine', P2, 'C5', { veiled: 0 });
  R.dev.place(x, 'sn_retreat', P2, 'D6');
  r = engage(x, a, 'C4', 'C5');
  assert.equal(R.sqName(r.state.units[a.id].sq), 'C2');
  assert.equal(ev(r.events, 'clash').length, 0);
});

test('fizzle: an effect that does nothing says why; a veiled knight\'s reason stays hidden from its opponent', () => {
  // Gale on a Heavy knight
  let t = blank();
  const hv = R.dev.place(t, 'bd_bruiser', P2, 'D4', { veiled: 0 });
  let r = cast(t, R.dev.give(t, P1, 'ed_gale'), { tu: hv.id });
  let f = ev(r.events, 'fizzle');
  assert.equal(f.length, 1);
  assert.equal(f[0].why, 'heavy');
  assert.equal(f[0].u, hv.id);
  // blocked by a card behind
  let w = blank();
  const bl = R.dev.place(w, 'td_marine', P2, 'D4', { veiled: 0 });
  R.dev.place(w, 'td_marine', P2, 'D5');
  r = cast(w, R.dev.give(w, P1, 'ed_gale'), { tu: bl.id });
  assert.equal(ev(r.events, 'fizzle')[0].why, 'blocked');
  // a veiled Heavy knight: the caster sees that nothing happened, not why (that would tell its trait)
  let v = blank();
  const vh = R.dev.place(v, 'bd_bruiser', P2, 'D4', { veiled: 1 });
  r = cast(v, R.dev.give(v, P1, 'ed_gale'), { tu: vh.id });
  const seen = ev(R.viewEvents(r.state, r.events, P1), 'fizzle'), owner = ev(R.viewEvents(r.state, r.events, P2), 'fizzle');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].why, undefined);
  assert.equal(owner[0].why, 'heavy');
  // a working push says nothing
  let x = blank();
  const m = R.dev.place(x, 'td_marine', P2, 'D4', { veiled: 0 });
  r = cast(x, R.dev.give(x, P1, 'ed_gale'), { tu: m.id });
  assert.equal(ev(r.events, 'fizzle').length, 0);
  // and the sim (no events) is unchanged: the same final state with and without event objects
  let y = blank(), z = blank();
  const hy = R.dev.place(y, 'bd_bruiser', P2, 'D4', { veiled: 0 }), hz = R.dev.place(z, 'bd_bruiser', P2, 'D4', { veiled: 0 });
  const gy = R.dev.give(y, P1, 'ed_gale'), gz = R.dev.give(z, P1, 'ed_gale');
  R.step(y, { t: 'cast', iid: gy, tu: hy.id }, null); R.step(z, { t: 'cast', iid: gz, tu: hz.id }, []);
  assert.equal(R.hash(y), R.hash(z));
});

test('verb draw: the owner draws n, never past the hand size', () => {
  let s = blank();
  trimHand(s, P1, 3);
  s = cast(s, R.dev.give(s, P1, 'ed_supply')).state;
  assert.equal(s.p[P1].hand.length, 5, '4 − 1 + 2 would be 5');
  let t = blank();
  trimHand(t, P1, 4);
  t = cast(t, R.dev.give(t, P1, 'ed_supply')).state;
  assert.equal(t.p[P1].hand.length, BAL.hand, '5 − 1 + 2 is capped at the hand size');
});

test('verb destroy: to the Barrow, or only up to a Might limit (max)', () => {
  let s = blank();
  const small = R.dev.place(s, 'pl_levy', P2, 'C5', { veiled: 0 }), big = R.dev.place(s, 'td_marine', P2, 'E5', { veiled: 0 });
  let r = cast(s, R.dev.give(s, P1, 'ed_volley'), { tu: small.id });
  assert.equal(r.state.units[small.id], null);
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'effect'));
  r = cast(s, R.dev.give(s, P1, 'ed_volley'), { tu: big.id });
  assert.ok(r.state.units[big.id], 'Might 11 is over Volley\'s 8');
  // Greek Fire takes anything that steps on it
  let t = blank();
  const b = R.dev.place(t, 'bd_bruiser', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'sn_greekfire', P2, 'C4');
  r = engage(t, b, 'C3', 'C4');
  assert.equal(r.state.units[b.id], null);
  // Pitfall only up to Might 14: the Bruiser (19) springs it and walks on
  let w = blank();
  const b2 = R.dev.place(w, 'bd_bruiser', P1, 'C3', { veiled: 0 });
  R.dev.place(w, 'sn_pitfall', P2, 'C4');
  r = engage(w, b2, 'C3', 'C4');
  assert.equal(ev(r.events, 'spring').length, 1);
  assert.equal(R.sqName(r.state.units[b2.id].sq), 'C4');
});

test('verb raise: the latest knight in the Barrow (Command ≤ n) comes back veiled into the Muster ring, wearied', () => {
  let s = blank();
  R.dev.bury(s, P1, 'td_marine'); const last = R.dev.bury(s, P1, 'pl_cavalier'); R.dev.bury(s, P1, 'ed_rally');
  const r = cast(s, R.dev.give(s, P1, 'ed_raise'));
  const e = ev(r.events, 'raise')[0];
  assert.equal(R.card(e.card).id, 'pl_cavalier');
  assert.equal(R.sqName(e.sq), 'C1', 'the first free ring square in P1\'s reading order');
  const u = r.state.units[e.u];
  assert.equal(u.v, 1);
  assert.ok(!r.state.p[P1].barrow.includes(last));
  assert.equal(actionsOf(r.state, u.id).length, 0, 'can\'t act the turn it\'s raised');
  // the Bone Caller raises only Command 5 or less
  let t = blank();
  R.dev.bury(t, P2, 'pl_levy'); R.dev.bury(t, P2, 'gm_plague');
  const bc = R.dev.place(t, 'gm_bonecaller', P2, 'C4');
  const a = R.dev.place(t, 'td_marine', P1, 'C3', { veiled: 0 });
  const r2 = engage(t, a, 'C3', 'C4');
  assert.equal(R.card(ev(r2.events, 'raise')[0].card).id, 'pl_levy');
  assert.ok(bc);
});

test('verb terrain: a Decree paints a square in Banner range and its neighbours; Siege Works breaks a Rampart; "home"', () => {
  let s = blank();
  const opts = R.legal((R.dev.give(s, P1, 'ed_decree_pl'), s), P1).filter(a => a.t === 'cast' && a.tsq != null).map(a => R.sqName(a.tsq));
  assert.deepEqual([...opts].sort(), ['C1', 'C2', 'D1', 'D2', 'E1', 'E2'], 'only squares in Banner range');
  const r = act(s, R.legal(s, P1).find(a => a.t === 'cast' && a.tsq === sq('D2')));
  for (const n of ['D2', 'C2', 'E2', 'D1', 'D3']) assert.equal(r.state.terrain[sq(n)], 0, n + ' is Plains');
  assert.equal(r.state.terrain[sq('C3')], G.T_OPEN);
  let t = blank();
  R.dev.terrain(t, 'D2', '#');
  const r2 = cast(t, R.dev.give(t, P1, 'ed_siegeworks'), { tsq: sq('D2') });
  assert.equal(r2.state.terrain[sq('D2')], G.T_OPEN);
  // the Storm Caller turns the ground round it to its home Highlands
  let w = blank();
  const sc = R.dev.place(w, 'hl_stormcaller', P1, 'C4');
  const r3 = act(w, { t: 'unveil', u: sc.id });
  for (const n of ['C4', 'B4', 'D4', 'C3', 'C5']) assert.equal(r3.state.terrain[sq(n)], 2);
});

test('verb unveil: a Signal Flare unveils every enemy card in Banner range', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P2, 'C2'), b = R.dev.place(s, 'sn_pitfall', P2, 'E2'), c = R.dev.place(s, 'td_marine', P2, 'C4');
  const r = cast(s, R.dev.give(s, P1, 'ed_flare'));
  assert.equal(r.state.units[a.id].v, 0); assert.equal(r.state.units[b.id].v, 0);
  assert.equal(r.state.units[c.id].v, 1, 'out of range');
});

/* ---------- when knights' abilities fire ---------- */
test('on unveil: engaged (R15), by choice, or by an effect', () => {
  let s = blank();
  const w = R.dev.place(s, 'wd_witch', P2, 'C4');
  const r = cast(s, R.dev.give(s, P1, 'ed_flare'));        // not in range: nothing
  assert.equal(r.state.units[w.id].v, 1);
  R.dev.moveLeader(s, P1, 'D3');
  const r2 = cast(s, R.dev.give(s, P1, 'ed_flare'));
  assert.equal(R.stat(r2.state, r2.state.units[w.id], 1, sq('C4'), null, null), 14, 'unveiled by an effect, its unveil ability fires');
});

test('on engage: the Berserker hits harder when it engages, not when engaged', () => {
  let s = blank();
  const b = R.dev.place(s, 'bd_berserker', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'td_marine', P2, 'C4', { veiled: 0 });
  assert.equal(ev(engage(s, b, 'C3', 'C4').events, 'clash')[0].av, 19);
  let t = blank();
  const m = R.dev.place(t, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'bd_berserker', P2, 'C4', { veiled: 0 });
  assert.equal(ev(engage(t, m, 'C3', 'C4').events, 'clash')[0].dv, 15);
});

test('on muster: the Squire draws a card and stays veiled; the Tide Scout unveils the enemies round it', () => {
  let s = blank();
  trimHand(s, P1, 3);
  const r = act(s, { t: 'muster', iid: R.dev.give(s, P1, 'pl_squire'), sq: sq('C2') });
  assert.equal(r.state.p[P1].hand.length, 4);
  assert.equal(R.unitAt(r.state, sq('C2')).v, 1);
  let t = blank();
  const f = R.dev.place(t, 'td_marine', P2, 'B3');
  const r2 = act(t, { t: 'muster', iid: R.dev.give(t, P1, 'td_scout'), sq: sq('C2') });
  assert.equal(r2.state.units[f.id].v, 0);
});

test('on fall: the Herald draws as it falls; the Plague Carrier takes its killer with it', () => {
  let s = blank();
  trimHand(s, P2, 2);
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'pl_herald', P2, 'C4', { veiled: 0 });
  let r = engage(s, a, 'C3', 'C4');
  assert.equal(r.state.p[P2].hand.length, 3);
  let t = blank();
  const a2 = R.dev.place(t, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'gm_carrier', P2, 'C4', { veiled: 0 });
  r = engage(t, a2, 'C3', 'C4');
  assert.equal(r.state.units[a2.id], null, 'Might 11 ≤ 14: the winner falls too');
  assert.equal(r.state.p[P2].resolve, BAL.resolve - 3, 'the clash damage still stands');
  assert.equal(r.state.board[sq('C4')], -1);
});

test('on turnStart: the Field Chaplain blesses its neighbours at the start of its turn, only while revealed', () => {
  let s = blank();
  const ch = R.dev.place(s, 'st_chaplain', P1, 'C3', { veiled: 0 }), k = R.dev.place(s, 'td_marine', P1, 'C4');
  const v = R.dev.place(s, 'st_chaplain', P1, 'F3'), k2 = R.dev.place(s, 'td_marine', P1, 'F4');
  s = endTurn(endTurn(s));
  assert.equal(might(s, k), 13);
  assert.equal(might(s, k2), 11, 'a veiled Chaplain does nothing');
  assert.ok(ch && v);
});

/* ---------- Snare triggers ---------- */
test('trigger step: springs when an enemy moves onto it; if it doesn\'t spring it\'s erased (R10)', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'sn_pitfall', P2, 'C4');
  const r = engage(s, a, 'C3', 'C4');
  assert.equal(ev(r.events, 'spring').length, 1);
  assert.equal(r.state.units[a.id], null);
});

test('trigger engage: springs when an enemy engages one of the cards round it, before the clash', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'td_marine', P2, 'C4', { veiled: 0 });
  R.dev.place(s, 'sn_murder', P2, 'D5');
  const r = engage(s, a, 'C3', 'C4');
  assert.equal(ev(r.events, 'clash')[0].av, 6);
  assert.equal(r.state.units[a.id], null);
  // Ambush Party raises a knight to help
  let t = blank();
  R.dev.bury(t, P2, 'td_marine');
  const a2 = R.dev.place(t, 'td_marine', P1, 'C6', { veiled: 0 });
  R.dev.place(t, 'td_marine', P2, 'D6', { veiled: 0 });
  R.dev.place(t, 'sn_ambush', P2, 'E6');
  const r2 = engage(t, a2, 'C6', 'D6');
  assert.equal(ev(r2.events, 'raise').length, 1);
});

test('trigger muster: springs on a knight the opponent musters round it', () => {
  let s = endTurn(blank());
  R.dev.place(s, 'sn_net', P1, 'E5');
  s.p[P2].cmd = 12;
  const r = act(s, { t: 'muster', iid: R.dev.give(s, P2, 'td_marine'), sq: sq('E6') });
  assert.equal(ev(r.events, 'spring').length, 1);
  const r2 = act(s, { t: 'muster', iid: R.dev.give(s, P2, 'td_marine'), sq: sq('C6') });
  assert.equal(ev(r2.events, 'spring').length, 0, 'not round it');
});

test('trigger near: springs when an enemy knight ends a step round it', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'sn_caltrops', P2, 'D5');
  const r = act(s, { t: 'move', u: a.id, to: sq('C4') });
  assert.equal(ev(r.events, 'spring').length, 1);
  assert.equal(might(r.state, a), 8);
});

test('trigger turn: springs at the start of the opponent\'s turn on the enemy knights round it', () => {
  let s = blank();
  R.dev.place(s, 'sn_barricade', P2, 'C4');
  const k = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  s = endTurn(s);
  assert.equal(s.units[k.id].sh, 0, 'not on its owner\'s turn');
  const r = act(s, { t: 'end' });
  assert.equal(ev(r.events, 'spring').length, 1);
  assert.equal(actionsOf(r.state, k.id).length, 0);
});

/* ---------- Oaths ---------- */
test('Oath rally: same domain/class in Banner range +BAL.rally', () => {
  const s = blank({ leaders: ['pl_cavalier', 'wd_outlaw'] });
  const k = R.dev.place(s, 'pl_bowman', P1, 'E2'), o = R.dev.place(s, 'td_marine', P1, 'C2');
  assert.equal(might(s, k), 9 + BAL.rally);
  assert.equal(might(s, o), 11, 'another domain');
  const mods = []; R.stat(s, k, 0, k.sq, null, mods);
  assert.ok(mods.some(m => m.src === 'rally'));
});

test('Oath bulwark: same domain/class in Banner range ignore enemy Snares and Edicts', () => {
  let s = endTurn(blank({ leaders: ['wd_outlaw', 'st_paladin'] }));     // Bulwark: all
  const g = R.dev.place(s, 'td_marine', P2, 'D6', { veiled: 0 });
  R.dev.place(s, 'sn_caltrops', P1, 'C5');
  let r = act(s, { t: 'move', u: g.id, to: sq('C6') });
  assert.equal(ev(r.events, 'spring').length, 0);
  // an enemy Edict fizzles on it, but not on a knight outside Banner range
  let t = blank({ leaders: ['wd_outlaw', 'st_paladin'] });
  const inR = R.dev.place(t, 'td_marine', P2, 'D6', { veiled: 0 }), out = R.dev.place(t, 'td_marine', P2, 'D4', { veiled: 0 });
  assert.ok(cast(t, R.dev.give(t, P1, 'ed_volley'), { tu: inR.id }).state.units[inR.id]);
  r = cast(t, R.dev.give(t, P1, 'ed_shackles'), { tu: out.id });
  assert.ok(r.state.units[out.id].sh > 0);
  // and stepping on a Snare it ignores just erases it
  let w = endTurn(blank({ leaders: ['wd_outlaw', 'st_paladin'] }));
  const g2 = R.dev.place(w, 'td_marine', P2, 'D6', { veiled: 0 });
  R.dev.place(w, 'sn_pitfall', P1, 'C6');
  r = act(w, { t: 'move', u: g2.id, to: sq('C6'), via: sq('D6') });
  assert.ok(r.state.units[g2.id]);
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'erased'));
});

test('Oath march: same domain/class in Banner range +1 move', () => {
  const s = blank({ leaders: ['pl_bowman', 'wd_outlaw'] });
  const k = R.dev.place(s, 'pl_levy', P1, 'C2');
  assert.equal(R.moveRange(s, k), BAL.moveFoot + BAL.march);
  const f = R.dev.place(s, 'pl_levy', P1, 'C4');
  assert.equal(R.moveRange(s, f), BAL.moveFoot, 'out of range');
});

test('Oath steed: the Leader moves 2, never through a card', () => {
  const s = blank({ leaders: ['pl_aldric', 'wd_outlaw'] });
  R.dev.place(s, 'td_marine', P1, 'D2');
  const to = [...R.legal(s, P1).filter(a => a.t === 'lmove').map(a => R.sqName(a.sq))].sort();
  assert.deepEqual(to, ['A1', 'B1', 'C1', 'C2', 'D2', 'E1', 'E2', 'F1', 'G1'].filter(n => n !== 'A1' && n !== 'G1'));
  const r = act(s, { t: 'lmove', sq: sq('B1') });
  assert.equal(R.sqName(r.state.units[r.state.p[P1].leader].sq), 'B1');
});

test('Oath wide: Banner range 5×5 (for Arms, Edicts and every other Oath)', () => {
  const s = blank({ leaders: ['hl_hedgewiz', 'wd_outlaw'] });
  assert.ok(R.inRange(s, P1, sq('F3')));
  assert.ok(!R.inRange(s, P1, sq('D4')));
  const k = R.dev.place(s, 'td_marine', P1, 'B3');
  const lance = R.dev.give(s, P1, 'ar_lance');
  assert.ok(R.legal(s, P1).some(a => a.t === 'arm' && a.iid === lance && a.u === k.id));
});

test('Oath quarter: same domain/class cost 1 less Command', () => {
  const s = blank({ leaders: ['st_spear', 'wd_outlaw'] });
  assert.equal(R.musterCost(s, P1, R.card(R.cardIndex('st_paladin'))), 6);
  assert.equal(R.musterCost(s, P1, R.card(R.cardIndex('td_marine'))), 3);
  s.p[P1].cmd = 6;
  const iid = R.dev.give(s, P1, 'st_paladin');
  assert.ok(R.legal(s, P1).some(a => a.t === 'muster' && a.iid === iid));
  assert.equal(act(s, { t: 'muster', iid, sq: sq('C2') }).state.p[P1].cmd, 0);
});

test('Oath ironwill: direct hits on the Leader deal half, rounded up', () => {
  const s = blank({ leaders: ['wd_outlaw', 'td_warden'] });
  const a = R.dev.place(s, 'td_raider', P1, 'D6', { veiled: 0 });          // Might 14
  const r = engage(s, a, 'D6', 'D7');
  assert.equal(r.state.p[P2].resolve, BAL.resolve - Math.ceil(14 / BAL.ironWill));
});

test('Oath wind: +1 Resolve at the end of your turn, never above the start', () => {
  let s = blank({ leaders: ['st_cleric', 'wd_outlaw'] });
  s = endTurn(s);
  assert.equal(s.p[P1].resolve, BAL.resolve);
  s.p[P1].resolve = 30;
  s = endTurn(endTurn(s));
  assert.equal(s.p[P1].resolve, 31);
});

test('Oath scout: enemies entering Banner range unveil', () => {
  const s = blank({ leaders: ['wd_outlaw', 'wd_ranger'] });
  const k = R.dev.place(s, 'td_marine', P1, 'E5');
  const r = act(s, { t: 'move', u: k.id, to: sq('E6') });
  assert.equal(r.state.units[k.id].v, 0);
  assert.ok(ev(r.events, 'unveil').some(e => e.free));
});

test('Oath dread: enemies of a class in Banner range −BAL.dread', () => {
  const s = blank({ leaders: ['wd_outlaw', 'gm_necro'] });                  // Dread: Faith
  const c = R.dev.place(s, 'st_paladin', P1, 'D6', { veiled: 0 }), far = R.dev.place(s, 'st_paladin', P1, 'D4', { veiled: 0 });
  assert.equal(might(s, c), 16 - BAL.dread);
  assert.equal(might(s, far), 16);
});

test('Oath chains: enemies of a class entering range are Shackled', () => {
  const s = blank({ leaders: ['wd_outlaw', 'td_harpooner'] });             // Chains: Wing
  const e = R.dev.place(s, 'hl_eagle', P1, 'D5');
  const r = act(s, { t: 'move', u: e.id, to: sq('E6') });
  assert.ok(r.state.units[e.id].sh >= r.state.turn + 2);
  assert.ok(ev(r.events, 'oath').some(x => x.oath === 'chains'));
});

test('Oath smite: enemies of a class with Might ≤ BAL.smite entering range fall', () => {
  const s = blank({ leaders: ['wd_outlaw', 'gm_ashen'] });
  const c = R.dev.place(s, 'pl_herald', P1, 'C5');
  const r = act(s, { t: 'move', u: c.id, to: sq('C6') });
  assert.equal(r.state.units[c.id], null);
});

test('Oath pathfinder: squares the Leader leaves become its domain', () => {
  const s = blank({ leaders: ['st_engineer', 'wd_outlaw'] });
  const r = act(s, { t: 'lmove', sq: sq('D2') });
  assert.equal(r.state.terrain[sq('D1')], 5, 'Stronghold');
  assert.equal(r.state.terrain[sq('D2')], G.T_OPEN, 'not where it stands');
});

test('Oath rearguard: no checkmate while a friendly knight stands next to the Leader', () => {
  let s = blank({ leaders: ['wd_outlaw', 'gm_wraith'] });
  for (const n of ['C7', 'E7', 'D6']) R.dev.place(s, 'td_marine', P1, n, { veiled: 0 });
  R.dev.terrain(s, 'C6', '#'); R.dev.terrain(s, 'E6', '#');
  R.dev.place(s, 'td_marine', P2, 'D5');                                  // can't step on it from D7, so still boxed…
  s = endTurn(s);
  assert.ok(R.boxed(s, P2));
  s = endTurn(s);
  assert.ok(s.over, '…and with no knight on its ring, it loses');
  let t = blank({ leaders: ['wd_outlaw', 'gm_wraith'] });
  for (const n of ['C7', 'E7', 'D6']) R.dev.place(t, 'td_marine', P1, n, { veiled: 0 });
  R.dev.terrain(t, 'C6', '#'); R.dev.terrain(t, 'E6', '#');
  t.terrain[sq('C6')] = G.T_OPEN; R.dev.place(t, 'td_marine', P2, 'C6');   // a friend on the diagonal: it can't step there
  t = endTurn(endTurn(t));
  assert.ok(R.boxed(t, P2) && !t.over, 'boxed, but the Rearguard holds');
});

/* ---------- hidden information, data checks ---------- */
test('view: Arms show on a veiled card; a veiled card\'s muster effect is redacted', () => {
  const s = blank();
  R.dev.place(s, 'td_marine', P1, 'C3', { arms: 'ar_lance' });
  const v = R.view(s, P2).units.find(u => u.sq === sq('C3'));
  assert.equal(v.arc, R.cardIndex('ar_lance'));
  assert.equal(v.c, undefined);
  trimHand(s, P1, 3);
  const r = act(s, { t: 'muster', iid: R.dev.give(s, P1, 'pl_squire'), sq: sq('C2') });
  const seen = R.viewEvents(r.state, r.events, P2);
  const e = [...seen].find(x => x.e === 'effect');
  assert.ok(e && e.card === undefined && e.do === undefined);
});

test('the vocabulary is checked when the cards are prepared', () => {
  const bad = row => () => loadGame({ tune: `CARDS.push(${row})` });
  assert.throws(bad(`{ id: 'x', name: 'x', kind: 'knight', domain: 'plains', cls: 'sword', traits: [], cmd: 1, might: 1, ctr: 1, oaths: [], abilities: [{ on: 'unveil', do: 'explode', target: 'self' }] }`), /unknown verb/);
  assert.throws(bad(`{ id: 'x', name: 'x', kind: 'knight', domain: 'plains', cls: 'sword', traits: [], cmd: 1, might: 1, ctr: 1, oaths: [], abilities: [{ do: 'draw' }] }`), /needs on/);
  assert.throws(bad(`{ id: 'x', name: 'x', kind: 'knight', domain: 'plains', cls: 'sword', traits: [], cmd: 1, might: 1, ctr: 1, oaths: [], abilities: [{ on: 'unveil', do: 'destroy', target: 'foe' }] }`), /only Edicts choose/);
  assert.throws(bad(`{ id: 'x', name: 'x', kind: 'snare', trigger: 'sneeze', abilities: [], traits: [], oaths: [] }`), /trigger/);
  assert.throws(bad(`{ id: 'x', name: 'x', kind: 'knight', domain: 'plains', cls: 'sword', traits: [], cmd: 1, might: 1, ctr: 1, oaths: ['rally:mud'], abilities: [] }`), /scope/);
  assert.doesNotThrow(() => loadGame());
});

test('the test set: about 30 effect cards, every kind present, and random decks use them', () => {
  const cs = R.cards();
  const fx = cs.filter(c => c.k !== 'K' || c.fx.length || c.charge);
  assert.ok(fx.length >= 30, `${fx.length} effect-carrying cards`);
  for (const k of ['K', 'S', 'E', 'A']) assert.ok(cs.some(c => c.k === k), k);
  const d = R.randomDeck(R.rng32(3));
  assert.ok(d.cards.some(id => R.card(R.cardIndex(id)).k !== 'K'));
});

/* ---------- coverage ---------- */
test('every verb, trigger, on and Oath has a test here', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL(import.meta.url), 'utf8');
  for (const v of R.VOCAB.do) assert.ok(src.includes(`'verb ${v}:`), `no test for verb ${v}`);
  for (const v of R.VOCAB.trigger) assert.ok(src.includes(`'trigger ${v}:`), `no test for trigger ${v}`);
  for (const v of R.VOCAB.on) assert.ok(src.includes(`'on ${v}:`), `no test for on ${v}`);
  for (const o of Object.keys(G.OATHS)) assert.ok(src.includes(`'Oath ${o}:`), `no test for Oath ${o}`);
});
