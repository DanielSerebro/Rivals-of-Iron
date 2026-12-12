// One test per ruling id (PLAN "Rulings", RULINGS in data.js). A failing test means the code or the ruling is wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, R, BAL, sq, blank, act, actionsOf, destsOf, engagesOf, unitOn, endTurn } from './helpers.mjs';

const P1 = 0, P2 = 1;
const ev = (events, e) => events.filter(x => x.e === e);

/* ---------- Turn and actions ---------- */
test('R1 turn start order: Shackles tick, refill, Command, start effects', () => {
  let s = blank();
  const k = R.dev.place(s, 'td_marine', P2, 'C5', { veiled: 0 });
  k.sh = s.turn + 1;                         // shackled through Player 2's next turn
  s.p[P2].hand.splice(0, 3);                 // P2 holds 2 cards
  const { state, events } = act(s, { t: 'end' });
  const order = [...events].map(e => e.e).filter(e => ['turn', 'draw', 'command'].includes(e));
  assert.deepEqual(order, ['turn', 'draw', 'command']);
  assert.equal(state.p[P2].hand.length, BAL.hand);
  assert.equal(actionsOf(state, k.id).length, 0, 'still Shackled on its owner\'s turn');
  s = endTurn(endTurn(state));
  assert.ok(actionsOf(s, k.id).length > 0, 'free once the counter has run out');
});

test('R2 who goes first: random; first player no gain on turn 1 (4), second starts on 5', () => {
  const firsts = new Set();
  for (let seed = 1; seed <= 40; seed++) firsts.add(R.newMatch(R.testConfig(seed), seed).first);
  assert.deepEqual([...firsts].sort(), [0, 1]);
  let s = blank();
  assert.equal(s.p[P1].cmd, BAL.cmdStart);
  s = endTurn(s);
  assert.equal(s.p[P2].cmd, BAL.secondCommand);
  s = endTurn(s);
  assert.equal(s.p[P1].cmd, BAL.cmdStart + BAL.cmdGain);
  s = endTurn(s);
  assert.equal(s.p[P2].cmd, BAL.secondCommand + BAL.cmdGain);
});

test('R3 one action per card per turn', () => {
  for (const first of [{ t: 'unveil' }, { t: 'stance' }, { t: 'move' }]) {
    let s = blank();
    const k = R.dev.place(s, 'td_marine', P1, 'C3');
    const a = actionsOf(s, k.id).find(x => x.t === first.t);
    s = act(s, a).state;
    assert.equal(actionsOf(s, k.id).length, 0, `nothing left after ${first.t}`);
  }
});

test('R4 the Leader musters once and moves once, in either order; the ring follows the Leader', () => {
  let s = blank();
  const knight = s.p[P1].hand.find(i => R.card(s.cards[i]).k === 'K' && R.card(s.cards[i]).cmd <= s.p[P1].cmd)
    ?? R.dev.give(s, P1, 'pl_levy');
  s = act(s, { t: 'lmove', sq: sq('D2') }).state;
  const ring = new Set(R.legal(s, P1).filter(a => a.t === 'muster').map(a => R.sqName(a.sq)));
  assert.deepEqual([...ring].sort(), ['C1', 'C2', 'C3', 'D1', 'D3', 'E1', 'E2', 'E3'], 'the ring is round D2, where the Leader stands now');
  s = act(s, { t: 'muster', iid: knight, sq: sq('D3') }).state;
  assert.equal(R.legal(s, P1).filter(a => a.t === 'muster' || a.t === 'set' || a.t === 'lmove').length, 0);
  // the other order
  let t = blank();
  const k2 = R.dev.give(t, P1, 'pl_levy');
  t = act(t, { t: 'muster', iid: k2, sq: sq('C2') }).state;
  assert.ok(R.legal(t, P1).some(a => a.t === 'lmove'));
  assert.ok(!R.legal(t, P1).some(a => a.t === 'muster'));
});

test('R5 muster weariness: no action on the turn mustered, unless Charge', () => {
  let s = blank();
  s.p[P1].cmd = 12;
  s = act(s, { t: 'muster', iid: R.dev.give(s, P1, 'td_marine'), sq: sq('C2') }).state;
  assert.equal(actionsOf(s, unitOn(s, 'C2').id).length, 0);
  s = endTurn(endTurn(s));
  assert.ok(actionsOf(s, unitOn(s, 'C2').id).length > 0, 'free on its next turn');
  let t = blank(); t.p[P1].cmd = 12;
  t = act(t, { t: 'muster', iid: R.dev.give(t, P1, 'td_raider'), sq: sq('C2') }).state;
  assert.ok(actionsOf(t, unitOn(t, 'C2').id).length > 0, 'Charge acts at once');
});

