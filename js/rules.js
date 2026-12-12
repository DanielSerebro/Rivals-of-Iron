'use strict';
/* =========================================================
   Rules — the pure engine. No DOM, no timers, no Math.random.
     Rules.newMatch(cfg, seed)          → state (plain JSON)
     Rules.legal(state, p)              → actions player p may take now
     Rules.apply(state, action)         → { state, events } (the input state is untouched)
     Rules.view(state, p)               → what player p may see (hands, deck order, veiled cards redacted)
   Everything reads BAL / TERRAIN / CARDS at call time, so TUNE and SCALE in the sim work.

   State (all small ints and plain arrays):
     n            board size (BAL.board); squares are r*n + c, row 0 = Player 1's back row, col 0 = A
     turn         player-turn counter from 1; active = whose turn; first = who went first
     over/winner  winner 0 | 1 | 2 (draw) | -1; reason 'resolve'|'checkmate'|'deckout'|'turns'|'timeout'|'concede'
     rng          mulberry32 state (deck shuffles; never shown in view())
     terrain[sq]  terrain index (data.js TERRAIN);  board[sq] unit id or -1
     cards[iid]   card index for every card instance in the match (both decks + Leaders)
     units[id]    null once gone, else { id, iid, c (card index), o (owner), sq, k ('L' Leader | 'K' knight | 'S' Snare | 'E' Edict),
                  v (veiled 0/1), st (stance: 0 Advance, 1 Counter), a (acted this turn), mt (turn mustered), sh (Shackled to the end of turn sh) }
     p[0..1]      { resolve, cmd, hand[iid], deck[iid] (top = last), barrow[iid], leader (unit id), mustered, lmoved, check, timeouts, started }
   ========================================================= */
