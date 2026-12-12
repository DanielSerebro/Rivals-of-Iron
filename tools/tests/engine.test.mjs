// The engine contract (PLAN "Architecture"): deterministic, pure apply, legal-only, replays reach the same hash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { R, BAL, blank } from './helpers.mjs';

test('same seed and actions give the same game', () => {
  const a = R.randomGame(R.testConfig(5), 5, { log: true }), b = R.randomGame(R.testConfig(5), 5, { log: true });
  assert.equal(R.hash(a), R.hash(b));
  assert.notEqual(R.hash(a), R.hash(R.randomGame(R.testConfig(6), 6)));
});

test('a replay (seed + config + actions) reaches the same final state hash', () => {
  for (const seed of [1, 2, 3]) {
    const cfg = R.testConfig(seed), g = R.randomGame(cfg, seed, { log: true }), log = g.log;
    delete g.log;
    assert.equal(R.hash(R.replay({ cfg, seed, actions: log })), R.hash(g));
  }
});

test('apply never changes the state it is given', () => {
  let s = R.newMatch(R.testConfig(9), 9);
  const rnd = R.rng32(9);
  for (let i = 0; i < 300 && !s.over; i++) {
    const before = JSON.stringify(s), L = R.legal(s, s.active);
    const next = R.apply(s, L[(rnd() * L.length) | 0]).state;
    assert.equal(JSON.stringify(s), before);
    s = next;
  }
});

test('the state is plain JSON', () => {
  const s = R.randomGame(R.testConfig(4), 4);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(s))), JSON.stringify(s));
  const walk = v => { if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) return; assert.ok(Array.isArray(v) || Object.getPrototypeOf(Object.getPrototypeOf(v)) === null, 'only plain objects and arrays'); for (const k in v) { assert.notEqual(typeof v[k], 'function'); walk(v[k]); } };
  walk(s);
});

test('illegal actions are refused', () => {
  const s = blank();
  assert.throws(() => R.apply(s, { t: 'lmove', sq: R.sqOf('D3') }), /illegal/);
  assert.throws(() => R.apply(s, { t: 'muster', iid: s.p[1].hand[0], sq: R.sqOf('C2') }), /illegal/);
  assert.equal(R.legal(s, 1).length, 0, 'nothing for the player whose turn it isn\'t');
});

test('2,000 random games end cleanly with every invariant holding', () => {
  const reasons = {};
  for (let i = 0; i < 2000; i++) {
    const s = R.randomGame(R.testConfig(i), 1e6 + i, { check: true });
    assert.ok(s.over && s.turn <= BAL.turnLimit);
    reasons[s.reason] = (reasons[s.reason] || 0) + 1;
  }
  assert.ok(reasons.resolve > 0 && reasons.turns > 0, JSON.stringify(reasons));
});

test('every map in the pool starts a match', () => {
  for (const id of ['open', 'vale', 'keep', 'saltmarsh', 'pass', 'ridge', 'banners', 'lists']) {
    const s = R.randomGame(R.testConfig(3, { map: id }), 3, { check: true });
    assert.ok(s.over);
  }
});