test('R6 unveiling by choice is the action; being engaged unveils for free', () => {
  let s = blank();
  const k = R.dev.place(s, 'td_marine', P1, 'C3');
  s = act(s, { t: 'unveil', u: k.id }).state;
  assert.equal(s.units[k.id].v, 0);
  assert.equal(actionsOf(s, k.id).length, 0);
  // P2's veiled Counter-stance knight is engaged and survives: unveiled for free, its action still there on its turn
  let w = blank();
  const a2 = R.dev.place(w, 'pl_levy', P1, 'C3', { veiled: 0 });           // Might 5
  const d2 = R.dev.place(w, 'td_marine', P2, 'C4', { stance: 1 });          // Counter 10
  const r = act(w, { t: 'move', u: a2.id, to: sq('C4'), via: sq('C3') });
  assert.ok(ev(r.events, 'unveil').some(e => e.u === d2.id && e.free));
  w = endTurn(r.state);
  assert.equal(w.units[d2.id].v, 0);
  assert.ok(actionsOf(w, d2.id).length > 0);
});

/* ---------- Movement ---------- */
test('R7 paths: orthogonal only, never through cards; Winged fly over but must land', () => {
  let s = blank();
  const k = R.dev.place(s, 'td_marine', P1, 'C3');
  assert.deepEqual(destsOf(s, k.id), ['B3', 'C2', 'C4', 'D3']);
  // a revealed Plains knight on Plains moves 2, but not through a friend
  let t = blank();
  R.dev.terrain(t, 'C3', 'P');
  const p = R.dev.place(t, 'pl_bowman', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'td_marine', P1, 'C4');
  const d = destsOf(t, p.id);
  assert.deepEqual(d, ['A3', 'B2', 'B3', 'B4', 'C1', 'C2', 'D2', 'D3', 'D4', 'E3'], 'two steps, round the friend on C4 but not through it to C5');
  // Winged: over a card and a Rampart, never landing on either
  let w = blank();
  const e = R.dev.place(w, 'hl_eagle', P1, 'C3');
  R.dev.place(w, 'td_marine', P1, 'C4');
  R.dev.terrain(w, 'D3', '#');
  const wd = destsOf(w, e.id);
  assert.ok(wd.includes('C5') && wd.includes('E3'));
  assert.ok(!wd.includes('C4') && !wd.includes('D3'));
  assert.ok(wd.includes('D4'), 'two steps may turn a corner');
});

test('R8 engaging ends the move; a Mounted knight may move 1 then engage', () => {
  let s = blank();
  const c = R.dev.place(s, 'pl_cavalier', P1, 'C2', { veiled: 0 });
  const foe = R.dev.place(s, 'pl_levy', P2, 'C4', { veiled: 0 });
  assert.deepEqual(engagesOf(s, c.id), ['C3>C4']);
  assert.ok(!destsOf(s, c.id).includes('C5'), 'can\'t ride past an enemy');
  const r = act(s, { t: 'move', u: c.id, to: sq('C4'), via: sq('C3') });
  assert.ok(ev(r.events, 'clash').length === 1);
  assert.equal(r.state.units[foe.id], null);
  assert.equal(R.sqName(r.state.units[c.id].sq), 'C4');
});

test('R9 a knight can\'t end on a friend; the Leader can step onto its own card (to the Barrow)', () => {
  let s = blank();
  const k = R.dev.place(s, 'td_marine', P1, 'D3');
  const f = R.dev.place(s, 'pl_levy', P1, 'D2');
  assert.ok(!destsOf(s, k.id).includes('D2'));
  assert.ok(R.legal(s, P1).some(a => a.t === 'lmove' && a.sq === sq('D2')));
  const r = act(s, { t: 'lmove', sq: sq('D2') });
  assert.equal(r.state.units[f.id], null);
  assert.ok(r.state.p[P1].barrow.includes(f.iid));
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'trampled'));
  // enemies are never stepped on
  let t = blank();
  R.dev.place(t, 'pl_levy', P2, 'D2');
  assert.ok(!R.legal(t, P1).some(a => a.t === 'lmove' && a.sq === sq('D2')));
});

