'use strict';
/* =========================================================
   AI — players that see only Rules.view(state, p). No DOM, no timers (a clock only, for the time limit), so it can
   move into a Web Worker (WP9) unchanged.

     const P = AI.player('greedy', { ms: 250, seed: 7 });   // 'random' | 'greedy' | 'squire' (50 ms) | 'knight' (250 ms)
     const action = P.act(Rules.view(state, p));             // one action; call again after applying it, until 'end'

   How the greedy player sees a hidden board (honest, and fast):
     It rebuilds a full engine state from the view ("determinizes" it) and searches with the real Rules.legal /
     Rules.clone / Rules.step. Its own cards are known exactly. Each veiled enemy card becomes a proxy knight
     (a plain test knight, tagged px) whose Might and Counter are set, through its lasting-bonus fields, to the
     average of the enemy knights it has seen (revealed or in their Barrow), blended with the whole card set
     (AI_W.prior). The opponent's hand and both decks are filler cards (their counts only); Barrows are public.
     Blind engages (into a proxy) are scored as an expected value over scenarios: an Advance or a Counter-stance
     knight at the guess ± a standard deviation, or a Snare/Edict that's erased (AI_W.pKnight, pCounter, spread).
   Turn planning: one action per call. It scores every legal action by stepping a copy and evaluating the result
   (evaluate(): material by DC and current stats, Resolve, threats to both Leaders, hanging knights, boxing in,
   terrain and the triangle through Rules.stat, Snares and Edicts), looks one action further for the best
   AI_W.beam of them (so "move the Leader, then muster" and "cast, then engage" are found), and ends the turn when
   nothing gains AI_W.eps. Candidates are tried engages first, then casts, Arms, musters, Leader moves, moves, so a
   time limit cuts the least likely ones.
   ========================================================= */
