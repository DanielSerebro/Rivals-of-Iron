// The AI players (js/ai.js): they play from Rules.view only, always return legal actions, and see the obvious.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, R, BAL, blank, sq } from './helpers.mjs';

const AI = G.AI;
const P1 = 0, P2 = 1;

test('AI never peeks: hidden facts the view hides do not change its choice', () => {
  // the same position with the opponent's veiled card a weak levy in Advance, or a Bruiser in Counter stance
  const make = (card, stance) => {
    const s = blank();
    R.dev.place(s, 'bd_merc', P1, 'D3', { veiled: 0 });
    R.dev.place(s, card, P2, 'D4', { stance });
    s.p[P2].hand.reverse();         // and the opponent's hand order (also hidden)
    return s;
  };
  const a = make('pl_levy', 0), b = make('bd_bruiser', 1);
  assert.deepEqual(R.view(a, P1), R.view(b, P1), 'the views are the same');
  for (const kind of ['greedy', 'random']) {
    assert.deepEqual(AI.player(kind, { seed: 3 }).act(R.view(a, P1)), AI.player(kind, { seed: 3 }).act(R.view(b, P1)), kind);
  }
});

test('AI players only return legal actions and finish games (both kinds, both seats)', () => {
  for (let g = 0; g < 6; g++) {
    let s = R.newMatch(R.testConfig(g), g);
    const P = [AI.player(g % 2 ? 'random' : 'greedy', { seed: g }), AI.player(g % 3 ? 'greedy' : 'random', { seed: g + 9 })];
    for (let k = 0; !s.over; k++) {
      assert.ok(k < 20000, 'the game ends');
      const a = P[s.active].act(R.view(s, s.active));
      assert.ok(R.isLegal(s, a), JSON.stringify(a));
      s = R.apply(s, a).state;
    }
    R.check(s);
  }
});

test('greedy finishes the enemy Leader when it can', () => {
  const s = blank();
  s.p[P2].resolve = 10;
  R.dev.place(s, 'bd_merc', P1, 'D5', { veiled: 0 });        // Might 12: a direct hit for 12 of the 10 left
  R.dev.moveLeader(s, P2, 'D6');
  const a = AI.player('greedy').act(R.view(s, P1));
  assert.deepEqual([a.t, a.u, a.to], ['move', s.board[sq('D5')], sq('D6')], JSON.stringify(a));
});

test('greedy takes a free kill and refuses a losing clash', () => {
  const s = blank();
  const mine = R.dev.place(s, 'bd_merc', P1, 'C4', { veiled: 0 });      // 12 / 7
  R.dev.place(s, 'pl_levy', P2, 'C5', { veiled: 0 });                   // 5 / 4: free kill
  R.dev.place(s, 'bd_bruiser', P2, 'B4', { veiled: 0 });                // 19 / 17 + Heavy: a loss
  const a = AI.player('greedy').act(R.view(s, P1));
  assert.equal(a.t, 'move'); assert.equal(a.u, mine.id); assert.equal(a.to, sq('C5'));
});

test('greedy musters on its first turn and ends its turn', () => {
  let s = R.newMatch(R.testConfig(2, { first: 0 }), 2);
  const P = AI.player('greedy');
  const seen = [];
  while (s.active === P1 && !s.over) { const a = P.act(R.view(s, P1)); seen.push(a.t); s = R.apply(s, a).state; }
  assert.ok(seen.includes('muster') || seen.includes('set'), seen.join(' '));
  assert.equal(seen[seen.length - 1], 'end');
});

test('a time limit stops the search and still plays a legal action', () => {
  const s = R.newMatch(R.testConfig(4), 4);
  const a = AI.player('greedy', { ms: 0.001 }).act(R.view(s, s.active));
  assert.ok(R.isLegal(s, a));
  assert.ok(BAL.hand > 0);
});

test('AI.explain lists the candidates best first', () => {
  const s = R.newMatch(R.testConfig(5), 5);
  const e = AI.explain(R.view(s, s.active));
  assert.ok(e.cand.length > 1);
  for (let i = 1; i < e.cand.length; i++) assert.ok(e.cand[i - 1].best >= e.cand[i].best);
});