test('R10 moving onto an enemy veiled Snare or Edict erases it, unless it springs on step/engage', () => {
  let s = blank();
  const k = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  const ed = R.dev.place(s, 'ed_rally', P2, 'C4');
  let r = act(s, { t: 'move', u: k.id, to: sq('C4'), via: sq('C3') });
  assert.equal(r.state.units[ed.id], null);
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'erased'));
  assert.equal(R.sqName(r.state.units[k.id].sq), 'C4');
  // a 'muster'-trigger Snare is erased too
  let t = blank();
  const k2 = R.dev.place(t, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'sn_net', P2, 'C4');
  r = act(t, { t: 'move', u: k2.id, to: sq('C4'), via: sq('C3') });
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'erased'));
  // a 'step' Snare springs first
  let w = blank();
  const k3 = R.dev.place(w, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(w, 'sn_pitfall', P2, 'C4');
  r = act(w, { t: 'move', u: k3.id, to: sq('C4'), via: sq('C3') });
  assert.equal(ev(r.events, 'spring').length, 1);
  assert.ok(!ev(r.events, 'fall').some(e => e.why === 'erased'));
});

test('R11 Mire: Might 15+ non-Wraiths sink stepping in; Winged only if they land; no Leaders, no mustering', () => {
  let s = blank();
  R.dev.terrain(s, 'C4', '~');
  const big = R.dev.place(s, 'pl_cavalier', P1, 'C3', { veiled: 0 });     // Might 18, Mounted
  let r = act(s, { t: 'move', u: big.id, to: sq('C4') });
  assert.equal(r.state.units[big.id], null);
  assert.ok(ev(r.events, 'fall').some(e => e.why === 'sink'));
  // a Mounted knight's line stops at a Mire square it would sink in
  assert.ok(!destsOf(s, big.id).includes('C5'));
  // small knights wade through
  let t = blank(); R.dev.terrain(t, 'C4', '~');
  const small = R.dev.place(t, 'td_marine', P1, 'C3');
  r = act(t, { t: 'move', u: small.id, to: sq('C4') });
  assert.ok(r.state.units[small.id]);
  // Heavy always sinks, Wraiths never
  let h = blank(); R.dev.terrain(h, 'C4', '~');
  const heavy = R.dev.place(h, 'hl_clansman', P1, 'C3');
  assert.ok(R.wouldSink(h, heavy, sq('C4')));
  const wr = R.dev.place(h, 'gm_revenant', P1, 'E3');
  R.dev.terrain(h, 'E4', '~');
  assert.ok(!R.wouldSink(h, wr, sq('E4')));
  // Winged fly over without sinking, sink on landing
  let w = blank(); R.dev.terrain(w, 'C4', '~');
  const g = R.dev.place(w, 'hl_griffin', P1, 'C3');                          // Might 17
  r = act(w, { t: 'move', u: g.id, to: sq('C5') });
  assert.ok(r.state.units[g.id]);
  r = act(w, { t: 'move', u: g.id, to: sq('C4') });
  assert.equal(r.state.units[g.id], null);
  // Leaders never enter; nothing is mustered onto it
  let l = blank(); R.dev.terrain(l, 'D2', '~'); R.dev.terrain(l, 'C2', '~');
  assert.ok(!R.legal(l, P1).some(a => (a.t === 'lmove' || a.t === 'muster' || a.t === 'set') && (a.sq === sq('D2') || a.sq === sq('C2'))));
});

test('R12 Rampart: no mustering, moving or ending on it; Siege breaches it', () => {
  let s = blank();
  R.dev.terrain(s, 'D2', '#'); R.dev.terrain(s, 'C3', '#');
  assert.ok(!R.legal(s, P1).some(a => a.sq === sq('D2') || a.to === sq('D2')));
  const k = R.dev.place(s, 'bd_siege', P1, 'C4');
  assert.ok(!destsOf(s, k.id).includes('C3'));
  const b = R.legal(s, P1).find(a => a.t === 'breach' && a.u === k.id);
  assert.ok(b && b.sq === sq('C3'));
  const r = act(s, b);
  assert.equal(r.state.terrain[sq('C3')], G.T_OPEN);
  assert.equal(actionsOf(r.state, k.id).length, 0, 'breaching is its action');
  // non-Siege knights can't
  const m = R.dev.place(s, 'td_marine', P1, 'B3');
  assert.ok(!R.legal(s, P1).some(a => a.t === 'breach' && a.u === m.id));
});