const AI = (() => {
  const clock = typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now();
  const stats = { evals: 0, decisions: 0 };

  /* ---------- what an unknown enemy knight looks like ---------- */
  let FOR = null, PROXY = -1, PM = 0, PC = 0, EDICT = -1, PRIOR = null;
  function init() {
    const C = Rules.cards();
    if (FOR === C) return;
    FOR = C;
    const plain = [];
    let k = 0, m = 0, c = 0, d = 0, mm = 0, cc = 0;
    for (const x of C) {
      if (x.k === 'E' && EDICT < 0) EDICT = x.i;
      if (x.k !== 'K') continue;
      k++; m += x.might; c += x.ctr; d += x.dc; mm += x.might * x.might; cc += x.ctr * x.ctr;
      if (!x.nAbil && !x.tr && x.cls !== C_WING && !x.legend) plain.push(x);
    }
    plain.sort((a, b) => a.might - b.might || a.i - b.i);
    const px = plain[plain.length >> 1] || C.find(x => x.k === 'K');
    PROXY = px.i; PM = px.might; PC = px.ctr;
    PRIOR = { k, m, c, d, mm, cc };
  }
  // the guess for the opponent's unknown knights: mean Might / Counter / DC and a spread
  function guess(v) {
    init();
    const opp = 1 - v.me, C = FOR, w = AI_W.prior / PRIOR.k;
    let n = AI_W.prior, m = PRIOR.m * w, c = PRIOR.c * w, d = PRIOR.d * w, mm = PRIOR.mm * w, cc = PRIOR.cc * w;
    const add = x => { n++; m += x.might; c += x.ctr; d += x.dc; mm += x.might * x.might; cc += x.ctr * x.ctr; };
    for (const u of v.units) if (u.o === opp && !u.v && u.k === 'K') add(C[u.c]);
    for (const ci of v.p[opp].barrow) if (C[ci].k === 'K') add(C[ci]);
    m /= n; c /= n; d /= n;
    const sm = Math.sqrt(Math.max(0, mm / n - m * m)), sc = Math.sqrt(Math.max(0, cc / n - c * c));
    return { m, c, dc: d, sm, sc };
  }

  /* ---------- the view → a full engine state ---------- */
  function determinize(v, g) {
    init();
    const me = v.me;
    let maxIid = -1, maxId = -1;
    for (const u of v.units) { if (u.id > maxId) maxId = u.id; if (u.iid > maxIid) maxIid = u.iid; if (u.ar > maxIid) maxIid = u.ar; }
    for (const h of v.p[me].hand) if (h.iid > maxIid) maxIid = h.iid;
    const cards = new Array(maxIid + 1).fill(PROXY);
    const fresh = ci => { cards.push(ci); return cards.length - 1; };
    for (const h of v.p[me].hand) cards[h.iid] = h.card;
    const units = new Array(maxId + 1).fill(null);
    for (const u of v.units) {
      if (u.o === me || !u.v) {
        const w = { ...u };
        delete w.arc;
        cards[w.iid] = w.c;
        if (w.ar >= 0) cards[w.ar] = u.arc;
        units[u.id] = w;
      } else {
        units[u.id] = {
          id: u.id, iid: fresh(PROXY), c: PROXY, o: u.o, sq: u.sq, k: 'K', v: 1, st: 0, a: 0, mt: 0, sh: 0,
          ar: u.arc != null ? fresh(u.arc) : -1, bm: g ? g.m - PM : 0, bc: g ? g.c - PC : 0, tm: 0, tc: 0, sv: -1, tu: 0, sp: 0, px: 1,
        };
      }
    }
    const fill = k => { const a = []; for (let i = 0; i < k; i++) a.push(fresh(PROXY)); return a; };
    const p = v.p.map((P, q) => ({
      resolve: P.resolve, rmax: P.rmax != null ? P.rmax : P.resolve, cmd: P.cmd,
      hand: q === me ? P.hand.map(h => h.iid) : fill(P.handCount),
      deck: fill(Math.min(P.deckCount, BAL.hand)),       // only draws inside this turn can reach it
      barrow: P.barrow.map(fresh), leader: P.leader, mustered: P.mustered, lmoved: P.lmoved, check: P.check, timeouts: P.timeouts, started: 1,
    }));
    return {
      v: 1, n: v.n, turn: v.turn, active: v.active, first: v.first, over: v.over, winner: v.winner, reason: v.reason, rng: 1,
      terrain: v.terrain.slice(), board: v.board.slice(), cards, units, p, size: v.size, cap: v.cap,
    };
  }

  /* ---------- evaluation (from player me's side) ---------- */
  const man = (a, b, n) => Math.abs((a % n) - (b % n)) + Math.abs(((a / n) | 0) - ((b / n) | 0));
  function kval(s, u, W, U) {
    return (W.dc * (FOR[u.c].dc + (u.ar >= 0 ? FOR[s.cards[u.ar]].dc : 0)) + W.statNow * (Rules.stat(s, u, 0, u.sq, null, null) + Rules.stat(s, u, 1, u.sq, null, null))) / U;
  }
  // squares round a Leader that it can't use: the edge, Rampart, Mire, or a card of `by`
  function blocked(s, L, by) {
    const ring = Rules.geo(s.n).ring[L.sq];
    let k = 8 - ring.length;
    for (const sq of ring) {
      const t = s.terrain[sq];
      if (t === T_RAMPART || t === T_MIRE) { k++; continue; }
      const o = s.board[sq];
      if (o >= 0 && s.units[o].o === by) k++;
    }
    return k;
  }
  function freeRing(s, L) {
    let k = 0;
    for (const sq of Rules.geo(s.n).ring[L.sq]) if (s.board[sq] < 0 && s.terrain[sq] !== T_RAMPART && s.terrain[sq] !== T_MIRE) k++;
    return k;
  }
  function evaluate(s, me, ctx) {
    stats.evals++;
    const W = AI_W;
    if (s.over) return s.winner === me ? W.win : s.winner === 2 ? 0 : -W.win;
    const U = W.unit, opp = 1 - me, n = s.n, t0 = s.turn, units = s.units;
    s.turn = t0 + 1;           // as it stands on the opponent's turn: this turn's effects are gone
    const Pm = s.p[me], Po = s.p[opp], Lm = units[Pm.leader], Lo = units[Po.leader];
    let sc = W.resolve * (Pm.resolve - Po.resolve) / U;
    sc -= W.resolveLow * (Math.max(0, Pm.rmax / 2 - Pm.resolve) - Math.max(0, Po.rmax / 2 - Po.resolve)) / U;
    sc += W.hand * Pm.hand.length + W.cmd * Pm.cmd;
    const lr = (Lm.sq / n) | 0;
    sc += W.leaderAdvance * (me === 0 ? lr : n - 1 - lr) + W.ring * Math.min(3, freeRing(s, Lm));
    let threatL = 0, pressL = 0, hang = 0, prey = 0;
    for (const u of units) {
      if (!u || u.k === 'L') continue;
      if (u.o === me) {
        if (u.k === 'K') {
          const val = kval(s, u, W, U);
          sc += val + (u.v ? W.veiled : 0) + W.advance * (2 * n - man(u.sq, Lo.sq, n));
          // can an enemy beat it on their turn?
          let worst = 0;
          for (const e of units) {
            if (!e || e.o !== opp || e.k !== 'K' || e.sh >= s.turn) continue;
            const r = e.px ? 1 : Rules.moveRange(s, e), d = man(e.sq, u.sq, n);
            if (d > r + (e.px ? 1 : 0)) continue;
            const A = Rules.stat(s, e, 0, e.sq, u, null), D = Rules.stat(s, u, u.st, u.sq, e, null);
            if (A <= D) continue;
            let loss = val + (u.st ? 0 : W.resolve * (A - D) / U);
            if (d > r) loss *= W.veiledFar;
            if (loss > worst) worst = loss;
          }
          hang += u.v ? worst * W.hangVeiled : worst;
          // what it can hit on my next turn
          if (u.sh < t0 + 2) {
            const r = Rules.moveRange(s, u);
            if (man(u.sq, Lo.sq, n) <= r) pressL += Rules.stat(s, u, 0, u.sq, Lo, null);
            let best = 0;
            for (const x of units) {
              if (!x || x.o !== opp || x.k !== 'K' || man(u.sq, x.sq, n) > r) continue;
              const st = x.px ? 0 : x.st;
              const A = Rules.stat(s, u, 0, u.sq, x, null), D = Rules.stat(s, x, st, x.sq, u, null);
              if (A <= D) continue;
              const gain = (x.px ? ctx.pxVal : kval(s, x, W, U)) + (st ? 0 : W.resolve * (A - D) / U);
              if (gain > best) best = gain;
            }
            prey += best;
          }
        } else {
          sc += W.setCard;
          for (const e of units) if (e && e.o === opp && e.k === 'K' && man(e.sq, u.sq, n) <= 2) { sc += W.setNear; break; }
        }
      } else {
        if (u.px) sc -= ctx.pxVal;
        else if (u.k === 'K') sc -= kval(s, u, W, U);
        else sc -= W.setCard;
        // threat to my Leader
        if (u.k === 'K' && u.sh < s.turn) {
          const r = u.px ? 1 : Rules.moveRange(s, u), d = man(u.sq, Lm.sq, n);
          if (d <= r) threatL += Rules.stat(s, u, 0, u.sq, Lm, null);
          else if (u.px && d === r + 1) threatL += W.veiledFar * Rules.stat(s, u, 0, u.sq, Lm, null);
        }
      }
    }
    sc -= W.hang * hang - W.pressKnight * prey;
    sc -= W.leaderThreat * threatL / U;
    if (threatL >= Pm.resolve) sc -= W.lethal;
    sc += W.press * pressL / U;
    sc += W.boxNb * (blocked(s, Lo, me) - blocked(s, Lm, opp));
    if (Rules.boxed(s, opp)) sc += W.boxed * (Po.check ? 2 : 1);
    if (Rules.boxed(s, me)) sc -= W.boxed * (Pm.check ? 2 : 1);
    s.turn = t0;
    return sc;
  }

  /* ---------- scoring one action ---------- */
  function blindTarget(s, a) {
    if (a.t !== 'move' || a.via == null) return -1;
    const id = s.board[a.to];
    return id >= 0 && s.units[id].px ? id : -1;
  }
  // scores are rounded to 1e-6 so float noise never decides between equal actions (and SCALE plays the same).
  // The 0.371 offset keeps the rounding edges off the short decimals the weights produce (x.xxxxxx5 is common).
  const q6 = x => Math.round(x * 1e6 + 0.371) / 1e6;
  function score(s, a, me, ctx) {
    const d = blindTarget(s, a);
    if (d < 0) { const c = Rules.clone(s); Rules.step(c, a, null); return q6(evaluate(c, me, ctx)); }
    // a blind engage: expected value over what the card might be
    const W = AI_W, g = ctx.g, pK = W.pKnight, pC = W.pCounter;
    let tot = 0;
    const run = (w, st, dm, dc, set) => {
      if (!w) return;
      const c = Rules.clone(s), x = c.units[d];
      if (set) { x.k = 'E'; x.c = EDICT; } else { x.st = st; x.bm += dm; x.bc += dc; }
      Rules.step(c, a, null);
      tot += w * evaluate(c, me, ctx);
    };
    const sm = g.sm * W.spread, scn = g.sc * W.spread;
    if (sm > 0) { run(pK * (1 - pC) / 2, 0, -sm, -scn); run(pK * (1 - pC) / 2, 0, sm, scn); }
    else run(pK * (1 - pC), 0, 0, 0);
    if (scn > 0) { run(pK * pC / 2, 1, -sm, -scn); run(pK * pC / 2, 1, sm, scn); }
    else run(pK * pC, 1, 0, 0);
    if (EDICT >= 0) run(1 - pK, 0, 0, 0, true); else tot /= pK;
    return q6(tot);
  }
  const ORDER = { cast: 1, arm: 2, muster: 3, set: 3, lmove: 4, move: 5, stance: 6, unveil: 7, breach: 8, end: 9 };
  const rank = a => a.t === 'move' && a.via != null ? 0 : ORDER[a.t];

  /* ---------- one decision ---------- */
  function decide(v, o, deadline, rnd) {
    stats.decisions++;
    const me = v.me, g = guess(v), s = determinize(v, g), W = AI_W, U = W.unit;
    const ctx = { g, pxVal: W.pKnight * (W.dc * g.dc + W.statNow * (g.m + g.c)) / U + (1 - W.pKnight) * W.setCard };
    const acts = Rules.legal(s, me);
    const end = acts[acts.length - 1];
    if (acts.length === 1) return o.explain ? { base: 0, cand: [] } : end;
    const timeUp = o.ms ? () => clock() > deadline : () => false;
    const base = q6(evaluate(s, me, ctx));
    const cand = [];
    for (let i = 0; i < acts.length - 1; i++) cand.push({ a: acts[i], r: rank(acts[i]), i, sc: -Infinity, best: -Infinity });
    cand.sort((x, y) => x.r - y.r || x.i - y.i);
    let done = 0;
    for (const c of cand) {
      if (done && timeUp()) break;
      c.sc = score(s, c.a, me, ctx) + (o.noise ? q6(o.noise * (rnd() - 0.5)) : 0);
      c.best = c.sc;
      done++;
    }
    // look one action further for the best few (not blind engages: their outcome is a guess)
    const beam = o.beam != null ? o.beam : W.beam;
    if (beam > 0 && !timeUp()) {
      const top = cand.slice(0, done).filter(c => blindTarget(s, c.a) < 0 && c.sc > -W.win / 2)
        .sort((x, y) => y.sc - x.sc || x.r - y.r || x.i - y.i).slice(0, beam);
      outer: for (const c of top) {
        const s1 = Rules.clone(s);
        Rules.step(s1, c.a, null);
        if (s1.over || s1.active !== me) continue;
        const L2 = Rules.legal(s1, me);
        for (let j = 0; j < L2.length - 1; j++) {
          if (timeUp()) break outer;
          const sc2 = score(s1, L2[j], me, ctx);
          if (sc2 > c.best) c.best = sc2;
        }
      }
    }
    if (o.explain) return { base, cand: cand.slice(0, done) };
    let pick = null, bestSc = base + W.eps;
    // the best line; on a tie, the action that's best by itself (never "waste a card, then the good move")
    for (let i = 0; i < done; i++) {
      const c = cand[i];
      if (c.best > bestSc || (pick && c.best === bestSc && c.sc > pick.sc)) { bestSc = c.best; pick = c; }
    }
    return pick ? pick.a : end;
  }

  /* ---------- players ---------- */
  const LEVELS = {
    random: {},
    greedy: {},                 // no time limit (the sim's default: deterministic)
    squire: { ms: 50 },         // PLAN "AI": the time limits per turn (WP9 adds the levels' mistakes and replies)
    knight: { ms: 250 },
  };
  function player(kind = 'greedy', opts = {}) {
    if (!LEVELS[kind]) throw new Error('unknown AI ' + kind + ' (' + Object.keys(LEVELS).join(' | ') + ')');
    const o = { ...LEVELS[kind], ...opts };
    const rnd = Rules.rng32(o.seed != null ? o.seed : 1);
    let turnKey = -1, deadline = 0;
    return {
      kind, opts: o,
      act(v) {
        if (kind === 'random') { const L = Rules.legal(determinize(v, null), v.me); return L[(rnd() * L.length) | 0]; }
        if (v.turn !== turnKey) { turnKey = v.turn; deadline = clock() + (o.ms || 0); }
        return decide(v, o, deadline, rnd);
      },
    };
  }

  // for the dev panel and tuning: every candidate's score ({ a, sc: after it, best: after it and the best follow-up }), best first
  function explain(v, opts = {}) {
    const r = decide(v, { ...opts, explain: true }, Infinity, Rules.rng32(1));
    if (!r.cand) return { base: 0, cand: [] };
    r.cand.sort((x, y) => y.best - x.best || y.sc - x.sc);
    return r;
  }

  return { player, determinize, guess, evaluate, explain, LEVELS, stats };
})();
