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
                  v (veiled 0/1), st (stance: 0 Advance, 1 Counter), a (acted this turn), mt (turn mustered), sh (Shackled to the end of turn sh),
                  ar (iid of its Arms, -1 none), bm/bc (lasting effect bonus to Might/Counter),
                  tm/tc/sv/tu (this turn's effect bonus and "set to" value, -1 none, valid while tu ≥ turn), sp (turn a Snare last sprang) }
     p[0..1]      { resolve, rmax (starting Resolve), cmd, hand[iid], deck[iid] (top = last), barrow[iid], leader (unit id),
                    mustered, lmoved, check, timeouts, started }

   Effects (WP2) are read from the card data (see the vocabulary at the top of cards.js), never per-card code.
   Triggered effects go into a queue that resolves in R30's order: the player whose turn it isn't first, then each
   side in reading order from its own back row.
   ========================================================= */
const Rules = (() => {

  /* ---------- the ability vocabulary ---------- */
  const ONS = { unveil: 1, engage: 1, muster: 1, fall: 1, turnStart: 1 };
  const VERBS = { buff: 1, shackle: 1, push: 1, draw: 1, destroy: 1, raise: 1, terrain: 1, unveil: 1 };
  const TARGETS = { self: 1, attacker: 1, defender: 1, foe: 1, ally: 1, foes: 1, allies: 1, owner: 1, square: 1 };
  const NEEDS = { foe: 1, ally: 2, square: 3 };            // Edict targets chosen when cast
  const TRIGGERS = { step: 1, engage: 1, muster: 1, near: 1, turn: 1 };
  const NDEF = { buff: 0, shackle: 1, push: 1, draw: 1, destroy: 0, raise: Infinity, terrain: 0, unveil: 0 };
  const SCOPED = { rally: 1, bulwark: 1, march: 1, quarter: 1, dread: 1, chains: 1, smite: 1 };
  const FOE_OATH = { dread: 1, chains: 1, smite: 1 };
  const ALL_MASK = 0x3f7f;                                 // domain bits 0–6, class bits 8–13
  const NONE = [];
  // "whole numbers only, round up" (PLAN "Number scale"): up to a multiple of BAL.statStep, the smallest stat step (1; SCALE=k makes it k)
  const roundUp = x => Math.ceil(x / BAL.statStep) * BAL.statStep;

  /* ---------- cards: prepared from CARDS into numeric fields ---------- */
  let C = [];                 // prepared cards, same index as CARDS
  const IX = {};              // card id → index
  let SEEN = new Int32Array(0), seenStamp = 0;   // per-card marks for deduping legal() (no allocation)
  function prep() {
    C = CARDS.map((r, i) => {
      IX[r.id] = i;
      let tr = 0;
      for (const t of r.traits || []) { if (!TRAITS[t]) throw new Error(`${r.id}: unknown trait ${t}`); tr |= TRAITS[t]; }
      const dom = r.domain ? DOMAINS.indexOf(r.domain) : -1;
      if (r.domain && dom < 0) throw new Error(`${r.id}: unknown domain ${r.domain}`);
      const cls = r.cls ? CLASSES.indexOf(r.cls) : -1;
      if (r.cls && cls < 0) throw new Error(`${r.id}: unknown class ${r.cls}`);
      const k = { knight: 'K', snare: 'S', edict: 'E', arms: 'A' }[r.kind];
      if (!k) throw new Error(`${r.id}: unknown kind ${r.kind}`);
      const ab = r.abilities || [], fx = [];
      let charge = false, armM = 0, armC = 0, gtr = 0;
      for (const a of ab) {
        if (a === 'charge') { if (k !== 'K') throw new Error(`${r.id}: only knights Charge`); charge = true; continue; }
        if (!a || typeof a !== 'object') throw new Error(`${r.id}: unknown ability ${a}`);
        if (k === 'A') {
          if (a.do === 'buff') { const n = a.n | 0; if (a.stat !== 'counter') armM += n; if (a.stat !== 'might') armC += n; }
          else if (a.do === 'grant') { if (!TRAITS[a.trait]) throw new Error(`${r.id}: unknown trait ${a.trait}`); gtr |= TRAITS[a.trait]; }
          else throw new Error(`${r.id}: Arms only buff or grant`);
          continue;
        }
        fx.push(normFx(r, a, k));
      }
      const on = w => { const f = fx.filter(x => x.on === w); return f.length ? f : NONE; };
      let needs = 0;
      if (k === 'E') for (const f of fx) { const nd = NEEDS[f.target] || 0; if (nd) { if (needs && needs !== nd) throw new Error(`${r.id}: an Edict chooses one kind of target`); needs = nd; } }
      if (k === 'S' && !TRIGGERS[r.trigger]) throw new Error(`${r.id}: unknown Snare trigger ${r.trigger}`);
      const c = {
        i, id: r.id, kind: r.kind, k, dom, cls, tr, cmd: r.cmd | 0, might: r.might | 0, ctr: r.ctr | 0, legend: !!r.legend,
        km: (dom >= 0 ? 1 << dom : 0) | (cls >= 0 ? 1 << (8 + cls) : 0),
        charge, fx, unveilFx: on('unveil'), engageFx: on('engage'), musterFx: on('muster'), fallFx: on('fall'), startFx: on('turnStart'),
        needs, armM, armC, gtr, trigger: r.trigger || null, lasting: !!r.lasting, any: !!r.any,
        oaths: (r.oaths || []).map(parseOath), nAbil: ab.length, nTraits: (r.traits || []).length,
        dcOver: r.dcOver, lcOver: r.lcOver,
      };
      c.om = oathMap(c);
      return c;
    });
    for (const c of C) { c.dc = dcOf(c); c.lc = leaderCostOf(c); }
    SEEN = new Int32Array(C.length); seenStamp = 0;
  }
  function normFx(r, a, k) {
    if (!VERBS[a.do]) throw new Error(`${r.id}: unknown verb ${a.do}`);
    if (k === 'K' ? !ONS[a.on] : a.on) throw new Error(`${r.id}: ${k === 'K' ? 'a knight ability needs on: ' + Object.keys(ONS).join(' | ') : 'Snare and Edict abilities take no on'}`);
    const target = a.target || (a.do === 'draw' || a.do === 'raise' ? 'owner' : a.do === 'terrain' ? (k === 'E' ? 'square' : 'self') : null);
    if (!TARGETS[target]) throw new Error(`${r.id}: ${a.do} needs a target (${Object.keys(TARGETS).join(' | ')})`);
    if (k !== 'E' && NEEDS[target]) throw new Error(`${r.id}: only Edicts choose a target (${target})`);
    if ((a.do === 'draw' || a.do === 'raise') !== (target === 'owner')) throw new Error(`${r.id}: only draw and raise target the owner`);
    if (a.do === 'terrain' && target !== 'self' && target !== 'square') throw new Error(`${r.id}: terrain targets self or square`);
    let to = -1;
    if (a.do === 'terrain') { to = a.to === 'home' ? -2 : TERRAIN.findIndex(t => t.id === a.to); if (to === -1) throw new Error(`${r.id}: unknown terrain ${a.to}`); }
    if (a.do === 'buff' && a.n == null) throw new Error(`${r.id}: buff needs n`);
    return {
      on: a.on || '', do: a.do, target, n: a.n == null ? NDEF[a.do] : a.n,
      stat: a.stat === 'might' ? 1 : a.stat === 'counter' ? 2 : 0, perm: a.perm ? 1 : 0, set: a.set ? 1 : 0, max: a.max == null ? -1 : a.max, to,
    };
  }
  function parseOath(s) {
    const [id, scope = ''] = s.split(':');
    if (!OATHS[id]) throw new Error('unknown Oath ' + id);
    const parts = scope && scope !== 'all' ? scope.split('+') : [];
    for (const t of parts) if (DOMAINS.indexOf(t) < 0 && CLASSES.indexOf(t) < 0) throw new Error(`Oath ${s}: unknown scope ${t}`);
    return { id, scope: parts, all: scope === 'all' };
  }
  // a card's Oaths as it leads: scope masks for the scoped ones, 1 for the rest
  function oathMap(c) {
    const om = { rally: 0, bulwark: 0, march: 0, quarter: 0, dread: 0, chains: 0, smite: 0, steed: 0, wide: 0, ironwill: 0, wind: 0, scout: 0, pathfinder: 0, rearguard: 0, watch: 0 };
    for (const o of c.oaths) {
      let m = 0;
      if (o.all) m = ALL_MASK;
      else if (o.scope.length) for (const t of o.scope) { const d = DOMAINS.indexOf(t); m |= d >= 0 ? 1 << d : 1 << (8 + CLASSES.indexOf(t)); }
      else if (FOE_OATH[o.id]) m = c.cls >= 0 ? 1 << (8 + BEATS[c.cls]) : 0;
      else m = c.dom >= 0 ? 1 << c.dom : 0;
      om[o.id] = SCOPED[o.id] ? m : 1;
    }
    om.watch = om.scout || om.chains || om.smite ? 1 : 0;
    return om;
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
    return roundUp(sum);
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
  const cheb = (a, b, n) => Math.max(Math.abs((a % n) - (b % n)), Math.abs(((a / n) | 0) - ((b / n) | 0)));
  // R30: reading order from a player's own back row (left to right, back to front): a half turn for Player 2
  const readKey = (sq, o, n) => o === 0 ? sq : n * n - 1 - sq;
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
  function newUnit(s, iid, ci, o, sq, k, v, mt) {
    const u = { id: s.units.length, iid, c: ci, o, sq, k, v, st: 0, a: 0, mt, sh: 0, ar: -1, bm: 0, bc: 0, tm: 0, tc: 0, sv: -1, tu: 0, sp: 0 };
    s.units.push(u); s.board[sq] = u.id;
    return u;
  }
  // cfg: { map: id | { rows }, decks: [{ leader, cards }, { leader, cards }], size?, cap?, first?: 0|1, resolve?, noDeckCheck? }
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
      const u = newUnit(s, s.cards.length - 1, idx(d.leader), p, p === 0 ? mid : (n - 1) * n + mid, 'L', 0, 0);
      const res = cfg.resolve || BAL.resolve;
      s.p.push({ resolve: res, rmax: res, cmd: 0, hand: [], deck, barrow: [], leader: u.id, mustered: 0, lmoved: 0, check: 0, timeouts: 0, started: 0 });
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
  const alive = (s, u) => !!u && s.units[u.id] === u;
  const shackled = (s, u) => u.sh >= s.turn;
  // R5: a card may act the turn it's played (BAL.musterWeary brings back the old weariness, for the sim)
  const canAct = (s, u) => !u.a && !shackled(s, u) && (!BAL.musterWeary || u.mt !== s.turn);
  const OM = (s, p) => C[s.units[s.p[p].leader].c].om;      // the Oaths player p's Leader swears
  // traits with Arms' grants
  const trOf = (s, u) => C[u.c].tr | (u.ar >= 0 ? C[s.cards[u.ar]].gtr : 0);
  // Banner range (Chebyshev distance from the Leader: 3×3, or 5×5 with Wide Command)
  function inRange(s, p, sq) {
    const L = s.units[s.p[p].leader];
    return cheb(L.sq, sq, s.n) <= (C[L.c].om.wide ? BAL.wideRange : BAL.bannerRange);
  }
  function draw(s, p, k, ev) {
    const P = s.p[p];
    let drawn = 0;
    while (drawn < k && P.deck.length) { P.hand.push(P.deck.pop()); drawn++; }
    if (ev && drawn) ev.push({ e: 'draw', p, n: drawn, cards: P.hand.slice(P.hand.length - drawn).map(i => s.cards[i]) });
  }
  function knightsOf(s, p) { let k = 0, t = 0; for (const u of s.units) if (u && u.o === p) { if (u.k === 'K') k++; else if (u.k === 'S' || u.k === 'E') t++; } return [k, t]; }
  function knightCount(s, p) { let k = 0; for (const u of s.units) if (u && u.o === p && u.k === 'K') k++; return k; }
  // Quartermaster: same domain/class knights cost less Command
  function musterCost(s, p, c) {
    if (c.k !== 'K') return c.cmd;
    const q = (OM(s, p).quarter & c.km) ? BAL.quarter : 0;
    return c.cmd > q ? c.cmd - q : 0;
  }
  // Bulwark: a knight in its own Leader's Banner range, of the Oath's scope, ignores enemy Snares and Edicts
  function immune(s, w, srcOwner) {
    return w.o !== srcOwner && w.k === 'K' && !!(OM(s, w.o).bulwark & C[w.c].km) && inRange(s, w.o, w.sq);
  }

  /* ---------- stats (R13: printed → Arms → terrain → triangle and traits → Oaths → effects → set; never below 0) ---------- */
  function terrainMod(c, t, tr) {
    if (c.dom >= 0 && c.dom === t) return BAL.terrain;
    if (c.dom >= 0 && HINDERS[t] === c.dom) return -BAL.terrain;
    if (t === T_MIRE && (tr & TR_WRAITH)) return BAL.wraithMire;
    return 0;
  }
  // which: 0 Might, 1 Counter. sq: the square the card stands on (R14). foe: the other side of a clash (unit) or null.
  // mods: optional array that gets the breakdown for the clash preview and events.
  function stat(s, u, which, sq, foe, mods) {
    const c = C[u.c], tr = trOf(s, u);
    let v = which ? c.ctr : c.might;
    if (mods) mods.push({ src: which ? 'counter' : 'might', n: v });
    const add = (src, n) => { if (n) { v += n; if (mods) mods.push({ src, n }); } };
    if (u.ar >= 0) { const ac = C[s.cards[u.ar]]; add('arms', which ? ac.armC : ac.armM); }
    add('terrain', terrainMod(c, s.terrain[sq], tr));
    if (foe) {
      const f = C[foe.c], ftr = trOf(s, foe);
      if (foe.k === 'K' && c.cls >= 0 && f.cls >= 0) {
        if (BEATS[c.cls] === f.cls) add('triangle', BAL.triangle);
        else if (BEATS[f.cls] === c.cls) add('triangle', -BAL.triangle);
      }
      if ((tr & TR_PIKE) && (ftr & TR_MOUNTED) && foe.k === 'K') add('pike', BAL.pikeVsMounted);
      if ((tr & TR_SIEGE) && foe.k === 'L') add('siege', BAL.siegeVsLeader);
      if (c.cls === C_FAITH && (ftr & TR_UNDEAD) && foe.k === 'K') add('faith', BAL.faithVsUndead);
    }
    if (which && (tr & TR_HEAVY)) add('heavy', BAL.heavyCounter);
    if (u.k === 'K') {                                // Oaths: Rally (own Leader), Dread (the enemy Leader), in Banner range
      if ((OM(s, u.o).rally & c.km) && inRange(s, u.o, sq)) add('rally', BAL.rally);
      if ((OM(s, 1 - u.o).dread & c.km) && inRange(s, 1 - u.o, sq)) add('dread', -BAL.dread);
    }
    const now = u.tu >= s.turn;
    add('effect', (which ? u.bc : u.bm) + (now ? (which ? u.tc : u.tm) : 0));
    if (now && u.sv >= 0) { if (mods) mods.push({ src: 'set', n: u.sv - v }); v = u.sv; }
    return v < 0 ? 0 : v;
  }
  // R11: a non-Wraith knight with Might ≥ the threshold (after modifiers) sinks in the Mire; Heavy always sinks.
  function wouldSink(s, u, sq) {
    if (s.terrain[sq] !== T_MIRE || u.k !== 'K') return false;
    const tr = trOf(s, u);
    if (tr & TR_WRAITH) return false;
    return !!(tr & TR_HEAVY) || stat(s, u, 0, sq, null, null) >= BAL.mireThreshold;
  }
  const isFlyer = (s, u) => u.k === 'K' && (C[u.c].cls === C_WING || !!(trOf(s, u) & TR_WINGED));
  const isMounted = (s, u) => u.k === 'K' && !!(trOf(s, u) & TR_MOUNTED) && !isFlyer(s, u);
  // SHOWN: a veiled knight whose moves are being worked out as "move and unveil" (it gets a revealed knight's range)
  let SHOWN = -1;
  function moveRange(s, u) {
    if (u.k === 'L') return OM(s, u.o).steed ? BAL.steedMove : BAL.leaderMove;
    if (u.k !== 'K') return BAL.moveFoot;
    const c = C[u.c], shown = !u.v || u.id === SHOWN;
    let r = isFlyer(s, u) ? BAL.moveWinged : isMounted(s, u) ? BAL.moveMounted : BAL.moveFoot;
    // readings 32, 33: the home-terrain bonus (from the square it starts on) and Charge need the knight revealed,
    // or unveiling as it moves; a plain veiled move never gets them
    if (shown && c.dom >= 0 && c.dom === s.terrain[u.sq]) r += BAL.homeMove;
    if ((OM(s, u.o).march & c.km) && inRange(s, u.o, u.sq)) r += BAL.march;  // Forced March
    if (shown && c.charge && u.mt === s.turn) r += BAL.chargeMove;               // Charge: + move the turn it's mustered
    return r > BAL.moveCap ? BAL.moveCap : r;
  }

  /* ---------- knight moves: pushes { t: 'move', u, to } for each destination and { t: 'move', u, to, via } for each engage ---------- */
  // R7: orthogonal steps only, never through a card; Winged fly over cards and Ramparts. R8: entering an enemy ends the move.
  function knightMoves(s, u, acts) {
    const n = s.n, g = geo(n), start = u.sq, r = moveRange(s, u), id = u.id;
    const out = (to, via) => acts.push(via < 0 ? { t: 'move', u: id, to } : { t: 'move', u: id, to, via });
    if (isFlyer(s, u)) {            // every square within r steps (a diamond), row by row
      const sr = (start / n) | 0, sc = start % n;
      for (let dr = -r; dr <= r; dr++) {
        const rr = sr + dr;
        if (rr < 0 || rr >= n) continue;
        const span = r - (dr < 0 ? -dr : dr);
        for (let dc = -span; dc <= span; dc++) {
          const cc = sc + dc;
          if (cc < 0 || cc >= n || (!dr && !dc)) continue;
          const sq = rr * n + cc, t = s.board[sq];
          if (t < 0) { if (s.terrain[sq] !== T_RAMPART) out(sq, -1); continue; }
          if (s.units[t].o === u.o) continue;
          // engage from a square it could stand on (or its own), one step short of the target
          for (const v of g.orth[sq]) {
            if (manhattan(start, v, n) > r - 1) continue;
            if (v === start || (s.board[v] < 0 && s.terrain[v] !== T_RAMPART)) out(sq, v);
          }
        }
      }
      return;
    }
    if (isMounted(s, u)) {          // straight lines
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
    if (isFlyer(s, u) || isMounted(s, u)) {         // straight, or an L for flyers (columns first)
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
  // Leader moves (Swift Steed: 2): breadth-first over empty squares (never the Mire or a Rampart); it may end on its own card (R9).
  // Fills DIST (steps, -1 unreachable) and PREV; → nothing. The Leader's own square has DIST 0.
  function leaderReach(s, L, r) {
    const n = s.n, g = geo(n);
    DIST.fill(-1, 0, n * n);
    let qh = 0, qt = 0;
    QUEUE[qt++] = L.sq; DIST[L.sq] = 0;
    while (qh < qt) {
      const sq = QUEUE[qh++], d = DIST[sq];
      if (d >= r) continue;
      for (const nb of g.orth[sq]) {
        if (DIST[nb] >= 0) continue;
        const t = s.terrain[nb];
        if (t === T_RAMPART || t === T_MIRE) continue;
        const o = s.board[nb];
        if (o >= 0 && s.units[o].o !== L.o) continue;
        DIST[nb] = d + 1; PREV[nb] = sq;
        if (o < 0) QUEUE[qt++] = nb;          // never through a card, even its own
      }
    }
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
  // Rearguard: a friendly knight in the 8 squares round the Leader saves it from checkmate
  function rearguarded(s, p) {
    if (!OM(s, p).rearguard) return false;
    const L = s.units[s.p[p].leader];
    for (const sq of geo(s.n).ring[L.sq]) { const o = s.board[sq]; if (o >= 0 && s.units[o].o === p && s.units[o].k === 'K') return true; }
    return false;
  }

  /* ---------- legal actions ---------- */
  // Actions: { t: 'muster'|'set', iid, sq } { t: 'lmove', sq } { t: 'move', u, to, via } (via ≥ 0: an Engage from that square)
  //          { t: 'move', u, to, up: 1 } (a veiled knight moves, then unveils where it stops: one action)
  //          { t: 'unveil', u } { t: 'stance', u } { t: 'breach', u, sq } { t: 'end' }
  //          { t: 'cast', iid | u, tu?, tsq? } (an Edict from hand, or a set one by unveiling it; tu / tsq: its chosen target)
  //          { t: 'arm', iid, u } (Arms from hand onto a friendly knight in Banner range)
  //          (not offered: 'timeout', 'concede')
  const UPS = [];
  function legal(s, p) {
    const out = [];
    if (s.over || p !== s.active) return out;
    const P = s.p[p], g = geo(s.n), L = s.units[P.leader];
    // cards from hand: muster / set (R4: once a turn, into the ring round the Leader as it stands now; R25 caps),
    // Edicts (cast any time in your turn, no slot), Arms (Command, onto a knight in Banner range)
    let nk = 0, nt = 0;
    for (const u of s.units) if (u && u.o === p) { if (u.k === 'K') nk++; else if (u.k === 'S' || u.k === 'E') nt++; }
    const stamp = ++seenStamp;
    for (const iid of P.hand) {
      const ci = s.cards[iid], c = C[ci];
      if (SEEN[ci] === stamp) continue;
      SEEN[ci] = stamp;
      if (c.k === 'E') pushCasts(s, p, iid, -1, c, out);
      else if (c.k === 'A') {
        if (c.cmd > P.cmd) continue;
        for (const w of s.units) if (w && w.o === p && w.k === 'K' && inRange(s, p, w.sq)) out.push({ t: 'arm', iid, u: w.id });
        continue;
      }
      if (P.mustered) continue;
      const isK = c.k === 'K';
      if (isK ? nk >= BAL.fieldKnights || musterCost(s, p, c) > P.cmd : nt >= BAL.fieldSets) continue;
      for (const sq of g.ring[L.sq]) {
        if (s.board[sq] >= 0 || s.terrain[sq] === T_RAMPART || s.terrain[sq] === T_MIRE) continue;
        out.push({ t: isK ? 'muster' : 'set', iid, sq });
      }
    }
    // Leader move (R4, R9: may step onto its own card; never into the Mire or onto a Rampart or an enemy)
    if (!P.lmoved) {
      const r = moveRange(s, L);
      if (r === 1) {
        for (const sq of g.orth[L.sq]) {
          const t = s.terrain[sq];
          if (t === T_RAMPART || t === T_MIRE) continue;
          const o = s.board[sq];
          if (o >= 0 && s.units[o].o !== p) continue;
          out.push({ t: 'lmove', sq });
        }
      } else {
        leaderReach(s, L, r);
        for (let sq = 0; sq < s.n * s.n; sq++) if (DIST[sq] > 0) out.push({ t: 'lmove', sq });
      }
    }
    // cards on the board (R3: one action each)
    for (const u of s.units) {
      if (!u || u.o !== p || u.k === 'L' || !canAct(s, u)) continue;
      if (u.k === 'K') {
        knightMoves(s, u, out);
        // R6: a veiled knight may move and unveil where it stops, as one action (an engage unveils anyway). Its range is a
        // revealed knight's (home terrain from the square it starts on, Charge): readings 32, 33
        if (u.v) {
          UPS.length = 0; SHOWN = u.id;
          knightMoves(s, u, UPS);
          SHOWN = -1;
          for (const a of UPS) if (a.via == null) { a.up = 1; out.push(a); }
          UPS.length = 0;
        }
        if (u.v) out.push({ t: 'unveil', u: u.id });
        out.push({ t: 'stance', u: u.id });
        if (trOf(s, u) & TR_SIEGE) for (const nb of g.orth[u.sq]) if (s.terrain[nb] === T_RAMPART) out.push({ t: 'breach', u: u.id, sq: nb });
        continue;
      }
      // a set Snare or Edict moves 1 onto an empty square (never engages); a sprung (revealed) Snare can't move
      if (u.k === 'S' && !u.v) continue;
      for (const nb of g.orth[u.sq]) if (s.board[nb] < 0 && s.terrain[nb] !== T_RAMPART) out.push({ t: 'move', u: u.id, to: nb });
      if (u.k === 'E') pushCasts(s, p, -1, u.id, C[u.c], out);
    }
    out.push({ t: 'end' });
    return out;
  }
  // one cast action per possible target (R24)
  function pushCasts(s, p, iid, uid, c, out) {
    const mk = (tu, tsq) => {
      const a = uid >= 0 ? { t: 'cast', u: uid } : { t: 'cast', iid };
      if (tu >= 0) a.tu = tu;
      if (tsq >= 0) a.tsq = tsq;
      out.push(a);
    };
    if (c.needs === 0) mk(-1, -1);
    else if (c.needs === 3) {        // squares in Banner range
      const n = s.n, L = s.units[s.p[p].leader], r = C[L.c].om.wide ? BAL.wideRange : BAL.bannerRange, lr = (L.sq / n) | 0, lc = L.sq % n;
      for (let rr = lr - r; rr <= lr + r; rr++) if (rr >= 0 && rr < n) for (let cc = lc - r; cc <= lc + r; cc++) if (cc >= 0 && cc < n) mk(-1, rr * n + cc);
    }
    else for (const w of s.units) {
      if (!w || w.k === 'L' || w.id === uid) continue;
      if (c.needs === 1 ? w.o !== p : w.o === p && w.k === 'K') mk(w.id, -1);
    }
  }
  // the same action? (muster / set / cast / arm by card, not copy: two copies in hand are one choice)
  const opt = x => x == null ? -1 : x;
  function same(s, a, b) {
    if (a.t !== b.t) return false;
    switch (a.t) {
      case 'muster': case 'set': return a.sq === b.sq && s.cards[a.iid] === s.cards[b.iid];
      case 'arm': return a.u === b.u && s.cards[a.iid] === s.cards[b.iid];
      case 'cast':
        if (opt(a.tu) !== opt(b.tu) || opt(a.tsq) !== opt(b.tsq)) return false;
        return a.iid != null ? b.iid != null && s.cards[a.iid] === s.cards[b.iid] : a.u === b.u;
      default: return a.u === b.u && a.to === b.to && opt(a.via) === opt(b.via) && a.sq === b.sq && !a.up === !b.up;
    }
  }
  function isLegal(s, a) {
    if (a.t === 'concede') return a.p === 0 || a.p === 1;
    if (s.over) return false;
    if (a.t === 'timeout') return true;
    if ((a.t === 'muster' || a.t === 'set' || a.t === 'arm' || (a.t === 'cast' && a.iid != null)) && !s.p[s.active].hand.includes(a.iid)) return false;
    for (const b of legal(s, s.active)) if (same(s, a, b)) return true;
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
        if (a.t === 'muster') P.cmd -= musterCost(s, p, c);
        const u = newUnit(s, a.iid, ci, p, a.sq, c.k, 1, s.turn);
        P.mustered = 1;
        if (ev) ev.push({ e: a.t, u: u.id, p, sq: a.sq, card: ci, cmd: P.cmd });
        if (u.k === 'K') {
          // R30: the opponent's 'muster' Snares round the square, then the knight's own muster effects
          for (const sq of geo(s.n).ring[a.sq]) { const w = unitAt(s, sq); if (w && w.o !== p && w.k === 'S' && C[w.c].trigger === 'muster') queueSnare(s, w, u); }
          for (const fx of c.musterFx) queueFx(s, fx, u, u.sq, p, null);
        }
        break;
      }
      case 'lmove': leaderMove(s, P, a.sq, ev); break;
      case 'move': {
        const u = s.units[a.u];
        if (u.k === 'K') { moveKnight(s, u, a.to, a.via == null ? -1 : a.via, ev); if (a.up && alive(s, u)) unveilFree(s, u, ev, null, 1); }
        else { u.a = 1; const from = u.sq; place(s, u, a.to); if (ev) ev.push({ e: 'move', u: u.id, path: [from, a.to] }); stepped(s, u, from, ev); }
        break;
      }
      case 'unveil': { const u = s.units[a.u]; u.a = 1; unveilFree(s, u, ev, null, 1); break; }
      case 'stance': { const u = s.units[a.u]; u.st ^= 1; u.a = 1; if (ev) ev.push({ e: 'stance', u: u.id, st: u.st }); break; }
      case 'breach': { const u = s.units[a.u]; u.a = 1; s.terrain[a.sq] = T_OPEN; if (ev) ev.push({ e: 'breach', u: u.id, sq: a.sq }); break; }
      case 'cast': cast(s, p, a, ev); break;
      case 'arm': {
        const ci = s.cards[a.iid], w = s.units[a.u];
        P.hand.splice(P.hand.indexOf(a.iid), 1);
        P.cmd -= C[ci].cmd;
        if (w.ar >= 0) { P.barrow.push(w.ar); if (ev) ev.push({ e: 'unarm', u: w.id, card: s.cards[w.ar] }); }     // R26: one per knight
        w.ar = a.iid;
        if (ev) ev.push({ e: 'arm', u: w.id, p, card: ci, cmd: P.cmd });
        break;
      }
      case 'end': P.timeouts = 0; endTurn(s, ev); break;
      case 'timeout':   // R35: running out of time ends the turn; three in a row forfeits
        P.timeouts++;
        if (ev) ev.push({ e: 'timeout', p, n: P.timeouts });
        if (P.timeouts >= BAL.timeouts) { finish(s, 1 - p, 'timeout', ev); break; }
        endTurn(s, ev); break;
      case 'concede': finish(s, 1 - a.p, 'concede', ev); break;
      default: throw new Error('unknown action ' + a.t);
    }
    flush(s, ev);
    checkResolve(s, ev);
  }

  function place(s, u, sq) { s.board[u.sq] = -1; u.sq = sq; s.board[sq] = u.id; }
  function fall(s, u, why, ev, killer) {
    s.board[u.sq] = -1; s.units[u.id] = null;
    const P = s.p[u.o];
    P.barrow.push(u.iid);
    if (u.ar >= 0) P.barrow.push(u.ar);              // R26: Arms go with their knight
    if (ev) ev.push({ e: 'fall', u: u.id, card: u.c, sq: u.sq, why });
    if (u.k === 'K') for (const fx of C[u.c].fallFx) queueFx(s, fx, u, u.sq, u.o, killer || null);
  }
  function damage(s, p, n, ev) {
    if (n <= 0) return;
    s.p[p].resolve -= n;
    if (ev) ev.push({ e: 'damage', p, n, resolve: s.p[p].resolve });
  }
  // unveil for free (R6), or by choice (action = 1); a knight's unveil effects go into the queue.
  // other: the enemy that engaged it (target 'attacker'), or null.
  function unveilFree(s, u, ev, other, action) {
    if (!u.v) return;
    u.v = 0;
    if (ev) ev.push(action ? { e: 'unveil', u: u.id, card: u.c, st: u.st } : { e: 'unveil', u: u.id, card: u.c, st: u.st, free: 1 });
    if (u.k === 'K') for (const fx of C[u.c].unveilFx) queueFx(s, fx, u, u.sq, u.o, other);
  }

  /* ---------- the effect queue (R30) ---------- */
  // Entries: { sn (0 an effect, 1 a Snare springing), fx, src (unit), sq (where the source was), o (owner), other (unit|null), pri }
  const PEND = [];
  const pri = (s, o, sq) => (o === s.active ? 1000 : 0) + readKey(sq, o, s.n);
  function queueFx(s, fx, src, sq, o, other) { PEND.push({ sn: 0, fx, src, sq, o, other, pri: pri(s, o, sq) }); }
  // R23: a Snare springs on the opponent's turn (unless it says otherwise), at most once, a lasting one at most once a turn
  function queueSnare(s, w, other) {
    const c = C[w.c];
    if (w.o === s.active && !c.any) return;
    if (w.sp === s.turn) return;
    PEND.push({ sn: 1, fx: null, src: w, sq: w.sq, o: w.o, other, pri: pri(s, w.o, w.sq) });
  }
  function flush(s, ev) {
    while (PEND.length) {
      const batch = PEND.splice(0, PEND.length);
      if (batch.length > 1) batch.sort((x, y) => x.pri - y.pri);     // stable: ties keep queue order
      for (const t of batch) {
        if (t.sn) { spring(s, t.src, t.other, ev); continue; }
        if (t.fx.on !== 'fall' && !alive(s, t.src)) continue;         // its source is gone
        if (ev) ev.push({ e: 'effect', src: t.src.id, card: t.src.c, do: t.fx.do });
        resolveFx(s, t.fx, t.src, t.src.k === 'K' && alive(s, t.src) ? t.src.sq : t.sq, t.o, t.other, null, -1, t.src.k, ev);
      }
    }
  }
  function spring(s, w, other, ev) {
    if (!alive(s, w) || w.sp === s.turn) return;
    if (other && (!alive(s, other) || immune(s, other, w.o))) return;       // Bulwark: it doesn't spring
    if (!other && !foeInRing(s, w)) return;
    const c = C[w.c];
    w.sp = s.turn; w.v = 0;
    if (ev) ev.push({ e: 'spring', u: w.id, card: w.c, sq: w.sq });
    for (const fx of c.fx) resolveFx(s, fx, w, w.sq, w.o, other, null, -1, 'S', ev);
    if (!c.lasting && alive(s, w)) fall(s, w, 'sprung', ev, null);
  }
  function foeInRing(s, w) {
    for (const sq of geo(s.n).ring[w.sq]) { const o = s.board[sq]; if (o >= 0 && s.units[o].o !== w.o && s.units[o].k === 'K') return true; }
    return false;
  }

  /* ---------- resolving one effect ---------- */
  // src: the source unit (null for an Edict), srcSq: where it is, o: its owner, other: the enemy that set it off / it engages,
  // chosen / chosenSq: an Edict's target, kind: 'K' | 'S' | 'E' (Bulwark stops enemy Snares and Edicts)
  const TG = [];
  function resolveFx(s, fx, src, srcSq, o, other, chosen, chosenSq, kind, ev) {
    const n = s.n;
    switch (fx.do) {
      case 'draw': { const P = s.p[o], k = Math.min(fx.n, BAL.hand - P.hand.length); if (k > 0) draw(s, o, k, ev); else if (ev) ev.push({ e: 'fizzle', do: 'draw', why: 'full' }); return; }
      case 'raise': if (!raise(s, o, fx.n, src ? src.iid : -1, ev) && ev) ev.push({ e: 'fizzle', do: 'raise', why: 'none' }); return;
      case 'terrain': {
        const center = kind === 'E' ? chosenSq : srcSq;
        if (center < 0) return;
        let t = fx.to;
        if (t === -2) { const c = src ? C[src.c] : C[s.units[s.p[o].leader].c]; t = c.dom >= 0 ? c.dom : C[s.units[s.p[o].leader].c].dom; }
        for (let sq = 0; sq < n * n; sq++) if (manhattan(center, sq, n) <= fx.n) paint(s, sq, t, ev);
        return;
      }
    }
    // unit targets
    const tg = TG.length ? [] : TG;                   // reuse the scratch list unless it's busy (nested effects)
    tg.length = 0;
    switch (fx.target) {
      case 'self': if (alive(s, src)) tg.push(src); break;
      case 'attacker': case 'defender': if (alive(s, other)) tg.push(other); break;
      case 'foe': case 'ally': if (alive(s, chosen)) tg.push(chosen); break;
      case 'foes': case 'allies': {
        const foes = fx.target === 'foes';
        for (let i = 0; i < n * n; i++) {
          const sq = o === 0 ? i : n * n - 1 - i;     // reading order from the owner's back row
          const w = unitAt(s, sq);
          if (!w || w.k === 'L' || w === src) continue;
          if (foes ? w.o === o : w.o !== o || w.k !== 'K') continue;
          if (kind === 'E' ? !inRange(s, o, sq) : cheb(srcSq, sq, n) !== 1) continue;
          tg.push(w);
        }
        break;
      }
    }
    // nothing to act on: the chosen or triggering card is gone, or no card in reach (events only, so the sim pays nothing)
    if (!tg.length && ev) ev.push({ e: 'fizzle', do: fx.do, why: fx.target === 'foes' || fx.target === 'allies' ? 'none' : 'gone' });
    for (const w of tg) {
      if (!alive(s, w)) continue;
      if (kind !== 'K' && immune(s, w, o)) { if (ev) ev.push({ e: 'fizzle', u: w.id, do: fx.do, why: 'bulwark' }); continue; }
      switch (fx.do) {
        case 'buff': {
          if (w.k !== 'K') break;
          const m = fx.stat !== 2, c = fx.stat !== 1;
          if (fx.perm) { if (m) w.bm += fx.n; if (c) w.bc += fx.n; }
          else {
            if (w.tu < s.turn) { w.tm = 0; w.tc = 0; w.sv = -1; }
            w.tu = s.turn;
            if (fx.set) w.sv = fx.n; else { if (m) w.tm += fx.n; if (c) w.tc += fx.n; }
          }
          if (ev) ev.push({ e: 'buff', u: w.id, n: fx.n, stat: fx.stat, set: fx.set, perm: fx.perm });
          break;
        }
        case 'shackle': shackle(s, w, fx.n, ev); break;
        case 'push': {
          const away = kind === 'E' ? s.units[s.p[o].leader].sq : srcSq;
          for (let k = 0; k < fx.n && alive(s, w); k++) {
            const from = w.sq;
            if (!pushAway(s, w, away, ev)) { if (!k && ev) ev.push({ e: 'fizzle', u: w.id, do: 'push', why: trOf(s, w) & TR_HEAVY ? 'heavy' : 'blocked' }); break; }
            if (alive(s, w)) stepped(s, w, from, ev);
          }
          break;
        }
        case 'destroy':
          if (fx.max >= 0 && w.k === 'K' && stat(s, w, 0, w.sq, null, null) > fx.max) { if (ev) ev.push({ e: 'fizzle', u: w.id, do: 'destroy', why: 'strong' }); break; }
          fall(s, w, 'effect', ev, src);
          break;
        case 'unveil': unveilFree(s, w, ev, null, 0); break;
      }
    }
    tg.length = 0;
  }
  // R27: "Shackled n turns" lasts until the end of its owner's nth next turn; Wraiths are immune
  function shackle(s, w, turns, ev) {
    if (trOf(s, w) & TR_WRAITH) { if (ev) ev.push({ e: 'fizzle', u: w.id, do: 'shackle', why: 'wraith' }); return; }
    const until = (w.o === s.active ? s.turn + 2 : s.turn + 1) + 2 * (turns - 1);
    if (until > w.sh) w.sh = until;
    if (ev) ev.push({ e: 'shackle', u: w.id, until: w.sh });
  }
  function paint(s, sq, t, ev) {
    if (s.terrain[sq] === t) return;
    const o = s.board[sq];
    if (o >= 0 && (t === T_RAMPART || (t === T_MIRE && s.units[o].k === 'L'))) return;   // never under a card / a Leader
    s.terrain[sq] = t;
    if (ev) ev.push({ e: 'terrain', sq, t });
    if (o >= 0 && wouldSink(s, s.units[o], sq)) fall(s, s.units[o], 'sink', ev, null);
  }
  // the owner's latest knight in the Barrow with Command ≤ max comes back veiled into the Muster ring (first empty square in R30 order)
  function raise(s, p, max, exclude, ev) {
    const P = s.p[p];
    if (knightCount(s, p) >= BAL.fieldKnights) return false;
    let bi = -1;
    for (let i = P.barrow.length - 1; i >= 0; i--) {
      const iid = P.barrow[i], c = C[s.cards[iid]];
      if (c.k === 'K' && c.cmd <= max && iid !== exclude) { bi = i; break; }
    }
    if (bi < 0) return false;
    const L = s.units[P.leader];
    let best = -1, bk = Infinity;
    for (const sq of geo(s.n).ring[L.sq]) {
      if (s.board[sq] >= 0 || s.terrain[sq] === T_RAMPART || s.terrain[sq] === T_MIRE) continue;
      const k = readKey(sq, p, s.n);
      if (k < bk) { bk = k; best = sq; }
    }
    if (best < 0) return false;
    const iid = P.barrow.splice(bi, 1)[0], ci = s.cards[iid];
    const u = newUnit(s, iid, ci, p, best, 'K', 1, s.turn);
    if (s.active === p) u.a = 1;           // reading 28: a raised knight is wearied (no action the turn it rises)
    if (ev) ev.push({ e: 'raise', u: u.id, p, sq: best, card: ci });
    return true;
  }

  /* ---------- Edicts (R24) ---------- */
  function cast(s, p, a, ev) {
    const P = s.p[p];
    let iid, ci;
    if (a.u != null) {                 // a set Edict, cast by unveiling it (its action)
      const u = s.units[a.u];
      iid = u.iid; ci = u.c;
      s.board[u.sq] = -1; s.units[u.id] = null;
      if (ev) ev.push({ e: 'cast', p, card: ci, u: u.id, sq: u.sq, tu: a.tu, tsq: a.tsq });
    } else {
      iid = a.iid; ci = s.cards[iid];
      P.hand.splice(P.hand.indexOf(iid), 1);
      if (ev) ev.push({ e: 'cast', p, card: ci, tu: a.tu, tsq: a.tsq });
    }
    const chosen = a.tu != null ? s.units[a.tu] : null;
    for (const fx of C[ci].fx) resolveFx(s, fx, null, -1, p, null, chosen, a.tsq != null ? a.tsq : -1, 'E', ev);
    P.barrow.push(iid);
  }

  /* ---------- moving ---------- */
  function leaderMove(s, P, to, ev) {
    const L = s.units[P.leader], p = L.o, r = moveRange(s, L);
    let path;
    if (r === 1) path = [to];
    else { leaderReach(s, L, r); path = []; for (let cur = to; cur !== L.sq; cur = PREV[cur]) path.push(cur); path.reverse(); }
    const o = s.board[to];
    if (o >= 0) fall(s, s.units[o], 'trampled', ev, null);     // R9
    const om = OM(s, p), from = L.sq, dom = C[L.c].dom;
    let prev = from;
    for (const sq of path) {
      place(s, L, sq);
      if (om.pathfinder && dom >= 0) paint(s, prev, dom, ev);   // Pathfinder: squares it leaves become its domain
      prev = sq;
    }
    P.lmoved = 1;
    if (ev) ev.push({ e: 'move', u: L.id, path: [from, ...path] });
    if (om.watch) {
      const n = s.n, rr = om.wide ? BAL.wideRange : BAL.bannerRange;
      for (let i = 0; i < n * n; i++) {
        const sq = p === 0 ? i : n * n - 1 - i;
        const w = unitAt(s, sq);
        if (!w || w.o === p || w.k === 'L') continue;
        if (cheb(L.sq, sq, n) <= rr && cheb(from, sq, n) > rr) enterRange(s, p, w, ev);
      }
    }
  }
  // a card has just ended a step (a move, a push, moving in after a clash) on its square, coming from prev.
  // Fires the enemy Leader's "enters range" Oaths and 'near' Snares. → true if the card must stop (gone, moved or Shackled).
  function stepped(s, u, prev, ev) {
    const E = 1 - u.o, at = u.sq;
    if (OM(s, E).watch && inRange(s, E, at) && !inRange(s, E, prev)) enterRange(s, E, u, ev);
    if (u.k === 'K' && alive(s, u)) {
      for (const sq of geo(s.n).ring[at]) { const w = unitAt(s, sq); if (w && w.o === E && w.k === 'S' && C[w.c].trigger === 'near') queueSnare(s, w, u); }
    }
    if (PEND.length) flush(s, ev);
    return !alive(s, u) || u.sq !== at || u.sh >= s.turn;
  }
  // R28, R29: an enemy card enters player p's Banner range
  function enterRange(s, p, w, ev) {
    const om = OM(s, p);
    if (om.scout && w.v) { if (ev) ev.push({ e: 'oath', p, oath: 'scout', u: w.id }); unveilFree(s, w, ev, null, 0); }
    if (w.k !== 'K' || !alive(s, w)) return;
    const c = C[w.c];
    if (c.legend) return;
    if (om.chains & c.km) {
      if (ev) ev.push({ e: 'oath', p, oath: 'chains', u: w.id });
      unveilFree(s, w, ev, null, 0);
      shackle(s, w, BAL.chainsTurns, ev);
    }
    if ((om.smite & c.km) && alive(s, w) && stat(s, w, 0, w.sq, null, null) <= BAL.smite) {
      if (ev) ev.push({ e: 'oath', p, oath: 'smite', u: w.id });
      unveilFree(s, w, ev, null, 0);
      if (alive(s, w)) fall(s, w, 'smite', ev, null);
    }
  }

  function moveKnight(s, u, to, via, ev) {
    u.a = 1;
    if (u.st) { u.st = 0; if (ev) ev.push({ e: 'stance', u: u.id, st: 0 }); }      // moving switches Counter to Advance
    const dest = via >= 0 ? via : to;
    if (dest !== u.sq) {
      const path = pathTo(s, u, dest), from = u.sq;
      if (isFlyer(s, u)) {        // flies over: only where it lands counts
        place(s, u, dest);
        if (ev) ev.push({ e: 'move', u: u.id, path: [from, ...path] });
        if (wouldSink(s, u, dest)) { fall(s, u, 'sink', ev, null); return; }
        if (stepped(s, u, from, ev)) return;
      } else {
        let prev = from, mev = null;
        for (const sq of path) {
          place(s, u, sq);
          if (ev) { if (!mev) { mev = { e: 'move', u: u.id, path: [prev] }; ev.push(mev); } mev.path.push(sq); }
          if (wouldSink(s, u, sq)) { fall(s, u, 'sink', ev, null); return; }
          const n0 = ev ? ev.length : 0;
          if (stepped(s, u, prev, ev)) return;
          if (ev && ev.length !== n0) mev = null;      // something happened: a new move event for the rest
          prev = sq;
        }
      }
    }
    if (via < 0) return;
    const d = unitAt(s, to);              // an effect on the way may have moved or removed it
    if (d && d.o !== u.o) clash(s, u, d, ev);
  }

  // R10, R14–R19. a: attacker (on the square it engaged from), d: whatever stood on the target square.
  function clash(s, a, d, ev) {
    const from = a.sq, to = d.sq, g = geo(s.n);
    unveilFree(s, a, ev, null, 0);
    // R15 / R30: before the clash, the defender's side (its unveil effects, its Snares) then the attacker's engage effects
    if (d.k === 'S' && (C[d.c].trigger === 'step' || C[d.c].trigger === 'engage')) queueSnare(s, d, a);
    for (const sq of g.ring[to]) { const w = unitAt(s, sq); if (w && w.o === d.o && w.k === 'S' && C[w.c].trigger === 'engage') queueSnare(s, w, a); }
    if (d.k === 'K') unveilFree(s, d, ev, a, 0);
    for (const fx of C[a.c].engageFx) queueFx(s, fx, a, from, a.o, d);
    flush(s, ev);
    // the clash still happens unless the attacker was destroyed, moved or Shackled (it stays back, its action spent)
    const free = alive(s, a) && a.sq === from && a.sh < s.turn;
    if (d.k === 'S' || d.k === 'E') {     // R10: erased, unless it sprang (a lasting Snare stays, and the attacker stays back)
      if (alive(s, d)) { if (d.sp === s.turn) return; fall(s, d, 'erased', ev, a); }
      if (free) moveIn(s, a, to, ev);
      return;
    }
    if (!free || !alive(s, d) || d.sq !== to) return;
    // R17: a Leader takes a direct hit; the attacker stays put. Iron Will halves it (rounded up).
    if (d.k === 'L') {
      const mods = ev ? [] : null;
      let A = stat(s, a, 0, from, d, mods);
      if (OM(s, d.o).ironwill) { const h = roundUp(A / BAL.ironWill); if (mods) mods.push({ src: 'ironwill', n: h - A }); A = h; }
      if (ev) ev.push({ e: 'clash', a: a.id, d: d.id, leader: 1, av: A, amods: mods });
      damage(s, d.o, A, ev);
      return;
    }
    const am = ev ? [] : null, dm = ev ? [] : null;
    const A = stat(s, a, 0, from, d, am), D = stat(s, d, d.st, to, a, dm);
    if (ev) ev.push({ e: 'clash', a: a.id, d: d.id, av: A, dv: D, dst: d.st, amods: am, dmods: dm });
    if (d.st === 0) {                 // Advance vs Advance
      if (A > D) { fall(s, d, 'clash', ev, a); damage(s, d.o, A - D, ev); flush(s, ev); moveIn(s, a, to, ev); }
      else if (D > A) { fall(s, a, 'clash', ev, d); damage(s, a.o, D - A, ev); }
      else { fall(s, a, 'clash', ev, d); fall(s, d, 'clash', ev, a); }        // R18: both fall, no damage
    } else {                          // Counter stance
      if (A > D) { fall(s, d, 'clash', ev, a); flush(s, ev); moveIn(s, a, to, ev); }
      else if (D > A) { fall(s, a, 'countered', ev, d); if (BAL.counterDamage) damage(s, a.o, D - A, ev); }
      else if (ev) ev.push({ e: 'repelled', u: a.id });                  // R18: nobody falls, the attacker stays back
    }
  }
  // R16: the winner moves in, unless it couldn't stand there (or something else is there now)
  function moveIn(s, a, to, ev) {
    if (!alive(s, a) || s.board[to] >= 0 || s.terrain[to] === T_RAMPART || wouldSink(s, a, to)) return;
    const from = a.sq; place(s, a, to);
    if (ev) ev.push({ e: 'move', u: a.id, path: [from, to] });
    stepped(s, a, from, ev);
  }
  // push u one square straight away from `away` (along the longer axis); Heavy can't be pushed. → true if it moved.
  function pushAway(s, u, away, ev) {
    if (trOf(s, u) & TR_HEAVY) return false;
    const n = s.n, dr = ((u.sq / n) | 0) - ((away / n) | 0), dc = (u.sq % n) - (away % n);
    if (!dr && !dc) return false;
    const mr = Math.abs(dr) >= Math.abs(dc) ? Math.sign(dr) : 0, mc = mr ? 0 : Math.sign(dc);
    const r = ((u.sq / n) | 0) + mr, c = (u.sq % n) + mc;
    if (r < 0 || r >= n || c < 0 || c >= n) return false;
    const sq = r * n + c;
    if (s.board[sq] >= 0 || s.terrain[sq] === T_RAMPART) return false;
    const from = u.sq; place(s, u, sq);
    if (ev) ev.push({ e: 'push', u: u.id, path: [from, sq] });
    if (wouldSink(s, u, sq)) fall(s, u, 'sink', ev, null);
    return true;
  }

  /* ---------- turns ---------- */
  function endTurn(s, ev) {
    const p = s.active, P = s.p[p];
    // end-of-turn Oaths: Second Wind
    if (OM(s, p).wind && P.resolve < P.rmax) {
      const h = Math.min(BAL.windHeal, P.rmax - P.resolve);
      P.resolve += h;
      if (ev) ev.push({ e: 'heal', p, n: h, resolve: P.resolve, oath: 'wind' });
    }
    // R31: checkmate (Rearguard: never while a friendly knight stands in the 8 squares round the Leader)
    for (let q = 0; q < 2 && !s.over; q++) {
      const Q = s.p[q];
      if (!boxed(s, q)) { Q.check = 0; continue; }
      if (Q.check && q === p && Q.check < s.turn && !rearguarded(s, q)) { finish(s, 1 - q, 'checkmate', ev); return; }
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
    // start-of-turn effects (R30 order: the opponent's 'turn' Snares, then this player's revealed turnStart knights)
    for (const u of s.units) {
      if (!u) continue;
      if (u.o !== p && u.k === 'S' && C[u.c].trigger === 'turn') queueSnare(s, u, null);
      else if (u.o === p && u.k === 'K' && !u.v) for (const fx of C[u.c].startFx) queueFx(s, fx, u, u.sq, p, null);
    }
    flush(s, ev);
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
      if (u.o === p || !u.v) units.push(u.ar >= 0 ? { ...u, arc: s.cards[u.ar] } : { ...u });   // arc: its Arms card (public)
      else if (u.ar >= 0) units.push({ id: u.id, o: u.o, sq: u.sq, v: 1, arc: s.cards[u.ar] });    // Arms are played openly
      else units.push({ id: u.id, o: u.o, sq: u.sq, v: 1 });      // veiled: no kind, card or stance
    }
    return {
      n: s.n, turn: s.turn, active: s.active, first: s.first, over: s.over, winner: s.winner, reason: s.reason, me: p,
      size: s.size, cap: s.cap, terrain: s.terrain.slice(), board: s.board.slice(), units,
      p: s.p.map((P, q) => ({
        resolve: P.resolve, rmax: P.rmax, cmd: P.cmd, handCount: P.hand.length, deckCount: P.deck.length,
        barrow: P.barrow.map(i => s.cards[i]), leader: P.leader, mustered: P.mustered, lmoved: P.lmoved, check: P.check, timeouts: P.timeouts,
        hand: q === p ? P.hand.map(i => ({ iid: i, card: s.cards[i] })) : null,
      })),
    };
  }
  // events as player p may see them
  function viewEvents(s, events, p) {
    const out = [];
    const hidden = id => { const u = s.units[id]; return u && u.o !== p && u.v; };
    for (const e of events) {
      if ((e.e === 'muster' || e.e === 'set') && e.p !== p) out.push({ e: 'place', u: e.u, p: e.p, sq: e.sq });
      else if (e.e === 'draw' && e.p !== p) out.push({ e: 'draw', p: e.p, n: e.n });
      else if (e.e === 'stance' && hidden(e.u)) out.push({ e: 'acted', u: e.u });
      else if (e.e === 'effect' && hidden(e.src)) out.push({ e: 'effect', src: e.src });       // a veiled card's muster effect
      else if (e.e === 'buff' && hidden(e.u)) out.push({ e: 'buff', u: e.u });
      else if (e.e === 'fizzle' && e.u != null && hidden(e.u)) out.push({ e: 'fizzle', u: e.u, do: e.do });   // why would tell its traits or domain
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
    const knights = C.filter(c => c.k === 'K'), sets = C.filter(c => c.k !== 'K');
    for (let tries = 0; tries < 200; tries++) {
      const leader = knights[(rnd() * knights.length) | 0];
      const doms = rnd() < 0.5 ? [(rnd() * NDOMAIN) | 0, (rnd() * NDOMAIN) | 0] : null;
      const count = { [leader.i]: 1 }, cards = [];
      let guard = 0;
      while (cards.length < size && guard++ < 5000) {
        const pool = rnd() < 0.2 ? sets : knights;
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
    if (PEND.length) fail('effects left in the queue');
    for (let sq = 0; sq < nb; sq++) {
      const id = s.board[sq];
      if (id >= 0 && (!s.units[id] || s.units[id].sq !== sq)) fail('board/unit mismatch at ' + sqName(sq, s.n));
      if (id >= 0 && s.terrain[sq] === T_RAMPART) fail('a card on a Rampart');
    }
    for (const u of s.units) {
      if (!u) continue;
      if (s.board[u.sq] !== u.id) fail('unit off the board ' + u.id);
      if (u.ar >= 0 && (u.k !== 'K' || C[s.cards[u.ar]].k !== 'A')) fail('Arms on something that isn\'t a knight');
    }
    for (let p = 0; p < 2; p++) {
      const [k, t] = knightsOf(s, p), P = s.p[p];
      if (k > BAL.fieldKnights || t > BAL.fieldSets) fail('field cap');
      if (P.cmd < 0 || P.cmd > BAL.cmdMax) fail('Command out of range');
      if (P.hand.length > BAL.hand) fail('hand too big');
      if (P.resolve > P.rmax) fail('Resolve above the start');
      if (!s.units[P.leader]) fail('Leader gone');
      if (s.terrain[s.units[P.leader].sq] === T_MIRE) fail('Leader in the Mire');
    }
    let cards = 0;
    for (const P of s.p) cards += P.hand.length + P.deck.length + P.barrow.length;
    for (const u of s.units) if (u) { if (u.k !== 'L') cards++; if (u.ar >= 0) cards++; }
    if (cards !== s.cards.length - 2) fail('cards lost or duplicated');
  }

  /* ---------- dev and test helpers (also used by the dev panel) ---------- */
  const dev = {
    // put a card on the board: opts { veiled = 1, stance = 0, mustered = 0 (turn), acted = 0, shackled = 0, arms (card id) }
    place(s, cardId, owner, sq, opts = {}) {
      if (typeof sq === 'string') sq = sqOf(sq, s.n);
      if (s.board[sq] >= 0) throw new Error('square taken ' + sqName(sq, s.n));
      const ci = idx(cardId);
      s.cards.push(ci);
      const u = newUnit(s, s.cards.length - 1, ci, owner, sq, C[ci].k, opts.veiled == null ? 1 : +opts.veiled, opts.mustered | 0);
      u.st = opts.stance | 0; u.a = opts.acted | 0; u.sh = opts.shackled | 0;
      if (opts.arms) { s.cards.push(idx(opts.arms)); u.ar = s.cards.length - 1; }
      return u;
    },
    moveLeader(s, p, sq) { if (typeof sq === 'string') sq = sqOf(sq, s.n); place(s, s.units[s.p[p].leader], sq); },
    // swap a player's Leader card (for Oath tests); the Leader unit stays where it is
    setLeader(s, p, cardId) { const L = s.units[s.p[p].leader], ci = idx(cardId); L.c = ci; s.cards[L.iid] = ci; },
    terrain(s, sq, ch) { if (typeof sq === 'string') sq = sqOf(sq, s.n); s.terrain[sq] = TERRAIN_BY_CH[ch]; },
    fillTerrain(s, ch) { s.terrain.fill(TERRAIN_BY_CH[ch]); },
    // gives a card to a hand (a new instance)
    give(s, p, cardId) { s.cards.push(idx(cardId)); s.p[p].hand.push(s.cards.length - 1); return s.cards.length - 1; },
    // puts a card in a Barrow (a new instance)
    bury(s, p, cardId) { s.cards.push(idx(cardId)); s.p[p].barrow.push(s.cards.length - 1); return s.cards.length - 1; },
  };

  return {
    prep, card: i => C[i], cardIndex: id => IX[id], cards: () => C, dc: c => dcOf(typeof c === 'object' ? c : C[idx(c)]), leaderCost: c => leaderCostOf(typeof c === 'object' ? c : C[idx(c)]),
    deckDC, deckLegal, newMatch, legal, isLegal, apply, step, clone, view, viewEvents, hash, replay,
    stat, moveRange, boxed, wouldSink, inRange, musterCost, unitAt, sqName, sqOf, geo,
    randomDeck, testConfig, randomGame, check, rng32, dev,
    VOCAB: { on: Object.keys(ONS), do: Object.keys(VERBS), target: Object.keys(TARGETS), trigger: Object.keys(TRIGGERS) },
  };
})();