/* ---------- Clash ---------- */
test('R13 order of modifiers and no stat below 0', () => {
  const s = blank();
  R.dev.terrain(s, 'C3', 'G');                                              // Gravemoor hinders Stronghold knights
  const cleric = R.dev.place(s, 'st_cleric', P1, 'C3', { veiled: 0 });      // Faith, Might 6
  const wiz = R.dev.place(s, 'hl_hedgewiz', P2, 'C4', { veiled: 0 });       // Arcane beats Faith
  const mods = [];
  const v = R.stat(s, cleric, 0, cleric.sq, wiz, mods);
  assert.deepEqual([...mods].map(m => m.src), ['might', 'terrain', 'triangle']);
  assert.equal(v, 0, '6 − 5 − 3 → 0, not −2');
  // traits come after the triangle, Heavy's Counter too
  const pal = R.dev.place(s, 'st_paladin', P1, 'E3', { veiled: 0 });
  const plague = R.dev.place(s, 'gm_plague', P2, 'E4', { veiled: 0 });
  const m2 = [];
  R.stat(s, pal, 1, pal.sq, plague, m2);
  assert.deepEqual([...m2].map(m => m.src), ['counter', 'faith', 'heavy']);
});

test('R14 terrain in a clash: each side its own square, the attacker the square it engaged from', () => {
  let s = blank();
  R.dev.terrain(s, 'C3', 'P');                                              // the square it engages from
  R.dev.terrain(s, 'C4', 'T');
  const cav = R.dev.place(s, 'pl_cavalier', P1, 'C2', { veiled: 0 });      // Plains, Might 18
  const mar = R.dev.place(s, 'td_marine', P2, 'C4', { veiled: 0 });        // Tidelands on Tidelands: 11 + 5
  const r = act(s, { t: 'move', u: cav.id, to: sq('C4'), via: sq('C3') });
  const c = ev(r.events, 'clash')[0];
  assert.equal(c.av, 23);
  assert.equal(c.dv, 16);
});

test('R15 unveil effects resolve first; Shackled or moved attackers don\'t clash', () => {
  // Shackle: the attacker stays back, its action spent, and sits out its next turn
  let s = blank();
  const a = R.dev.place(s, 'bd_merc', P1, 'C3', { veiled: 0 });
  const d = R.dev.place(s, 'wd_druid', P2, 'C4');
  let r = act(s, { t: 'move', u: a.id, to: sq('C4'), via: sq('C3') });
  assert.equal(ev(r.events, 'clash').length, 0);
  assert.ok(r.state.units[a.id] && r.state.units[d.id]);
  assert.equal(R.sqName(r.state.units[a.id].sq), 'C3');
  let t = endTurn(endTurn(r.state));
  assert.equal(actionsOf(t, a.id).length, 0, 'Shackled through its owner\'s next turn');
  // Push: moved away, no clash
  let w = blank();
  const a2 = R.dev.place(w, 'bd_merc', P1, 'C3', { veiled: 0 });
  R.dev.place(w, 'gm_wraith', P2, 'C4');
  r = act(w, { t: 'move', u: a2.id, to: sq('C4'), via: sq('C3') });
  assert.equal(ev(r.events, 'clash').length, 0);
  assert.equal(R.sqName(r.state.units[a2.id].sq), 'C2');
  // Heavy can't be pushed, so the clash still happens
  let h = blank();
  const a3 = R.dev.place(h, 'bd_bruiser', P1, 'C3', { veiled: 0 });
  R.dev.place(h, 'gm_wraith', P2, 'C4');
  r = act(h, { t: 'move', u: a3.id, to: sq('C4'), via: sq('C3') });
  assert.equal(ev(r.events, 'clash').length, 1);
});

