'use strict';
/* =========================================================
   Look — what the board and the HUD show, worked out from Rules.view(state, p) ONLY. Pure: no DOM, no timers.
   board.js and hud.js draw what this returns and nothing else, so nothing hidden can reach the screen
   (tools/tests/look.test.mjs scrambles the hidden parts of a match and checks every output here stays the same).

     const d = Look.det(view)                    the view → a full engine state (AI.determinize): own cards exact,
                                                 each veiled enemy card a plain proxy. Stats and legal() run on it.
     Look.legal(view, d)                         the viewer's legal actions (Rules.legal on d; a test proves it equals
                                                 Rules.legal on the real state, so the UI offers exactly what the engine takes)
     Look.scene(view, d, acts)                   units with displayed stats, players, who can act
     Look.targets(view, acts, sel)               what a selection can do, square by square
     Look.preview(view, d, action)               the clash preview for an engage: exact numbers from the real engine,
                                                 or "unknown" against a veiled card
     Look.cardLines(ci) / fxText / oathText / actText / eventText / modText     words for the HUD and logs
   ========================================================= */
const Look = (() => {
  const C = () => Rules.cards();
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
  const domName = d => d >= 0 ? TERRAIN[d].name : '';
  const clsName = c => c >= 0 ? cap(CLASSES[c]) : '';
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
  const TRAIT_NAMES = Object.keys(TRAITS);
  const traitNames = tr => TRAIT_NAMES.filter(t => tr & TRAITS[t]).map(cap);

  function det(view) { return AI.determinize(view); }
  function legal(view, d) {
    if (view.over || view.active !== view.me) return [];
    return Rules.legal(d || det(view), view.me);
  }

  /* ---------- the scene ---------- */
  // units: { id, o, sq, k ('L' | 'K' | 'S' | 'E' | '?' unknown), v, c (card index, -1 hidden), st (stance, -1 hidden),
  //          sh (Shackled now), arc (Arms card, -1), m / ct (Might / Counter as they stand, -1 none), mb / cb (printed),
  //          can (it has a legal action now), acted, weary }
  function scene(view, d, acts) {
    d = d || det(view);
    const me = view.me, can = new Set();
    let leaderCan = false;
    for (const a of acts || []) {
      if (a.t === 'lmove' || a.t === 'muster' || a.t === 'set') leaderCan = true;
      else if (a.u != null && a.t !== 'arm') can.add(a.u);
    }
    const units = [];
    for (const u of view.units) {
      const hidden = u.o !== me && u.v;
      const x = { id: u.id, o: u.o, sq: u.sq, k: hidden ? '?' : u.k, v: u.v ? 1 : 0, c: hidden ? -1 : u.c, st: hidden ? -1 : u.st,
        sh: !hidden && u.sh >= view.turn, arc: u.arc != null ? u.arc : -1, m: -1, ct: -1, mb: -1, cb: -1,
        can: u.k === 'L' ? (u.o === me && leaderCan) : can.has(u.id), acted: !hidden && !!u.a, weary: !hidden && BAL.musterWeary && u.k === 'K' && u.mt === view.turn };
      if (!hidden && u.k === 'K') {
        const du = d.units[u.id], c = C()[u.c];
        x.m = Rules.stat(d, du, 0, du.sq, null, null); x.ct = Rules.stat(d, du, 1, du.sq, null, null);
        x.mb = c.might; x.cb = c.ctr;
      }
      units.push(x);
    }
    units.sort((a, b) => a.id - b.id);
    const players = view.p.map((P, q) => {
      const L = view.units.find(u => u.id === P.leader);
      return { resolve: P.resolve, rmax: P.rmax, cmd: P.cmd, hand: P.handCount, deck: P.deckCount, barrow: P.barrow.slice(),
        check: !!P.check, leaderCard: L ? L.c : -1, leaderSq: L ? L.sq : -1, mustered: !!P.mustered, lmoved: !!P.lmoved,
        range: L ? (C()[L.c].om.wide ? BAL.wideRange : BAL.bannerRange) : 1 };
    });
    const hand = view.p[me].hand ? view.p[me].hand.map(h => ({ iid: h.iid, card: h.card })) : [];
    return { me, n: view.n, turn: view.turn, active: view.active, over: view.over, winner: view.winner, reason: view.reason,
      terrain: view.terrain.slice(), units, players, hand };
  }

  /* ---------- targets of a selection ---------- */
  // sel: { kind: 'unit', u } | { kind: 'leader' } | { kind: 'hand', iid }
  // → { sq: Map(square → action or [engage actions]), eng: Map(target square → [actions by via]), unit: Map(unit id → action),
  //     moveUp: Map(square → a veiled knight's move-and-unveil), buttons: [{ key, label, act }], none: [action] (a card that needs no target: cast or nothing) }
  function targets(view, acts, sel) {
    const T = { move: new Map(), moveUp: new Map(), eng: new Map(), place: new Map(), breach: new Map(), castSq: new Map(), unit: new Map(), buttons: [], trample: new Set() };
    if (!sel) return T;
    const hand = view.p[view.me].hand || [];
    const cardOf = iid => { const h = hand.find(x => x.iid === iid); return h ? h.card : -1; };
    if (sel.kind === 'leader') {
      for (const a of acts) if (a.t === 'lmove') {
        T.move.set(a.sq, a);
        if (view.board[a.sq] >= 0) T.trample.add(a.sq);
      }
      return T;
    }
    if (sel.kind === 'unit') {
      for (const a of acts) {
        if (a.u !== sel.u || a.t === 'arm') continue;
        if (a.t === 'move') {
          if (a.via == null) (a.up ? T.moveUp : T.move).set(a.to, a);
          else { if (!T.eng.has(a.to)) T.eng.set(a.to, []); T.eng.get(a.to).push(a); }
        } else if (a.t === 'breach') T.breach.set(a.sq, a);
        else if (a.t === 'unveil') T.buttons.push({ key: 'U', label: 'Unveil', act: a });
        else if (a.t === 'stance') T.buttons.push({ key: 'S', label: 'Change stance', act: a });
        else if (a.t === 'cast') {
          if (a.tu != null) T.unit.set(a.tu, a);
          else if (a.tsq != null) T.castSq.set(a.tsq, a);
          else T.buttons.push({ key: 'C', label: 'Cast', act: a });
        }
      }
      // engage from the square it stands on first (the usual choice), then the rest in reading order
      const at = (view.units.find(u => u.id === sel.u) || {}).sq;
      for (const list of T.eng.values()) list.sort((x, y) => (x.via === at ? -1 : y.via === at ? 1 : x.via - y.via));
      return T;
    }
    if (sel.kind === 'hand') {
      const ci = cardOf(sel.iid);
      for (const a of acts) {
        if (a.iid == null || cardOf(a.iid) !== ci) continue;
        if (a.t === 'muster' || a.t === 'set') T.place.set(a.sq, a);
        else if (a.t === 'arm') T.unit.set(a.u, a);
        else if (a.t === 'cast') {
          if (a.tu != null) T.unit.set(a.tu, a);
          else if (a.tsq != null) T.castSq.set(a.tsq, a);
          else T.buttons.push({ key: 'C', label: 'Cast', act: a });
        }
      }
    }
    return T;
  }
  const hasTargets = T => T.move.size || T.eng.size || T.place.size || T.breach.size || T.castSq.size || T.unit.size || T.buttons.length;

  /* ---------- the clash preview ---------- */
  // a: an engage { t: 'move', u, to, via }. Against a revealed card or a Leader, the real engine plays it on a copy of
  // the determinized view, so the numbers are exact (terrain, triangle, traits, Arms, Oaths, engage effects).
  // Against a veiled enemy card: unknown (R20), with the attacker's own Might from that square.
  function preview(view, d, a) {
    d = d || det(view);
    const att = d.units[a.u], tid = d.board[a.to], vt = view.units.find(u => u.id === tid);
    const r = { u: a.u, d: tid, to: a.to, via: a.via, hidden: false, near: 0 };
    // veiled enemy cards next to the target or the square it engages from could spring (Snares are hidden)
    const g = Rules.geo(view.n), seen = new Set();
    for (const sq of [...g.ring[a.to], ...g.ring[a.via]]) {
      if (seen.has(sq)) continue; seen.add(sq);
      const id = view.board[sq];
      if (id < 0 || id === tid || id === a.u) continue;
      const w = view.units.find(u => u.id === id);
      if (w && w.o !== view.me && w.v) r.near++;
    }
    if (!vt || (vt.o !== view.me && vt.v)) {
      r.hidden = true;
      r.amods = [];
      r.av = Rules.stat(d, att, 0, a.via, null, r.amods);
      return r;
    }
    const c = Rules.clone(d), ev = [];
    Rules.step(c, a, ev);
    const cl = ev.find(e => e.e === 'clash');
    r.fx = ev.some(e => e.e === 'effect' || e.e === 'spring' || e.e === 'oath');
    r.leader = vt.k === 'L';
    if (!cl) { r.outcome = 'none'; return r; }       // an effect stopped it (moved, Shackled or removed someone)
    r.av = cl.av; r.dv = cl.leader ? -1 : cl.dv; r.dst = cl.dst | 0; r.amods = cl.amods; r.dmods = cl.dmods || [];
    let aFell = false, dFell = false;
    r.dmg = [0, 0];
    for (const e of ev) {
      if (e.e === 'fall' && e.u === a.u) aFell = true;
      if (e.e === 'fall' && e.u === tid) dFell = true;
      if (e.e === 'damage') r.dmg[e.p] += e.n;
    }
    r.outcome = r.leader ? 'hit' : aFell && dFell ? 'both' : dFell ? 'win' : aFell ? 'lose' : 'repel';
    return r;
  }
  // a revealed (or own) knight's Might and Counter as they stand, with the R13 breakdown, for the inspect panel
  function breakdown(view, d, id) {
    d = d || det(view);
    const du = d.units[id], vu = view.units.find(u => u.id === id);
    if (!du || !vu || vu.k !== 'K' || (vu.o !== view.me && vu.v)) return null;
    const mm = [], cm = [];
    return { m: Rules.stat(d, du, 0, du.sq, null, mm), mm, c: Rules.stat(d, du, 1, du.sq, null, cm), cm };
  }
  // the weapon-triangle hint for an engage: 1 advantage, -1 disadvantage, 0 neutral, null unknown
  function triangle(view, attCard, tgt) {
    if (!tgt || tgt.k !== 'K' || tgt.c < 0 || attCard < 0) return null;
    const a = C()[attCard].cls, b = C()[tgt.c].cls;
    if (a < 0 || b < 0) return 0;
    return BEATS[a] === b ? 1 : BEATS[b] === a ? -1 : 0;
  }

  /* ---------- words ---------- */
  const SRC = { might: 'Might', counter: 'Counter', arms: 'Arms', terrain: 'terrain', triangle: 'triangle', pike: 'Pike vs Mounted',
    siege: 'Siege vs Leader', faith: 'Faith vs Undead', heavy: 'Heavy', rally: 'Rally', dread: 'Dread', effect: 'effects', set: 'set to', ironwill: 'Iron Will' };
  // one modifier as a chip: "+5 Plains", "+3 Sword over Bow"
  function modText(m, ctx = {}) {
    if (m.src === 'might' || m.src === 'counter') return `${m.n} ${SRC[m.src]}`;
    if (m.src === 'terrain' && ctx.sq != null && ctx.terrain) return `${sign(m.n)} ${TERRAIN[ctx.terrain[ctx.sq]].name}`;
    if (m.src === 'triangle' && ctx.card >= 0 && ctx.foe >= 0) {
      const a = C()[ctx.card].cls, b = C()[ctx.foe].cls;
      return m.n > 0 ? `${sign(m.n)} ${clsName(a)} over ${clsName(b)}` : `${sign(m.n)} ${clsName(b)} over ${clsName(a)}`;
    }
    if (m.src === 'set') return `set to ${m.n + (ctx.before || 0)}`;
    return `${sign(m.n)} ${SRC[m.src] || m.src}`;
  }
  const TRIG = {
    step: 'Springs when an enemy knight moves onto it.',
    engage: 'Springs when an enemy engages it or one of your cards next to it.',
    muster: 'Springs when the opponent musters a knight next to it.',
    near: 'Springs when an enemy knight ends a step next to it.',
    turn: 'Springs at the start of the opponent\'s turn if an enemy knight is next to it.',
  };
  const ON = { unveil: 'When unveiled', engage: 'When it engages', muster: 'When mustered', fall: 'When it falls', turnStart: 'At the start of your turn' };
  const TGT = { self: 'itself', attacker: 'the attacker', defender: 'the defender', foe: 'an enemy card', ally: 'a friendly knight',
    foes: 'every enemy card next to it', allies: 'every other friendly knight next to it', owner: 'you', square: 'a square' };
  function fxText(f, kind) {
    const t = kind === 'E' && f.target === 'foes' ? 'every enemy card in Banner range' : kind === 'E' && f.target === 'allies' ? 'every friendly knight in Banner range' : TGT[f.target] || '';
    const stat = f.stat === 1 ? 'Might' : f.stat === 2 ? 'Counter' : 'Might and Counter';
    let s;
    switch (f.do) {
      case 'buff': s = f.set ? `${cap(t)}: ${stat} set to ${f.n} this turn` : `${cap(t)}: ${sign(f.n)} ${stat}${f.perm ? ' for good' : ' this turn'}`; break;
      case 'shackle': s = `Shackle ${t} for ${f.n} turn${f.n > 1 ? 's' : ''}`; break;
      case 'push': s = `Push ${t} ${f.n} square${f.n > 1 ? 's' : ''} away`; break;
      case 'draw': s = `Draw ${f.n} card${f.n > 1 ? 's' : ''}`; break;
      case 'destroy': s = `Destroy ${t}${f.max >= 0 ? ` if its Might is ${f.max} or less` : ''}`; break;
      case 'raise': s = `Raise your latest fallen knight${isFinite(f.n) ? ` with Command ${f.n} or less` : ''} into the Muster ring`; break;
      case 'terrain': s = `${f.n ? `Squares within ${f.n} become` : 'The square becomes'} ${f.to === -2 ? 'its home domain' : TERRAIN[f.to].name}`; break;
      case 'unveil': s = `Unveil ${t}`; break;
      default: s = f.do;
    }
    return (kind === 'K' && f.on ? ON[f.on] + ': ' : '') + s + '.';
  }
  function oathText(o) {
    const nm = OATHS[o.id].name, sc = o.all ? 'all your knights' : o.scope.length ? o.scope.map(cap).join(' and ') : null;
    const D = {
      rally: `${sc || 'its domain'} in Banner range: +${BAL.rally} Might and Counter`,
      bulwark: `${sc || 'its domain'} in Banner range: immune to enemy Snares and Edicts`,
      march: `${sc || 'its domain'} in Banner range: +${BAL.march} move`,
      quarter: `${sc || 'its domain'} cost ${BAL.quarter} less Command`,
      dread: `enemy ${sc || 'class it beats'} in Banner range: −${BAL.dread} Might and Counter`,
      chains: `enemy ${sc || 'class it beats'} entering Banner range are Shackled`,
      smite: `enemy ${sc || 'class it beats'} with Might ${BAL.smite} or less entering Banner range fall`,
      steed: `the Leader moves ${BAL.steedMove}`, wide: 'Banner range is 5×5', ironwill: 'direct hits deal half',
      wind: `+${BAL.windHeal} Resolve at the end of your turn`, scout: 'enemies entering Banner range unveil',
      pathfinder: 'squares the Leader leaves become its domain', rearguard: 'no checkmate while a friendly knight is next to the Leader',
    };
    return `${nm}: ${D[o.id] || ''}`;
  }
  // a card's text lines for the inspect panel and hand cards
  function cardLines(ci) {
    const c = C()[ci], out = [];
    if (c.k === 'K') {
      if (c.charge) out.push('Charge: moves one extra square the turn it is mustered, if it is revealed or unveils as it moves.');
      for (const f of c.fx) out.push(fxText(f, 'K'));
    } else if (c.k === 'S') {
      out.push(TRIG[c.trigger] + (c.any ? ' On either turn.' : '') + (c.lasting ? ' Lasting: stays, springs once a turn.' : ''));
      for (const f of c.fx) out.push(fxText(f, 'S'));
    } else if (c.k === 'E') for (const f of c.fx) out.push(fxText(f, 'E'));
    else if (c.k === 'A') {
      if (c.armM || c.armC) out.push(c.armM === c.armC ? `${sign(c.armM)} Might and Counter.` : [c.armM ? `${sign(c.armM)} Might` : '', c.armC ? `${sign(c.armC)} Counter` : ''].filter(Boolean).join(', ') + '.');
      if (c.gtr) out.push('Grants ' + traitNames(c.gtr).join(', ') + '.');
    }
    return out;
  }
  function cardInfo(ci) {
    const c = C()[ci], r = CARDS[ci];
    return { name: r.name, kind: c.k, kindName: { K: 'Knight', S: 'Snare', E: 'Edict', A: 'Arms' }[c.k], legend: c.legend,
      dom: c.dom, domName: domName(c.dom), cls: c.cls, clsName: clsName(c.cls), traits: traitNames(c.tr), cmd: c.cmd, might: c.might, ctr: c.ctr,
      dc: c.dc, lc: isFinite(c.lc) ? c.lc : null, lines: cardLines(ci), oaths: c.oaths.map(oathText) };
  }
  const nm = ci => ci >= 0 ? CARDS[ci].name : 'a veiled card';
  const sqn = sq => Rules.sqName(sq);
  // an action in words (AI explain, the log)
  function actText(view, a) {
    const unit = id => view.units.find(u => u.id === id);
    const uname = id => { const u = unit(id); return !u ? '?' : u.k === 'L' ? 'Leader' : u.o !== view.me && u.v ? 'veiled card' : CARDS[u.c].name; };
    const hand = view.p[view.me].hand || [], hc = iid => { const h = hand.find(x => x.iid === iid); return h ? CARDS[h.card].name : 'card'; };
    switch (a.t) {
      case 'muster': return `muster ${hc(a.iid)} on ${sqn(a.sq)}`;
      case 'set': return `set ${hc(a.iid)} on ${sqn(a.sq)}`;
      case 'lmove': return `Leader to ${sqn(a.sq)}`;
      case 'move': return a.via != null ? `${uname(a.u)} engages ${uname(view.board[a.to])} on ${sqn(a.to)}${a.via !== (unit(a.u) || {}).sq ? ' from ' + sqn(a.via) : ''}` : `${uname(a.u)} to ${sqn(a.to)}`;
      case 'unveil': return `unveil ${uname(a.u)}`;
      case 'stance': return `${uname(a.u)} changes stance`;
      case 'breach': return `${uname(a.u)} breaches ${sqn(a.sq)}`;
      case 'cast': return `cast ${a.u != null ? uname(a.u) : hc(a.iid)}${a.tu != null ? ' on ' + uname(a.tu) : a.tsq != null ? ' on ' + sqn(a.tsq) : ''}`;
      case 'arm': return `arm ${uname(a.u)} with ${hc(a.iid)}`;
      case 'end': return 'end the turn';
      default: return a.t;
    }
  }
  // one event as a log line (null: not worth a line). ctx: { name(p) 'You' | 'Opponent' | 'Player 2', you(p), unit(id) }
  function eventText(e, ctx) {
    const W = p => ctx.name(p), vb = (p, w, s = w + 's') => ctx.you(p) ? w : s, un = id => ctx.unit(id);
    switch (e.e) {
      case 'muster': return `${W(e.p)} ${vb(e.p, 'muster')} ${nm(e.card)} on ${sqn(e.sq)}`;
      case 'set': return `${W(e.p)} ${vb(e.p, 'set')} ${nm(e.card)} on ${sqn(e.sq)}`;
      case 'place': return `${W(e.p)} ${vb(e.p, 'place')} a veiled card on ${sqn(e.sq)}`;
      case 'unveil': return e.free ? null : `${nm(e.card)} unveils`;
      case 'clash': return e.leader ? `Direct hit for ${e.av}` : `Clash: ${e.av} against ${e.dv}${e.dst ? ' Counter' : ''}`;
      case 'fall': return `${nm(e.card)} ${{ clash: 'falls', countered: 'is countered', trampled: 'is trampled', sink: 'sinks in the Mire', sprung: 'is spent', erased: 'is erased', smite: 'is smitten', effect: 'is destroyed' }[e.why] || 'falls'}`;
      case 'damage': return `${W(e.p)} ${vb(e.p, 'lose')} ${e.n} Resolve (${e.resolve} left)`;
      case 'heal': return `${W(e.p)} ${vb(e.p, 'recover')} ${e.n} Resolve`;
      case 'spring': return `Snare! ${nm(e.card)} springs`;
      case 'cast': return `${W(e.p)} ${vb(e.p, 'cast')} ${nm(e.card)}`;
      case 'arm': return `${un(e.u)} takes up ${nm(e.card)}`;
      case 'shackle': return `${un(e.u)} is Shackled`;
      case 'repelled': return `${un(e.u)} is repelled`;
      case 'breach': return `${sqn(e.sq)} is breached`;
      case 'oath': return `Oath: ${OATHS[e.oath].name}`;
      case 'raise': return `A fallen knight rises on ${sqn(e.sq)}`;
      case 'fizzle': {
        const who = e.u != null ? un(e.u) : null;
        const why = { heavy: `${who} is Heavy and can't be pushed`, blocked: `${who} has nowhere to be pushed`, bulwark: `Bulwark: ${who} is untouched`,
          wraith: `${who} is a Wraith and can't be Shackled`, strong: `${who} is too strong to destroy`, full: 'The hand is already full',
          none: e.do === 'raise' ? 'No fallen knight can rise' : 'No card in reach', gone: 'Its target is gone' }[e.why];
        return 'Nothing happens' + (why ? `. ${why}` : '');
      }
      case 'check': return `${W(e.p)} ${vb(e.p, 'are', 'is')} in check!`;
      case 'timeout': return `${W(e.p)} ran out of time`;
      case 'over': return e.winner === 2 ? 'A draw' : `${W(e.winner)} ${vb(e.winner, 'win')}`;
      default: return null;
    }
  }
  const REASONS = { resolve: 'Resolve broken', checkmate: 'Checkmate', deckout: 'Deck-out', turns: 'Turn limit', timeout: 'Out of time', concede: 'Conceded' };

  return { det, legal, scene, targets, hasTargets, preview, breakdown, triangle, modText, fxText, oathText, cardLines, cardInfo, actText, eventText,
    REASONS, domName, clsName, traitNames, sign };
})();