const Rules = (() => {

  /* ---------- cards: prepared from CARDS into numeric fields ---------- */
  let C = [];                 // prepared cards, same index as CARDS
  const IX = {};              // card id → index
  function prep() {
    C = CARDS.map((r, i) => {
      IX[r.id] = i;
      let tr = 0;
      for (const t of r.traits || []) { if (!TRAITS[t]) throw new Error(`${r.id}: unknown trait ${t}`); tr |= TRAITS[t]; }
      const dom = r.domain ? DOMAINS.indexOf(r.domain) : -1;
      if (r.domain && dom < 0) throw new Error(`${r.id}: unknown domain ${r.domain}`);
      const cls = r.cls ? CLASSES.indexOf(r.cls) : -1;
      if (r.cls && cls < 0) throw new Error(`${r.id}: unknown class ${r.cls}`);
      const ab = r.abilities || [];
      return {
        i, id: r.id, kind: r.kind, k: r.kind === 'knight' ? 'K' : r.kind === 'snare' ? 'S' : r.kind === 'edict' ? 'E' : 'A',
        dom, cls, tr, cmd: r.cmd | 0, might: r.might | 0, ctr: r.ctr | 0, legend: !!r.legend,
        charge: ab.includes('charge'), unveilFx: ab.filter(a => a && a.on === 'unveil'),
        trigger: r.trigger || null, oaths: (r.oaths || []).map(parseOath), nAbil: ab.length, nTraits: (r.traits || []).length,
        dcOver: r.dcOver, lcOver: r.lcOver,
      };
    });
    for (const c of C) { c.dc = dcOf(c); c.lc = leaderCostOf(c); }
  }
  function parseOath(s) {
    const [id, scope = ''] = s.split(':');
    if (!OATHS[id]) throw new Error('unknown Oath ' + id);
    const parts = scope ? scope.split('+') : [];
    return { id, scope: parts, all: scope === 'all' };
  }
  // DC = Might + Counter + 5 per ability + 3 per trait (+ override for Snares, Edicts, Arms and hand-tuned cards)
  function dcOf(c) {
    if (c.dcOver != null) return c.dcOver;
    return c.might + c.ctr + BAL.dcPerAbility * c.nAbil + BAL.dcPerTrait * c.nTraits;
  }
  // Leader Cost = base + Σ Oath weight × scope (×1 one domain/class or none, ×1.5 two, ×2.5 all), rounded up
  function leaderCostOf(c) {
    if (c.lcOver != null) return c.lcOver;
    if (c.k !== 'K') return Infinity;
    let sum = BAL.leaderBase;
    for (const o of c.oaths) sum += OATHS[o.id].w * (o.all ? BAL.scopeAll : o.scope.length >= 2 ? BAL.scope2 : BAL.scope1);
    return Math.ceil(sum);
  }

  /* ---------- board geometry (cached per board size) ---------- */
  const GEO = {};
  function geo(n) {
    if (GEO[n]) return GEO[n];
    const orth = [], ring = [];
    for (let sq = 0; sq < n * n; sq++) {
      const r = (sq / n) | 0, c = sq % n, o = [], g = [];
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < n && cc >= 0 && cc < n) o.push(rr * n + cc); }
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < n && cc >= 0 && cc < n) g.push(rr * n + cc); }
      orth.push(o); ring.push(g);
    }
    return (GEO[n] = { orth, ring });
  }
  const COLS = 'ABCDEFGHI';
  const sqName = (sq, n = BAL.board) => COLS[sq % n] + (((sq / n) | 0) + 1);
  const sqOf = (name, n = BAL.board) => COLS.indexOf(name[0].toUpperCase()) + (parseInt(name.slice(1), 10) - 1) * n;
  const manhattan = (a, b, n) => Math.abs((a % n) - (b % n)) + Math.abs(((a / n) | 0) - ((b / n) | 0));
  // scratch for searches (no allocation in hot loops); big enough for a 9×9 grand map
  const DIST = new Int8Array(81), PREV = new Int16Array(81), QUEUE = new Int16Array(81);

  /* ---------- seeded RNG (mulberry32), state kept in the match ---------- */
  function rand(s) {
    s.rng = (s.rng + 0x6D2B79F5) | 0;
    let t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = (rand(s) * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ---------- decks (R36) ---------- */
  const idx = id => { const i = typeof id === 'number' ? id : IX[id]; if (i == null || !C[i]) throw new Error('unknown card ' + id); return i; };
  function deckDC(cards) { let s = 0; for (const id of cards) s += C[idx(id)].dc; return s; }
  // → { ok, errors[], dc, lc, total }
  function deckLegal(cards, leader, size = BAL.deckSize, cap = BAL.dcCap) {
    const errors = [];
    const li = idx(leader), L = C[li];
    if (L.k !== 'K') errors.push('the Leader must be a knight');
    if (cards.length !== size) errors.push(`the deck must hold exactly ${size} cards (it holds ${cards.length})`);
    const count = {};
    count[li] = 1;           // the Leader counts as one of its copies
    for (const id of cards) { const i = idx(id); count[i] = (count[i] || 0) + 1; }
    for (const i in count) {
      const lim = C[i].legend ? BAL.legendCopies : BAL.copies;
      if (count[i] > lim) errors.push(`${C[i].id}: ${count[i]} copies (limit ${lim}${+i === li ? ', the Leader counts as one' : ''})`);
    }
    const dc = deckDC(cards), lc = L.lc, total = dc + lc;
    if (total > cap) errors.push(`Deck Cost ${dc} + Leader Cost ${lc} = ${total}, over the cap of ${cap}`);
    return { ok: !errors.length, errors, dc, lc, total };
  }

  /* ---------- new match ---------- */
  // cfg: { map: id | { rows }, decks: [{ leader, cards }, { leader, cards }], size?, cap?, first?: 0|1, noDeckCheck? }
  function newMatch(cfg, seed) {
    if (!C.length) prep();
    const n = BAL.board, map = typeof cfg.map === 'string' ? MAPS[cfg.map] : cfg.map || MAPS.banners;
    if (!map || map.rows.length !== n) throw new Error('bad map');
    const size = cfg.size || BAL.deckSize, cap = cfg.cap || BAL.dcCap;
    const s = {
      v: 1, n, turn: 1, active: 0, first: 0, over: 0, winner: -1, reason: '',
      rng: seed >>> 0, terrain: new Array(n * n), board: new Array(n * n).fill(-1),
      cards: [], units: [], p: [], size, cap,
    };
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const t = TERRAIN_BY_CH[map.rows[n - 1 - r][c]];
      if (t == null) throw new Error('bad map square ' + map.rows[n - 1 - r][c]);
      s.terrain[r * n + c] = t;
    }
    const mid = (n - 1) >> 1;
    for (let p = 0; p < 2; p++) {
      const d = cfg.decks[p];
      if (!cfg.noDeckCheck) {
        const chk = deckLegal(d.cards, d.leader, size, cap);
        if (!chk.ok) throw new Error(`Player ${p + 1}'s deck is not legal: ${chk.errors.join('; ')}`);
      }
      const deck = d.cards.map(id => { s.cards.push(idx(id)); return s.cards.length - 1; });
      s.cards.push(idx(d.leader));
      const leaderIid = s.cards.length - 1;
      const sq = p === 0 ? mid : (n - 1) * n + mid;
      const u = { id: s.units.length, iid: leaderIid, c: idx(d.leader), o: p, sq, k: 'L', v: 0, st: 0, a: 0, mt: 0, sh: 0 };
      s.units.push(u); s.board[sq] = u.id;
      s.p.push({ resolve: cfg.resolve || BAL.resolve, cmd: 0, hand: [], deck, barrow: [], leader: u.id, mustered: 0, lmoved: 0, check: 0, timeouts: 0, started: 0 });
    }
    // R2: who goes first is random (unless the config says)
    s.first = cfg.first != null ? cfg.first : (rand(s) < 0.5 ? 0 : 1);
    s.active = s.first;
    for (let p = 0; p < 2; p++) {
      shuffle(s, s.p[p].deck);
      draw(s, p, BAL.hand, null);
    }
    startTurn(s, null);
    return s;
  }

  /* ---------- small helpers ---------- */
  const unitAt = (s, sq) => { const id = s.board[sq]; return id >= 0 ? s.units[id] : null; };
  const shackled = (s, u) => u.sh >= s.turn;
  const canAct = (s, u) => !u.a && !shackled(s, u) && (u.mt !== s.turn || C[u.c].charge);
  function draw(s, p, k, ev) {
    const P = s.p[p];
    let drawn = 0;
    while (drawn < k && P.deck.length) { P.hand.push(P.deck.pop()); drawn++; }
    if (ev && drawn) ev.push({ e: 'draw', p, n: drawn, cards: P.hand.slice(P.hand.length - drawn).map(i => s.cards[i]) });
  }
  function knightsOf(s, p) { let k = 0, t = 0; for (const u of s.units) if (u && u.o === p) { if (u.k === 'K') k++; else if (u.k === 'S' || u.k === 'E') t++; } return [k, t]; }

  /* ---------- stats (R13: printed → Arms → terrain → triangle and traits → Oaths → effects → set; never below 0) ---------- */
  function terrainMod(c, t) {
    if (c.dom >= 0 && c.dom === t) return BAL.terrain;
    if (c.dom >= 0 && HINDERS[t] === c.dom) return -BAL.terrain;
    if (t === T_MIRE && (c.tr & TR_WRAITH)) return BAL.wraithMire;
    return 0;
  }
  // which: 0 Might, 1 Counter. sq: the square the card stands on (R14). foe: the other side of a clash (unit) or null.
  // mods: optional array that gets the breakdown for the clash preview and events.
  function stat(s, u, which, sq, foe, mods) {
    const c = C[u.c];
    let v = which ? c.ctr : c.might;
    if (mods) mods.push({ src: which ? 'counter' : 'might', n: v });
    const add = (src, n) => { if (n) { v += n; if (mods) mods.push({ src, n }); } };
    add('arms', 0);                                   // Arms: WP2
    add('terrain', terrainMod(c, s.terrain[sq]));
    if (foe) {
      const f = C[foe.c];
      if (foe.k === 'K' && c.cls >= 0 && f.cls >= 0) {
        if (BEATS[c.cls] === f.cls) add('triangle', BAL.triangle);
        else if (BEATS[f.cls] === c.cls) add('triangle', -BAL.triangle);
      }
      if ((c.tr & TR_PIKE) && (f.tr & TR_MOUNTED) && foe.k === 'K') add('pike', BAL.pikeVsMounted);
      if ((c.tr & TR_SIEGE) && foe.k === 'L') add('siege', BAL.siegeVsLeader);
      if (c.cls === C_FAITH && (f.tr & TR_UNDEAD) && foe.k === 'K') add('faith', BAL.faithVsUndead);
    }
    if (which && (c.tr & TR_HEAVY)) add('heavy', BAL.heavyCounter);
    add('oath', 0);                                   // Oaths: WP2
    add('effect', 0);                                 // card effects: WP2
    return v < 0 ? 0 : v;
  }
  // R11: a non-Wraith knight with Might ≥ the threshold (after modifiers) sinks in the Mire; Heavy always sinks.
  function wouldSink(s, u, sq) {
    if (s.terrain[sq] !== T_MIRE || u.k !== 'K') return false;
    const c = C[u.c];
    if (c.tr & TR_WRAITH) return false;
    return !!(c.tr & TR_HEAVY) || stat(s, u, 0, sq, null, null) >= BAL.mireThreshold;
  }
  function moveRange(s, u) {
    if (u.k === 'L') return BAL.leaderMove;
    const c = C[u.c];
    let r = c.cls === C_WING ? BAL.moveWinged : (c.tr & TR_MOUNTED) ? BAL.moveMounted : BAL.moveFoot;
    if (!u.v && c.dom >= 0 && c.dom === s.terrain[u.sq]) r += BAL.homeMove;   // veiled knights never get the terrain move bonus
    return r > BAL.moveCap ? BAL.moveCap : r;
  }
  const isFlyer = u => u.k === 'K' && C[u.c].cls === C_WING;
  const isMounted = u => u.k === 'K' && !!(C[u.c].tr & TR_MOUNTED) && C[u.c].cls !== C_WING;

  /* ---------- knight moves: calls out(to, via) for each destination (via = -1) and engage (via = square engaged from) ---------- */
  // R7: orthogonal steps only, never through a card; Winged fly over cards and Ramparts. R8: entering an enemy ends the move.
  function knightMoves(s, u, out) {
    const n = s.n, g = geo(n), start = u.sq, r = moveRange(s, u);
    if (isFlyer(u)) {
      for (let sq = 0; sq < n * n; sq++) {
        if (sq === start) continue;
        const d = manhattan(start, sq, n);
        if (d > r) continue;
        const t = s.board[sq];
        if (t < 0) { if (s.terrain[sq] !== T_RAMPART) out(sq, -1); continue; }
        const e = s.units[t];
        if (e.o === u.o) continue;
        // engage from a square it could stand on (or its own), one step short of the target
        for (const v of g.orth[sq]) {
          if (manhattan(start, v, n) > r - 1) continue;
          if (v === start || (s.board[v] < 0 && s.terrain[v] !== T_RAMPART)) out(sq, v);
        }
      }
      return;
    }
    if (isMounted(u)) {          // straight lines
      const rr = (start / n) | 0, cc = start % n;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let cur = start;
        for (let k = 1; k <= r; k++) {
          const nr = rr + dr * k, nc = cc + dc * k;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
          const sq = nr * n + nc, t = s.board[sq];
          if (t >= 0) { if (s.units[t].o !== u.o) out(sq, cur); break; }
          if (s.terrain[sq] === T_RAMPART) break;
          out(sq, -1);
          if (wouldSink(s, u, sq)) break;
          cur = sq;
        }
      }
      return;
    }
    // on foot: breadth-first, never through cards or Ramparts, and not on past a Mire square it would sink in
    DIST.fill(-1, 0, n * n);
    let qh = 0, qt = 0;
    QUEUE[qt++] = start; DIST[start] = 0;
    while (qh < qt) {
      const sq = QUEUE[qh++], d = DIST[sq];
      if (d >= r) continue;
      for (const nb of g.orth[sq]) {
        const t = s.board[nb];
        if (t >= 0) { if (s.units[t].o !== u.o) out(nb, sq); continue; }
        if (s.terrain[nb] === T_RAMPART || DIST[nb] >= 0) continue;
        DIST[nb] = d + 1;
        out(nb, -1);
        if (!wouldSink(s, u, nb)) QUEUE[qt++] = nb;
      }
    }
  }
  // the path a knight takes to `to` (for events and step checks): squares after the start, in order
  function pathTo(s, u, to) {
    const n = s.n, g = geo(n), start = u.sq;
    if (to === start) return [];
    if (isFlyer(u) || isMounted(u)) {         // straight, or an L for flyers (columns first)
      const path = []; let cur = start;
      while (cur !== to) {
        const cc = cur % n, tc = to % n;
        if (cc !== tc) cur += tc > cc ? 1 : -1; else cur += ((to / n) | 0) > ((cur / n) | 0) ? n : -n;
        path.push(cur);
      }
      return path;
    }
    DIST.fill(-1, 0, n * n);
    let qh = 0, qt = 0;
    QUEUE[qt++] = start; DIST[start] = 0;
    while (qh < qt) {
      const sq = QUEUE[qh++];
      if (sq === to) break;
      for (const nb of g.orth[sq]) {
        if (DIST[nb] >= 0 || s.terrain[nb] === T_RAMPART) continue;
        if (nb !== to && (s.board[nb] >= 0 || wouldSink(s, u, nb))) continue;
        DIST[nb] = DIST[sq] + 1; PREV[nb] = sq; QUEUE[qt++] = nb;
      }
    }
    const path = [];
    for (let cur = to; cur !== start; cur = PREV[cur]) path.push(cur);
    return path.reverse();
  }

  /* ---------- R31: a Leader with no square to move to and none to muster into ---------- */
  function boxed(s, p) {
    const L = s.units[s.p[p].leader], g = geo(s.n);
    for (const nb of g.orth[L.sq]) {
      const t = s.terrain[nb];
      if (t === T_RAMPART || t === T_MIRE) continue;
      const o = s.board[nb];
      if (o < 0 || s.units[o].o === p) return false;     // empty, or a friendly card it can step onto (R9)
    }
    for (const sq of g.ring[L.sq]) if (s.board[sq] < 0 && s.terrain[sq] !== T_RAMPART && s.terrain[sq] !== T_MIRE) return false;
    return true;
  }

  /* ---------- legal actions ---------- */
  // Actions: { t: 'muster'|'set', iid, sq } { t: 'lmove', sq } { t: 'move', u, to, via } (via ≥ 0: an Engage from that square)
  //          { t: 'unveil', u } { t: 'stance', u } { t: 'breach', u, sq } { t: 'end' }   (not offered: 'timeout', 'concede')
  function legal(s, p) {
    const out = [];
    if (s.over || p !== s.active) return out;
    const P = s.p[p], g = geo(s.n), L = s.units[P.leader];
    // muster / set (R4: once a turn, into the ring around the Leader as it stands now; R25 caps)
    if (!P.mustered) {
      const [nk, nt] = knightsOf(s, p);
      const seen = new Set();
      for (const iid of P.hand) {
        const ci = s.cards[iid], c = C[ci];
        if (seen.has(ci)) continue;
        seen.add(ci);
        const isK = c.k === 'K';
        if (isK ? nk >= BAL.fieldKnights || c.cmd > P.cmd : (c.k === 'S' || c.k === 'E') ? nt >= BAL.fieldSets : true) continue;
        for (const sq of g.ring[L.sq]) {
          if (s.board[sq] >= 0 || s.terrain[sq] === T_RAMPART || s.terrain[sq] === T_MIRE) continue;
          out.push({ t: isK ? 'muster' : 'set', iid, sq });
        }
      }
    }
    // Leader move (R4, R9: may step onto its own card; never into the Mire or onto a Rampart or an enemy)
    if (!P.lmoved) for (const sq of g.orth[L.sq]) {
      const t = s.terrain[sq];
      if (t === T_RAMPART || t === T_MIRE) continue;
      const o = s.board[sq];
      if (o >= 0 && s.units[o].o !== p) continue;
      out.push({ t: 'lmove', sq });
    }
    // knights (R3: one action each)
    for (const u of s.units) {
      if (!u || u.o !== p || u.k !== 'K' || !canAct(s, u)) continue;
      knightMoves(s, u, (to, via) => out.push(via < 0 ? { t: 'move', u: u.id, to } : { t: 'move', u: u.id, to, via }));
      if (u.v) out.push({ t: 'unveil', u: u.id });
      out.push({ t: 'stance', u: u.id });
      if (C[u.c].tr & TR_SIEGE) for (const nb of g.orth[u.sq]) if (s.terrain[nb] === T_RAMPART) out.push({ t: 'breach', u: u.id, sq: nb });
    }
    out.push({ t: 'end' });
    return out;
  }
  const keyOf = (s, a) => a.t === 'muster' || a.t === 'set' ? `${a.t}|${s.cards[a.iid]}|${a.sq}` : `${a.t}|${a.u}|${a.to}|${a.via == null ? -1 : a.via}|${a.sq}`;
  function isLegal(s, a) {
    if (a.t === 'concede') return a.p === 0 || a.p === 1;
    if (s.over) return false;
    if (a.t === 'timeout') return true;
    if ((a.t === 'muster' || a.t === 'set') && !s.p[s.active].hand.includes(a.iid)) return false;
    const k = keyOf(s, a);
    for (const b of legal(s, s.active)) if (keyOf(s, b) === k) return true;
    return false;
  }

  /* ---------- apply ---------- */
  function clone(s) {
    const units = new Array(s.units.length);
    for (let i = 0; i < units.length; i++) { const u = s.units[i]; units[i] = u && { ...u }; }
    return {
      ...s, terrain: s.terrain.slice(), board: s.board.slice(), units, cards: s.cards,  // cards[] never changes after newMatch: shared
      p: s.p.map(P => ({ ...P, hand: P.hand.slice(), deck: P.deck.slice(), barrow: P.barrow.slice() })),
    };
  }
  function apply(s, a, opts) {
    if (!(opts && opts.trusted) && !isLegal(s, a)) throw new Error('illegal action ' + JSON.stringify(a));
    const ns = clone(s), events = [];
    step(ns, a, events);
    return { state: ns, events };
  }
  // mutates s; ev is an array or null (the sim passes null and allocates no events)
  function step(s, a, ev) {
    const p = s.active, P = s.p[p];
    switch (a.t) {
      case 'muster': case 'set': {
        const ci = s.cards[a.iid], c = C[ci];
        P.hand.splice(P.hand.indexOf(a.iid), 1);
        if (a.t === 'muster') P.cmd -= c.cmd;
        const u = { id: s.units.length, iid: a.iid, c: ci, o: p, sq: a.sq, k: c.k, v: 1, st: 0, a: 0, mt: s.turn, sh: 0 };
        s.units.push(u); s.board[a.sq] = u.id;
        P.mustered = 1;
        if (ev) ev.push({ e: a.t, u: u.id, p, sq: a.sq, card: ci, cmd: P.cmd });
        break;
      }
      case 'lmove': {
        const L = s.units[P.leader], o = s.board[a.sq];
        if (o >= 0) fall(s, s.units[o], 'trampled', ev);       // R9
        s.board[L.sq] = -1; const from = L.sq; L.sq = a.sq; s.board[a.sq] = L.id;
        P.lmoved = 1;
        if (ev) ev.push({ e: 'move', u: L.id, path: [from, a.sq] });
        break;
      }
      case 'move': moveKnight(s, s.units[a.u], a.to, a.via == null ? -1 : a.via, ev); break;
      case 'unveil': { const u = s.units[a.u]; u.v = 0; u.a = 1; if (ev) ev.push({ e: 'unveil', u: u.id, card: u.c, st: u.st }); break; }
      case 'stance': { const u = s.units[a.u]; u.st ^= 1; u.a = 1; if (ev) ev.push({ e: 'stance', u: u.id, st: u.st }); break; }
      case 'breach': { const u = s.units[a.u]; u.a = 1; s.terrain[a.sq] = T_OPEN; if (ev) ev.push({ e: 'breach', u: u.id, sq: a.sq }); break; }
      case 'end': P.timeouts = 0; endTurn(s, ev); break;
      case 'timeout':   // R35: running out of time ends the turn; three in a row forfeits
        P.timeouts++;
        if (ev) ev.push({ e: 'timeout', p, n: P.timeouts });
        if (P.timeouts >= BAL.timeouts) { finish(s, 1 - p, 'timeout', ev); break; }
        endTurn(s, ev); break;
      case 'concede': finish(s, 1 - a.p, 'concede', ev); break;
      default: throw new Error('unknown action ' + a.t);
    }
    checkResolve(s, ev);
  }

  function place(s, u, sq) { s.board[u.sq] = -1; u.sq = sq; s.board[sq] = u.id; }
  function fall(s, u, why, ev) {
    s.board[u.sq] = -1; s.units[u.id] = null;
    s.p[u.o].barrow.push(u.iid);
    if (ev) ev.push({ e: 'fall', u: u.id, card: u.c, sq: u.sq, why });
  }
  function damage(s, p, n, ev) {
    if (n <= 0) return;
    s.p[p].resolve -= n;
    if (ev) ev.push({ e: 'damage', p, n, resolve: s.p[p].resolve });
  }
  function unveilFree(s, u, ev) { if (u.v) { u.v = 0; if (ev) ev.push({ e: 'unveil', u: u.id, card: u.c, st: u.st, free: 1 }); } }

  function moveKnight(s, u, to, via, ev) {
    u.a = 1;
    if (u.st) { u.st = 0; if (ev) ev.push({ e: 'stance', u: u.id, st: 0 }); }      // moving switches Counter to Advance
    const dest = via >= 0 ? via : to;
    const path = dest === u.sq ? [] : pathTo(s, u, dest);
    if (path.length) {
      const from = u.sq;
      place(s, u, dest);
      if (ev) ev.push({ e: 'move', u: u.id, path: [from, ...path] });
    }
    if (via < 0) { if (wouldSink(s, u, u.sq)) fall(s, u, 'sink', ev); return; }
    clash(s, u, s.units[s.board[to]], ev);
  }

  // R14–R19. a: attacker (on the square it engaged from), d: whatever stood on the target square.
  function clash(s, a, d, ev) {
    unveilFree(s, a, ev);
    const from = a.sq, to = d.sq;
    // a veiled Snare or Edict: erased, unless a Snare that springs when stepped on or engaged (R10; spring effects in WP2)
    if (d.k === 'S' || d.k === 'E') {
      const c = C[d.c];
      if (d.k === 'S' && (c.trigger === 'step' || c.trigger === 'engage')) { unveilFree(s, d, ev); if (ev) ev.push({ e: 'spring', u: d.id, card: d.c }); fall(s, d, 'sprung', ev); }
      else fall(s, d, 'erased', ev);
      if (!wouldSink(s, a, to)) { place(s, a, to); if (ev) ev.push({ e: 'move', u: a.id, path: [from, to] }); }
      return;
    }
    // R17: a Leader takes a direct hit; the attacker stays put
    if (d.k === 'L') {
      const mods = ev ? [] : null, A = stat(s, a, 0, from, d, mods);
      if (ev) ev.push({ e: 'clash', a: a.id, d: d.id, leader: 1, av: A, amods: mods });
      damage(s, d.o, A, ev);
      return;
    }
    // R15: the defender's "on unveil" effects resolve before the clash
    if (d.v) {
      unveilFree(s, d, ev);
      for (const fx of C[d.c].unveilFx) {
        if (fx.target !== 'attacker') continue;
        if (fx.do === 'destroy') { fall(s, a, 'effect', ev); return; }
        if (fx.do === 'shackle') { a.sh = s.turn + 2 * (fx.n || 1); if (ev) ev.push({ e: 'shackle', u: a.id, until: a.sh }); return; }   // pushed back: it stays on the square it engaged from
        if (fx.do === 'push' && pushAway(s, a, d.sq, ev)) return;
      }
    }
    const am = ev ? [] : null, dm = ev ? [] : null;
    const A = stat(s, a, 0, from, d, am), D = stat(s, d, d.st, to, a, dm);
    if (ev) ev.push({ e: 'clash', a: a.id, d: d.id, av: A, dv: D, dst: d.st, amods: am, dmods: dm });
    if (d.st === 0) {                 // Advance vs Advance
      if (A > D) { fall(s, d, 'clash', ev); damage(s, d.o, A - D, ev); advance(s, a, to, ev); }
      else if (D > A) { fall(s, a, 'clash', ev); damage(s, a.o, D - A, ev); }
      else { fall(s, a, 'clash', ev); fall(s, d, 'clash', ev); }        // R18: both fall, no damage
    } else {                          // Counter stance
      if (A > D) { fall(s, d, 'clash', ev); advance(s, a, to, ev); }
      else if (D > A) { fall(s, a, 'countered', ev); if (BAL.counterDamage) damage(s, a.o, D - A, ev); }
      else if (ev) ev.push({ e: 'repelled', u: a.id });                  // R18: nobody falls, the attacker stays back
    }
  }
  // R16: the winner moves in, unless it couldn't stand there
  function advance(s, a, to, ev) {
    if (s.terrain[to] === T_RAMPART || wouldSink(s, a, to)) return;
    const from = a.sq; place(s, a, to);
    if (ev) ev.push({ e: 'move', u: a.id, path: [from, to] });
  }
  // push u one square directly away from `away`; Heavy can't be pushed. → true if it moved.
  function pushAway(s, u, away, ev) {
    if (C[u.c].tr & TR_HEAVY) return false;
    const n = s.n, dr = Math.sign(((u.sq / n) | 0) - ((away / n) | 0)), dc = Math.sign((u.sq % n) - (away % n));
    const r = ((u.sq / n) | 0) + dr, c = (u.sq % n) + dc;
    if (r < 0 || r >= n || c < 0 || c >= n) return false;
    const sq = r * n + c;
    if (s.board[sq] >= 0 || s.terrain[sq] === T_RAMPART) return false;
    const from = u.sq; place(s, u, sq);
    if (ev) ev.push({ e: 'push', u: u.id, path: [from, sq] });
    if (wouldSink(s, u, sq)) fall(s, u, 'sink', ev);
    return true;
  }

  /* ---------- turns ---------- */
  function endTurn(s, ev) {
    const p = s.active;
    // end-of-turn Oaths (Second Wind…): WP2
    // R31: checkmate
    for (let q = 0; q < 2 && !s.over; q++) {
      const Q = s.p[q];
      if (!boxed(s, q)) { Q.check = 0; continue; }
      if (Q.check && q === p && Q.check < s.turn) { finish(s, 1 - q, 'checkmate', ev); return; }
      if (!Q.check) { Q.check = s.turn; if (ev) ev.push({ e: 'check', p: q }); }
    }
    if (ev) ev.push({ e: 'end', p, turn: s.turn });
    // R34: turn limit
    if (s.turn >= BAL.turnLimit) { turnLimit(s, ev); return; }
    s.turn++;
    s.active = 1 - p;
    startTurn(s, ev);
  }
  // R1: Shackles tick (they're stored as "until the end of turn N", so nothing to do), refill, Command, start-of-turn effects
  function startTurn(s, ev) {
    const p = s.active, P = s.p[p];
    for (const u of s.units) if (u && u.o === p) u.a = 0;
    P.mustered = 0; P.lmoved = 0;
    if (ev) ev.push({ e: 'turn', p, turn: s.turn });
    draw(s, p, BAL.hand - P.hand.length, ev);
    // R2: no gain on a player's first turn: the first player starts on cmdStart, the second on secondCommand
    if (!P.started) { P.started = 1; P.cmd = p === s.first ? BAL.cmdStart : BAL.secondCommand; }
    else P.cmd = Math.min(BAL.cmdMax, P.cmd + BAL.cmdGain);
    if (ev) ev.push({ e: 'command', p, cmd: P.cmd });
    // start-of-turn effects (R30 order): WP2
    // R32: deck and hand both empty
    if (BAL.deckOut && !P.deck.length && !P.hand.length) finish(s, 1 - p, 'deckout', ev);
  }
  function boardDC(s, p) { let t = 0; for (const u of s.units) if (u && u.o === p && u.k === 'K') t += C[u.c].dc; return t; }
  function turnLimit(s, ev) {
    const r0 = s.p[0].resolve, r1 = s.p[1].resolve;
    if (r0 !== r1) return finish(s, r0 > r1 ? 0 : 1, 'turns', ev);
    const d0 = boardDC(s, 0), d1 = boardDC(s, 1);
    if (d0 !== d1) return finish(s, d0 > d1 ? 0 : 1, 'turns', ev);
    finish(s, 2, 'turns', ev);
  }
  // R33: both at 0 at once is a draw
  function checkResolve(s, ev) {
    if (s.over) return;
    const z0 = s.p[0].resolve <= 0, z1 = s.p[1].resolve <= 0;
    if (z0 && z1) finish(s, 2, 'resolve', ev);
    else if (z0 || z1) finish(s, z0 ? 1 : 0, 'resolve', ev);
  }
  function finish(s, winner, reason, ev) {
    if (s.over) return;
    s.over = 1; s.winner = winner; s.reason = reason;
    if (ev) ev.push({ e: 'over', winner, reason });
  }

  /* ---------- view: what player p may see (R20–R22) ---------- */
  function view(s, p) {
    const units = [];
    for (const u of s.units) {
      if (!u) continue;
      if (u.o === p || !u.v) units.push({ ...u });
      else units.push({ id: u.id, o: u.o, sq: u.sq, v: 1 });      // veiled: no kind, card or stance
    }
    return {
      n: s.n, turn: s.turn, active: s.active, first: s.first, over: s.over, winner: s.winner, reason: s.reason, me: p,
      size: s.size, cap: s.cap, terrain: s.terrain.slice(), board: s.board.slice(), units,
      p: s.p.map((P, q) => ({
        resolve: P.resolve, cmd: P.cmd, handCount: P.hand.length, deckCount: P.deck.length,
        barrow: P.barrow.map(i => s.cards[i]), leader: P.leader, mustered: P.mustered, lmoved: P.lmoved, check: P.check, timeouts: P.timeouts,
        hand: q === p ? P.hand.map(i => ({ iid: i, card: s.cards[i] })) : null,
      })),
    };
  }
  // events as player p may see them
  function viewEvents(s, events, p) {
    const out = [];
    for (const e of events) {
      if ((e.e === 'muster' || e.e === 'set') && e.p !== p) out.push({ e: 'place', u: e.u, p: e.p, sq: e.sq });
      else if (e.e === 'draw' && e.p !== p) out.push({ e: 'draw', p: e.p, n: e.n });
      else if (e.e === 'stance' && s.units[e.u] && s.units[e.u].o !== p && s.units[e.u].v) out.push({ e: 'acted', u: e.u });
      else out.push(e);
    }
    return out;
  }

  /* ---------- replays, hashing ---------- */
  function hash(s) {
    const str = JSON.stringify(s);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  // replay = { cfg, seed, actions }
  function replay(r) {
    let s = newMatch(r.cfg, r.seed);
    for (const a of r.actions) s = apply(s, a).state;
    return s;
  }

  /* ---------- random play (sim, tests, bench) ---------- */
  function rng32(seed) { const o = { rng: seed >>> 0 }; return () => rand(o); }
  // a random legal deck: themed on 1–2 domains half the time
  function randomDeck(rnd, size = BAL.deckSize, cap = BAL.dcCap) {
    if (!C.length) prep();
    const knights = C.filter(c => c.k === 'K'), sets = C.filter(c => c.k === 'S' || c.k === 'E');
    for (let tries = 0; tries < 200; tries++) {
      const leader = knights[(rnd() * knights.length) | 0];
      const doms = rnd() < 0.5 ? [(rnd() * NDOMAIN) | 0, (rnd() * NDOMAIN) | 0] : null;
      const count = { [leader.i]: 1 }, cards = [];
      let guard = 0;
      while (cards.length < size && guard++ < 5000) {
        const pool = rnd() < 0.12 ? sets : knights;
        const c = pool[(rnd() * pool.length) | 0];
        if (doms && c.k === 'K' && !doms.includes(c.dom) && rnd() < 0.7) continue;
        if ((count[c.i] || 0) >= (c.legend ? BAL.legendCopies : BAL.copies)) continue;
        count[c.i] = (count[c.i] || 0) + 1; cards.push(c.id);
      }
      if (cards.length === size && deckLegal(cards, leader.id, size, cap).ok) return { leader: leader.id, cards };
    }
    throw new Error('could not build a legal random deck');
  }
  function testConfig(seed = 1, extra = {}) {
    const rnd = rng32(seed * 7919 + 17), maps = Object.keys(MAPS);
    return { map: maps[(rnd() * maps.length) | 0], decks: [randomDeck(rnd), randomDeck(rnd)], ...extra };
  }
  // plays a whole game with uniformly random legal actions, mutating in place (no events) → final state
  function randomGame(cfg, seed, opts = {}) {
    const s = newMatch(cfg, seed), rnd = rng32(seed ^ 0x9e3779b9), log = opts.log ? [] : null;
    let guard = 0;
    while (!s.over) {
      if (++guard > 100000) throw new Error('random game did not end');
      const L = legal(s, s.active), a = L[(rnd() * L.length) | 0];
      if (log) log.push(a);
      step(s, a, null);
      if (opts.check) check(s);
    }
    if (log) s.log = log;
    return s;
  }
  // invariants (tests and the sim's CHECK mode)
  function check(s) {
    const fail = m => { throw new Error('invariant: ' + m + ' (turn ' + s.turn + ')'); };
    const nb = s.n * s.n;
    for (let sq = 0; sq < nb; sq++) {
      const id = s.board[sq];
      if (id >= 0 && (!s.units[id] || s.units[id].sq !== sq)) fail('board/unit mismatch at ' + sqName(sq, s.n));
      if (id >= 0 && s.terrain[sq] === T_RAMPART) fail('a card on a Rampart');
    }
    for (let p = 0; p < 2; p++) {
      const [k, t] = knightsOf(s, p), P = s.p[p];
      if (k > BAL.fieldKnights || t > BAL.fieldSets) fail('field cap');
      if (P.cmd < 0 || P.cmd > BAL.cmdMax) fail('Command out of range');
      if (P.hand.length > BAL.hand) fail('hand too big');
      if (!s.units[P.leader]) fail('Leader gone');
      if (s.terrain[s.units[P.leader].sq] === T_MIRE) fail('Leader in the Mire');
    }
    let cards = 0;
    for (const P of s.p) cards += P.hand.length + P.deck.length + P.barrow.length;
    for (const u of s.units) if (u && u.k !== 'L') cards++;
    if (cards !== s.cards.length - 2) fail('cards lost or duplicated');
  }

  /* ---------- dev and test helpers (also used by the dev panel) ---------- */
  const dev = {
    // put a card on the board: opts { veiled = 1, stance = 0, mustered = 0 (turn), acted = 0 }
    place(s, cardId, owner, sq, opts = {}) {
      if (typeof sq === 'string') sq = sqOf(sq, s.n);
      if (s.board[sq] >= 0) throw new Error('square taken ' + sqName(sq, s.n));
      const ci = idx(cardId);
      s.cards.push(ci);
      const u = { id: s.units.length, iid: s.cards.length - 1, c: ci, o: owner, sq, k: C[ci].k, v: opts.veiled == null ? 1 : +opts.veiled, st: opts.stance | 0, a: opts.acted | 0, mt: opts.mustered | 0, sh: opts.shackled | 0 };
      s.units.push(u); s.board[sq] = u.id;
      return u;
    },
    moveLeader(s, p, sq) { if (typeof sq === 'string') sq = sqOf(sq, s.n); place(s, s.units[s.p[p].leader], sq); },
    terrain(s, sq, ch) { if (typeof sq === 'string') sq = sqOf(sq, s.n); s.terrain[sq] = TERRAIN_BY_CH[ch]; },
    fillTerrain(s, ch) { s.terrain.fill(TERRAIN_BY_CH[ch]); },
    // gives a card to a hand (a new instance)
    give(s, p, cardId) { s.cards.push(idx(cardId)); s.p[p].hand.push(s.cards.length - 1); return s.cards.length - 1; },
  };

  return {
    prep, card: i => C[i], cardIndex: id => IX[id], cards: () => C, dc: c => dcOf(typeof c === 'object' ? c : C[idx(c)]), leaderCost: c => leaderCostOf(typeof c === 'object' ? c : C[idx(c)]),
    deckDC, deckLegal, newMatch, legal, isLegal, apply, step, clone, view, viewEvents, hash, replay,
    stat, moveRange, boxed, wouldSink, unitAt, sqName, sqOf, geo,
    randomDeck, testConfig, randomGame, check, rng32, dev,
  };
})();