test('R16 the winner moves in, unless it couldn\'t stand there', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  R.dev.place(s, 'pl_levy', P2, 'C4', { veiled: 0 });
  let r = act(s, { t: 'move', u: a.id, to: sq('C4'), via: sq('C3') });
  assert.equal(R.sqName(r.state.units[a.id].sq), 'C4');
  // defender on the Mire, attacker too big to stand there: it wins but stays
  let t = blank(); R.dev.terrain(t, 'C4', '~');
  const big = R.dev.place(t, 'gm_ashen', P1, 'C3', { veiled: 0 });
  R.dev.place(t, 'gm_revenant', P2, 'C4', { veiled: 0 });
  r = act(t, { t: 'move', u: big.id, to: sq('C4'), via: sq('C3') });
  assert.ok(r.state.units[big.id]);
  assert.equal(R.sqName(r.state.units[big.id].sq), 'C3');
});

test('R17 engaging a Leader: Might as damage, the attacker stays put', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_raider', P1, 'D6', { veiled: 0 });          // Might 14
  const r = act(s, { t: 'move', u: a.id, to: sq('D7'), via: sq('D6') });
  assert.equal(r.state.p[P2].resolve, BAL.resolve - 14);
  assert.equal(R.sqName(r.state.units[a.id].sq), 'D6');
  assert.ok(r.state.units[r.state.p[P2].leader]);
  // Siege hits Leaders harder
  let t = blank();
  const sg = R.dev.place(t, 'bd_siege', P1, 'D6', { veiled: 0 });
  const r2 = act(t, { t: 'move', u: sg.id, to: sq('D7'), via: sq('D6') });
  assert.equal(r2.state.p[P2].resolve, BAL.resolve - 13 - BAL.siegeVsLeader);
});

test('R18 ties: Advance both fall, no damage; Counter nobody falls, attacker stays back', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_marine', P1, 'C3', { veiled: 0 });
  const d = R.dev.place(s, 'td_marine', P2, 'C4', { veiled: 0 });
  let r = act(s, { t: 'move', u: a.id, to: sq('C4'), via: sq('C3') });
  assert.equal(r.state.units[a.id], null); assert.equal(r.state.units[d.id], null);
  assert.equal(r.state.p[P1].resolve, BAL.resolve); assert.equal(r.state.p[P2].resolve, BAL.resolve);
  // Counter tie: Marine (Sword, Might 11) into Garrison Spear (Sword, Counter 11)
  let t = blank();
  const a2 = R.dev.place(t, 'td_marine', P1, 'C3', { veiled: 0 });
  const d2 = R.dev.place(t, 'st_spear', P2, 'C4', { veiled: 0, stance: 1 });
  r = act(t, { t: 'move', u: a2.id, to: sq('C4'), via: sq('C3') });
  const c = ev(r.events, 'clash')[0];
  assert.equal(c.av, c.dv);
  assert.ok(r.state.units[a2.id] && r.state.units[d2.id]);
  assert.equal(R.sqName(r.state.units[a2.id].sq), 'C3');
  assert.equal(actionsOf(r.state, a2.id).length, 0, 'its action is spent');
  assert.equal(r.state.p[P1].resolve, BAL.resolve);
});

test('R19 Counter stance with a veiled attacker: final values after both unveil', () => {
  let s = blank();
  const a = R.dev.place(s, 'td_raider', P1, 'C3');                          // veiled, Might 14
  R.dev.place(s, 'hl_clansman', P2, 'C4', { stance: 1 });                   // veiled, Counter 16 + Heavy 3 = 19
  const r = act(s, { t: 'move', u: a.id, to: sq('C4'), via: sq('C3') });
  const c = ev(r.events, 'clash')[0];
  assert.equal(c.av, 14); assert.equal(c.dv, 19);
  assert.equal(r.state.units[a.id], null, 'the Counter kills the attacker');
  assert.equal(r.state.p[P1].resolve, BAL.resolve - 5, 'and its owner loses the difference');
});

/* ---------- Hidden information ---------- */
test('R20 what the opponent sees: veiled cards all look the same, stance hidden', () => {
  const s = blank();
  R.dev.place(s, 'td_marine', P1, 'C3', { stance: 1 });
  R.dev.place(s, 'ed_rally', P1, 'E3');
  R.dev.place(s, 'pl_levy', P1, 'B3', { veiled: 0, stance: 1 });
  const v = R.view(s, P2);
  const at = n => v.units.find(u => u.sq === sq(n));
  assert.deepEqual(Object.keys(at('C3')).sort(), Object.keys(at('E3')).sort());
  for (const n of ['C3', 'E3']) { assert.equal(at(n).c, undefined); assert.equal(at(n).st, undefined); assert.equal(at(n).k, undefined); }
  assert.equal(at('B3').st, 1, 'revealed cards show their stance');
});

