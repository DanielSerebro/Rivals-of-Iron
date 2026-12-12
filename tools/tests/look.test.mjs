// The board and HUD (WP4) draw only what js/look.js returns, and look.js reads only Rules.view. These tests prove
// nothing hidden leaks: scramble every hidden part of a match (veiled enemy cards and stances, the opponent's hand,
// both decks) and every Look output must stay exactly the same. Also: the UI's legal actions (worked out from the
// view) are exactly the engine's, and the drawing files never touch the real state.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { G, R, BAL, blank, sq } from './helpers.mjs';
import { ROOT } from '../load.mjs';

const { Look, AI } = G;
const J = x => JSON.stringify(x);

// mid-game positions from random play (both players to move at some point)
function positions(count, seed0 = 7000) {
  const out = [];
  for (let g = 0; out.length < count; g++) {
    const s = R.newMatch(R.testConfig(seed0 + g), seed0 + g), rnd = R.rng32(seed0 + g + 3);
    for (let k = 0; k < 300 && !s.over; k++) {
      const L = R.legal(s, s.active);
      R.step(s, L[(rnd() * L.length) | 0], null);
      if (k % 25 === 24 && !s.over) out.push(R.clone(s));
    }
  }
  return out;
}
// everything Look shows player p, as one string
function shown(s, p) {
  const v = R.view(s, p), d = Look.det(v), acts = Look.legal(v, d);
  const parts = [Look.scene(v, d, acts)];
  for (const a of acts) if (a.t === 'move' && a.via != null) parts.push(Look.preview(v, d, a));
  for (const u of v.units) if (u.o === p) parts.push(Look.targets(v, acts, { kind: 'unit', u: u.id }));
  for (const h of v.p[p].hand) parts.push(Look.targets(v, acts, { kind: 'hand', iid: h.iid }));
  // Maps don't stringify: spread them
  return J(parts, (k, x) => x instanceof Map || (x && x.constructor && x.constructor.name === 'Map') ? [...x] : x && x.constructor && x.constructor.name === 'Set' ? [...x] : x);
}
// change every hidden thing player p can't see
function scramble(s, p, rnd) {
  const t = R.clone(s), q = 1 - p, cards = R.cards(), knights = cards.filter(c => c.k === 'K' && !c.legend).map(c => c.i);
  for (const u of t.units) {
    if (!u || u.o !== q || !u.v) continue;
    u.c = knights[(rnd() * knights.length) | 0]; u.k = 'K'; u.st = rnd() < 0.5 ? 1 : 0; u.bm = 3; u.mt = 0; u.a = 1;
  }
  t.cards = t.cards.slice();
  for (const iid of t.p[q].hand) t.cards[iid] = knights[(rnd() * knights.length) | 0];
  t.p[q].deck.reverse(); t.p[p].deck.reverse();
  for (const iid of t.p[p].deck) t.cards[iid] = knights[(rnd() * knights.length) | 0];
  t.rng = (t.rng + 12345) | 0;
  return t;
}

test('look: nothing hidden reaches the board, the HUD or the clash preview', () => {
  const rnd = R.rng32(99);
  let checked = 0, veiled = 0, control = 0;
  for (const s of positions(120)) {
    for (const p of [0, 1]) {
      const t = scramble(s, p, rnd), a = shown(s, p), b = shown(t, p);
      assert.equal(a, b, `turn ${s.turn}: player ${p + 1} sees a difference when only hidden things changed`);
      if (shown(s, 1 - p) !== shown(t, 1 - p)) control++;      // the owner of those cards does see the change
      checked++;
    }
    for (const u of R.view(s, s.active).units) if (u.v && u.o !== s.active) veiled++;
  }
  assert.ok(checked >= 240 && veiled > 50, `enough positions with veiled enemy cards (${veiled})`);
  assert.ok(control > checked / 2, `the scramble changes what the cards' owner sees (${control} of ${checked})`);
});

test('look: a veiled enemy card shows no card, kind or stance', () => {
  for (const s of positions(40, 8100)) {
    for (const p of [0, 1]) {
      const sc = Look.scene(R.view(s, p));
      for (const u of sc.units) if (u.o !== p && u.v) {
        assert.equal(u.c, -1); assert.equal(u.k, '?'); assert.equal(u.st, -1); assert.equal(u.m, -1); assert.equal(u.sh, false);
      }
    }
  }
});

test('look: the legal actions worked out from the view are exactly the engine\'s', () => {
  for (const s of positions(150, 9000)) {
    const p = s.active, v = R.view(s, p);
    assert.equal(J(Look.legal(v)), J(R.legal(s, p)), `turn ${s.turn}`);
  }
});

test('look: the clash preview matches what the engine then does', () => {
  // a revealed defender: the preview's numbers are the clash's
  const s = blank();
  const a = R.dev.place(s, 'pl_cavalier', 0, 'C3', { veiled: 0 });
  R.dev.place(s, 'wd_ranger', 1, 'C4', { veiled: 0 });
  const v = R.view(s, 0), act = R.legal(s, 0).find(x => x.u === a.id && x.via != null);
  const pv = Look.preview(v, null, act), { events } = R.apply(s, act), cl = events.find(e => e.e === 'clash');
  assert.equal(pv.av, cl.av); assert.equal(pv.dv, cl.dv); assert.equal(pv.outcome, 'win');
  assert.equal(pv.dmg[1], cl.av - cl.dv);
  assert.ok(pv.amods.length >= 2, 'the breakdown includes the triangle');
  // a veiled defender: unknown, with only the attacker's side
  const s2 = blank();
  const a2 = R.dev.place(s2, 'pl_cavalier', 0, 'C3', { veiled: 0 });
  R.dev.place(s2, 'wd_ranger', 1, 'C4', { veiled: 1, stance: 1 });
  const act2 = R.legal(s2, 0).find(x => x.u === a2.id && x.via != null), pv2 = Look.preview(R.view(s2, 0), null, act2);
  assert.equal(pv2.hidden, true); assert.equal(pv2.dv, undefined); assert.equal(pv2.av, 18);
  // a Leader: a direct hit for the attacker's Might
  const s3 = blank();
  const a3 = R.dev.place(s3, 'bd_merc', 0, 'D6', { veiled: 0 });
  const act3 = R.legal(s3, 0).find(x => x.u === a3.id && x.to === sq('D7'));
  const pv3 = Look.preview(R.view(s3, 0), null, act3);
  assert.equal(pv3.outcome, 'hit'); assert.equal(pv3.dmg[1], 12);
});

test('look: the drawing files never reach the real match state', () => {
  // board.js and hud.js draw from Look's output; only play.js holds the real state (Play.truth)
  for (const f of ['board.js', 'hud.js', 'look.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    for (const bad of ['truth', 'Rules.apply', 'Rules.newMatch', 'Rules.step(s', 'AI.player']) assert.ok(!src.includes(bad), `${f} mentions ${bad}`);
  }
  const play = fs.readFileSync(path.join(ROOT, 'js', 'play.js'), 'utf8');
  // every call that hands the board or HUD something passes a view-derived object, never the real state
  assert.ok(!/(Board|HUD)\.\w+\([^)]*truth/.test(play), 'play.js passes the real state to the board or HUD');
});