test('R21 always public: hand sizes, deck counts, Barrow, Resolve, Command, occupied squares', () => {
  const s = blank();
  s.p[P1].barrow.push(s.p[P1].deck.pop());
  R.dev.place(s, 'td_marine', P1, 'C3');
  const v = R.view(s, P2), me = s.p[P1];
  assert.equal(v.p[P1].handCount, me.hand.length);
  assert.equal(v.p[P1].deckCount, me.deck.length);
  assert.equal(v.p[P1].barrow.length, 1);
  assert.equal(v.p[P1].resolve, me.resolve);
  assert.equal(v.p[P1].cmd, me.cmd);
  assert.ok(v.board[sq('C3')] >= 0);
});

test('R22 inspecting: you see your own veiled cards; the opponent never gets hands, deck order or seed', () => {
  const s = blank();
  const k = R.dev.place(s, 'td_marine', P1, 'C3', { stance: 1 });
  const mine = R.view(s, P1), theirs = R.view(s, P2);
  assert.equal(mine.units.find(u => u.id === k.id).c, k.c);
  assert.equal(mine.p[P1].hand.length, s.p[P1].hand.length);
  assert.equal(theirs.p[P1].hand, null);
  const text = JSON.stringify(theirs);
  assert.ok(!('rng' in theirs) && !('deck' in theirs.p[P1]) && !('cards' in theirs));
  assert.ok(!text.includes('"iid"') || !theirs.units.some(u => u.o === P1 && u.v && 'iid' in u));
});

/* ---------- Snares, Edicts, Arms, Oaths (WP2) ---------- */
for (const id of ['R23', 'R24', 'R25', 'R26', 'R27', 'R28', 'R29', 'R30']) test.todo(`${id} (effects arrive in WP2)`);

/* ---------- Winning, losing and leaving ---------- */
test('R31 checkmate: boxed at the end of a turn is check; still boxed at the end of their next turn loses', () => {
  let s = blank();
  for (const n of ['C7', 'E7', 'D6']) R.dev.place(s, 'td_marine', P1, n, { veiled: 0 });
  R.dev.terrain(s, 'C6', '#'); R.dev.terrain(s, 'E6', '#');
  assert.ok(R.boxed(s, P2));
  let r = act(s, { t: 'end' });
  assert.ok(ev(r.events, 'check').some(e => e.p === P2));
  assert.ok(!r.state.over);
  r = act(r.state, { t: 'end' });
  assert.ok(r.state.over);
  assert.equal(r.state.winner, P1); assert.equal(r.state.reason, 'checkmate');
  // a friendly card next to the Leader isn't a blocker
  let t = blank();
  for (const n of ['C7', 'E7']) R.dev.place(t, 'td_marine', P1, n, { veiled: 0 });
  R.dev.place(t, 'pl_levy', P2, 'D6');
  R.dev.terrain(t, 'C6', '#'); R.dev.terrain(t, 'E6', '#');
  assert.ok(!R.boxed(t, P2));
  // breaking out in time clears the check
  let w = blank();
  for (const n of ['C7', 'E7', 'D6']) R.dev.place(w, 'td_marine', P1, n, { veiled: 0 });
  R.dev.terrain(w, 'C6', '#'); R.dev.terrain(w, 'E6', '#');
  const freer = R.dev.place(w, 'gm_ashen', P2, 'D5', { veiled: 0 });
  w = endTurn(w);
  w = act(w, { t: 'move', u: freer.id, to: sq('D6'), via: sq('D5') }).state;
  w = endTurn(w);
  assert.ok(!w.over);
  assert.equal(w.p[P2].check, 0);
});

test('R32 deck-out: play on with what you hold; lose at the start of a turn with deck and hand empty', () => {
  let s = blank();
  s.p[P2].deck = []; s.p[P2].hand = s.p[P2].hand.slice(0, 2);
  s = endTurn(s);
  assert.ok(!s.over, 'an empty deck alone is not a loss');
  s.p[P2].hand = [];
  s = endTurn(endTurn(s));
  assert.ok(s.over); assert.equal(s.winner, P1); assert.equal(s.reason, 'deckout');
});

test('R33 both at 0 Resolve at once: a draw', () => {
  const s = blank();
  s.p[P1].resolve = 0; s.p[P2].resolve = -3;
  const r = act(s, { t: 'end' });
  assert.ok(r.state.over); assert.equal(r.state.winner, 2);
});

test('R34 turn limit: higher Resolve, then board DC, then a draw', () => {
  const at = (fn) => { const s = blank(); s.turn = BAL.turnLimit; fn(s); return act(s, { t: 'end' }).state; };
  let s = at(s => { s.p[P2].resolve = 30; });
  assert.equal(s.winner, P1); assert.equal(s.reason, 'turns');
  s = at(s => { R.dev.place(s, 'gm_ashen', P2, 'D5'); R.dev.place(s, 'pl_levy', P1, 'D3'); });
  assert.equal(s.winner, P2);
  s = at(() => {});
  assert.equal(s.winner, 2);
});

test('R35 timing: a timeout ends the turn; three in a row forfeits; conceding is always allowed', () => {
  let s = blank();
  let r = act(s, { t: 'timeout' });
  assert.equal(r.state.active, P2);
  s = r.state;
  s = act(s, { t: 'end' }).state;
  s = act(s, { t: 'timeout' }).state; s = act(s, { t: 'end' }).state;
  s = act(s, { t: 'timeout' }).state;
  assert.ok(s.over); assert.equal(s.winner, P2); assert.equal(s.reason, 'timeout');
  // a normal end breaks the run
  let t = blank();
  t = act(t, { t: 'timeout' }).state; t = endTurn(t); t = endTurn(t); t = endTurn(t);
  t = act(t, { t: 'timeout' }).state; t = endTurn(t);
  t = act(t, { t: 'timeout' }).state;
  assert.ok(!t.over);
  // concede, even on the other player's turn
  const c = act(blank(), { t: 'concede', p: P2 }).state;
  assert.ok(c.over); assert.equal(c.winner, P1); assert.equal(c.reason, 'concede');
});

test('R36 deck legality: exact size, copies, Legendaries, Leader as a copy, DC cap with Leader Cost', () => {
  const knights = R.cards().filter(c => c.k === 'K' && !c.legend);
  const make = n => { const out = []; for (let i = 0; out.length < n; i++) out.push(knights[(i / 3 | 0) % knights.length].id); return out; };
  const deck = make(45), leader = 'pl_levy';
  assert.ok(R.deckLegal(deck, 'gm_necro', 45, 99999).ok, R.deckLegal(deck, 'gm_necro', 45, 99999).errors.join());
  assert.ok(!R.deckLegal(deck.slice(1), 'gm_necro', 45, 99999).ok, 'one short');
  assert.ok(!R.deckLegal([...deck.slice(0, 44), deck[0]], 'gm_necro', 45, 99999).ok, 'four copies');
  assert.ok(!R.deckLegal(deck, leader, 45, 99999).ok, 'the Leader is a fourth copy of pl_levy');
  const two = [...deck.slice(0, 43), 'pl_aldric', 'pl_aldric'];
  assert.match(R.deckLegal(two, 'gm_necro', 45, 99999).errors.join(), /pl_aldric/);
  const one = [...deck.slice(0, 44), 'pl_aldric'];
  assert.ok(R.deckLegal(one, 'gm_necro', 45, 99999).ok);
  assert.ok(!R.deckLegal(one, 'pl_aldric', 45, 99999).ok, 'a Legendary Leader can\'t also be in the deck');
  const dc = R.deckDC(deck), lc = R.leaderCost('st_paladin');
  assert.ok(R.deckLegal(deck, 'st_paladin', 45, dc + lc).ok);
  assert.ok(!R.deckLegal(deck, 'st_paladin', 45, dc + lc - 1).ok, 'Leader Cost counts toward the cap');
  assert.throws(() => R.newMatch({ map: 'open', decks: [{ leader: 'gm_necro', cards: deck.slice(1) }, { leader: 'gm_necro', cards: deck }], size: 45 }, 1));
});

/* ---------- every ruling has a test ---------- */
test('every ruling in RULINGS has a test here', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL(import.meta.url), 'utf8');
  for (const r of G.RULINGS) assert.ok(new RegExp(`'${r.id} |'${r.id}'|\\b${r.id}\\b`).test(src), `no test for ${r.id}`);
});
