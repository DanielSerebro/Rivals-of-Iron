'use strict';
/* =========================================================
   Play — a local match: Hotseat or vs the AI. The only place that holds the real match state (Play.truth).
   The flow (PLAN "Architecture": the UI never changes the state itself):
     input → an action from Look.legal(view) → Rules.apply(truth, action) → { state, events }
           → Rules.viewEvents(state, events, viewer) → Queue plays them one by one on the board and HUD
           → Play.refresh(): view = Rules.view(truth, viewer) → Look.scene → Board.sync / HUD.sync (exact)
   The board and HUD only ever get the viewer's view, its events and what Look works out from them.
   AI turns run one action at a time through the same queue, so you watch the whole turn (2× by default).
   ========================================================= */

/* ---------- the event queue: plays viewEvents in order, skippable and speed-adjustable ---------- */
const Queue = {
  running: false, skip: false, speed: 1, timer: 0, res: null, list: null, at: 0,
  // speed: 1, 2, … (0 = instant). → a promise that resolves when every event has played.
  async play(evs, speed) {
    this.running = true; this.skip = false; this.speed = speed; this.list = evs;
    for (this.at = 0; this.at < evs.length; this.at++) {
      let ms = 0;
      try { ms = Play.event(evs[this.at], this) || 0; } catch (err) { console.error('event', evs[this.at], err); }
      if (ms > 0 && !this.skip) await this.wait(ms + this.d(UI_T.gap));
    }
    if (this.skip) Board.finish();
    HUD.closeupHide();
    this.running = false; this.list = null;
  },
  // a duration at the current speed (0 when skipping or instant)
  d(ms) { const k = Play.fast ? 0 : this.speed; return this.skip || !k ? 0 : Math.round(ms / k); },
  wait(ms) { return new Promise(res => { this.res = res; this.timer = setTimeout(() => { this.res = null; res(); }, ms); }); },
  // a click or key during an animation: everything left plays out at once (the click isn't lost: it ends the wait)
  skipNow() {
    if (!this.running) return;
    this.skip = true;
    Board.finish(); HUD.closeupHide();
    if (this.res) { clearTimeout(this.timer); const r = this.res; this.res = null; r(); }
  },
  // the events after the current one, up to the next clash (to read a clash's result before showing it)
  ahead() { const out = []; if (!this.list) return out; for (let i = this.at + 1; i < this.list.length && this.list[i].e !== 'clash'; i++) out.push(this.list[i]); return out; },
};

const Play = {
  truth: null, opts: null, cfg: null, seed: 0, mode: 'ai', aiSeat: -1, ai: null, viewer: 0, names: ['You', 'Opponent'],
  view: null, det: null, acts: [], sc: null, T: null,
  sel: null, via: null, hover: -1, cursor: -1, kbd: false, drag: null, phase: 'idle', fast: false, autoplay: false,
  history: [], stats: null, pvCache: new Map(), mounted: false, result: null, last: null, lastClash: null,

  /* ---------- starting a match ---------- */
  // o: { mode: 'ai' | 'hot', map, deckSeed, seed, ai: 'squire' | 'knight' }
  start(o) {
    this.opts = o;
    this.cfg = Rules.testConfig(o.deckSeed, { map: o.map });
    this.seed = o.seed >>> 0;
    this.truth = Rules.newMatch(this.cfg, this.seed);
    this.mode = o.mode;
    this.aiSeat = o.mode === 'ai' ? 1 : -1;
    this.ai = o.mode === 'ai' ? AI.player(o.ai || 'knight', { seed: this.seed }) : null;
    this.helper = null;
    this.viewer = o.mode === 'ai' ? 0 : this.truth.active;
    this.names = o.mode === 'ai' ? ['You', `The AI (${o.ai === 'squire' ? 'Squire' : 'Knight'})`] : ['Player 1', 'Player 2'];
    this.history = []; this.pvCache.clear(); this.sel = null; this.via = null; this.hover = -1; this.cursor = -1; this.result = null; this.lastClash = null;
    this.stats = { clashes: 0, hits: 0, counters: 0, fell: [0, 0], played: [0, 0], dealt: [0, 0], snares: 0, started: performance.now() };
    UI.show('match');
    this.mount();
    HUD.reset();
    const n = Rules.view(this.truth, this.viewer).n;
    Board.setup(n, this.viewer);
    this.phase = 'busy';
    this.refresh();
    const first = this.truth.first;
    HUD.log(`${this.names[first]} ${first === this.viewer && this.mode === 'ai' ? 'go' : 'goes'} first (R2).`, 'sys');
    HUD.log(`Map: ${MAPS[this.cfg.map].name}.`, 'sys');
    if (this.mode === 'hot') { this.phase = 'pass'; HUD.hand([], true); HUD.curtain(`${this.names[first]} goes first`, 'Hotseat: pass the screen between turns. Each player sees only their own hand and veiled cards.').then(() => { this.phase = 'busy'; this.turnBanner(); this.next(); }); }
    else { this.turnBanner(); setTimeout(() => this.next(), Queue.d(UI_T.turnBanner * 0.5)); }
  },
  rematch() { this.start({ ...this.opts, seed: (this.seed * 1103515245 + 12345) >>> 0, deckSeed: this.opts.deckSeed }); },

  // the match screen's DOM and listeners: once per page
  mount() {
    if (this.mounted) return;
    this.mounted = true;
    const boardEl = HUD.build(document.getElementById('m-stage'));
    Board.mount(boardEl);
    const st = document.getElementById('m-stage');
    boardEl.addEventListener('pointerdown', e => this.onDown(e));
    addEventListener('pointermove', e => this.onMove(e));
    addEventListener('pointerup', e => this.onUp(e));
    boardEl.addEventListener('pointerleave', () => { if (!this.drag) this.setHover(-1); });
    boardEl.addEventListener('contextmenu', e => { e.preventDefault(); this.onRight(e); });
    HUD.el.hand.addEventListener('pointerdown', e => this.onHandDown(e));
    HUD.el.hand.addEventListener('contextmenu', e => e.preventDefault());
    HUD.el.hand.addEventListener('pointerover', e => { const iid = HUD.handSlotOf(e.target); if (iid != null && this.phase !== 'pass') this.inspectHand(iid); });
    HUD.el.hand.addEventListener('pointerleave', () => this.updateInspect());
    st.addEventListener('click', e => {
      const b = e.target.closest('[data-hud]');
      if (b) { const k = b.dataset.hud; if (k === 'end') this.endTurn(); else if (k === 'speed') this.cycleSpeed(); else if (k === 'menu') this.menu(); return; }
      const br = e.target.closest('.pl-barrow');
      if (br && this.sc) { const p = +br.dataset.p; HUD.barrow(`${this.names[p]}: the Barrow`, this.sc.players[p].barrow); }
    });
    addEventListener('keydown', e => this.onKey(e));
    addEventListener('keyup', e => { if (e.key === 'Shift') this.fast = false; });
    addEventListener('blur', () => { this.fast = false; });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => Board.invalidate());
  },
  onResize() { if (this.mounted && UI.current === 'match') Board.resize(); },

  /* ---------- the view → the screen ---------- */
  refresh() {
    this.view = Rules.view(this.truth, this.viewer);
    this.det = Look.det(this.view);
    this.acts = this.phase === 'idle' ? Look.legal(this.view, this.det) : [];
    this.sc = Look.scene(this.view, this.det, this.acts);
    this.pvCache.clear();
    if (this.sel) {        // keep the selection if it can still act
      const T = Look.targets(this.view, this.acts, this.sel);
      if (Look.hasTargets(T)) { this.T = T; this.applyUp(); } else { this.sel = null; this.T = null; this.upMode = false; }
    } else this.T = null;
    this.via = null;
    Board.sync(this.sc);
    HUD.sync(this.sc, this.names);
    this.drawHand();
    this.updateMarks(); this.updateActs(); this.updateInspect(); this.updatePreview();
    HUD.setEnd(this.phase === 'idle');
    HUD.setSpeed(this.speedLabel());
  },
  unitV(id) { return this.view.units.find(u => u.id === id); },
  unitS(id) { return this.sc.units.find(u => u.id === id); },
  drawHand() {
    const me = this.viewer, hid = this.phase === 'pass' || (this.mode === 'ai' && me === this.aiSeat);
    const handActs = new Set();
    for (const a of this.acts) if (a.iid != null) handActs.add(this.handCard(a.iid));
    HUD.hand(this.sc.hand.map(h => ({ iid: h.iid, card: h.card, playable: handActs.has(h.card), selected: this.sel && this.sel.kind === 'hand' && this.handCard(this.sel.iid) === h.card && this.sel.iid === h.iid })), hid);
  },
  handCard(iid) { const h = this.sc.hand.find(x => x.iid === iid); return h ? h.card : -1; },

  /* ---------- selection and targets ---------- */
  select(sel) {
    if (!sel || !this.sel || sel.kind !== this.sel.kind || sel.u !== this.sel.u) this.upMode = false;
    this.sel = sel; this.via = null;
    this.T = sel ? Look.targets(this.view, this.acts, sel) : null;
    this.applyUp();
    if (sel && !Look.hasTargets(this.T) && sel.kind === 'hand') { /* a card with nothing to do: still shown, so you can read it */ }
    this.drawHand(); this.updateMarks(); this.updateActs(); this.updateInspect(); this.updatePreview();
  },
  // a veiled knight's moves: plain, or "move and unveil where it stops" (R6, one action), switched with V or the button
  applyUp() {
    const T = this.T;
    if (!T || !T.moveUp.size) return;
    if (!T.moveStep) T.moveStep = T.move;
    T.move = this.upMode ? T.moveUp : T.moveStep;
  },
  toggleUp() {
    if (!this.T || !this.T.moveUp.size) return;
    this.upMode = !this.upMode;
    this.applyUp(); this.updateMarks(); this.updateActs();
  },
  selSq() {
    if (!this.sel) return -1;
    if (this.sel.kind === 'leader') return this.sc.players[this.viewer].leaderSq;
    if (this.sel.kind === 'unit') { const u = this.unitS(this.sel.u); return u ? u.sq : -1; }
    return -1;
  },
  updateMarks() {
    if (!this.sc) return;
    const T = this.T, m = { sel: this.selSq(), hover: this.hover, cursor: this.kbd ? this.cursor : -1 };
    if (T) {
      m.move = [...T.move.keys()]; m.trample = T.trample; m.place = [...T.place.keys()]; m.breach = [...T.breach.keys()]; m.castSq = [...T.castSq.keys()];
      m.eng = [...T.eng.keys()];
      m.unitT = [...T.unit.keys()].map(id => (this.unitS(id) || {}).sq).filter(x => x != null);
      // a revealed knight: a small arrow on squares of its home terrain (+5, +1 move)
      if (this.sel.kind === 'unit') {
        const u = this.unitS(this.sel.u);
        if (u && u.c >= 0 && u.k === 'K') {
          const dom = Rules.card(u.c).dom;
          m.home = new Set(m.move.filter(sq => this.view.terrain[sq] === dom));
          m.tri = new Map(m.eng.map(sq => [sq, Look.triangle(this.view, u.c, this.unitS(this.view.board[sq]))]));
        }
      }
      if (this.via) m.via = this.via.list.map(a => a.via);
      const a = this.engageAt(this.point());
      if (a) m.arrow = [a.via, a.to];
    } else if (this.phase === 'idle' && this.sc.active === this.viewer) {
      // nothing selected: the Muster ring glows if a knight could be mustered (enough Command)
      m.ring = [...new Set(this.acts.filter(a => a.t === 'muster').map(a => a.sq))];
    }
    Board.setMarks(m);
  },
  // the square the pointer (or the keyboard cursor) is on
  point() { return this.hover >= 0 ? this.hover : this.kbd ? this.cursor : -1; },
  // the engage action the pointer is on (in via-picking mode: the via square under it, or the default)
  engageAt(sq) {
    if (!this.T || sq < 0) return null;
    if (this.via) { return this.via.list.find(a => a.via === sq) || (sq === this.via.to ? this.via.list[0] : null); }
    const list = this.T.eng.get(sq);
    return list ? list[0] : null;
  },
  updatePreview() {
    const a = this.engageAt(this.point());
    if (!a || this.phase !== 'idle') { HUD.preview(null); return; }
    const key = `${a.u}>${a.to}@${a.via}`;
    let pv = this.pvCache.get(key);
    if (!pv) { pv = Look.preview(this.view, this.det, a); this.pvCache.set(key, pv); }
    const au = this.unitS(a.u), du = this.unitS(this.view.board[a.to]);
    const name = u => !u ? '?' : u.k === 'L' ? `${this.names[u.o]}'s Leader` : u.c >= 0 ? CARDS[u.c].name : 'Veiled card';
    const ctx = {
      me: this.viewer, aName: name(au), dName: name(du),
      mod: (m, side) => Look.modText(m, side === 'a' ? { sq: a.via, terrain: this.view.terrain, card: au ? au.c : -1, foe: du ? du.c : -1 } : { sq: a.to, terrain: this.view.terrain, card: du ? du.c : -1, foe: au ? au.c : -1 }),
    };
    const c = Board.center(a.to);
    HUD.preview(pv, ctx, { x: c.x, y: c.y - Board.cell * 0.42 });
  },
  updateActs() {
    if (this.phase === 'ai') return HUD.actions(`${this.names[this.aiSeat]} is thinking…`, []);
    if (this.phase !== 'idle') return HUD.actions(this.phase === 'over' ? 'The duel is over.' : '', []);
    const T = this.T;
    if (this.via) return HUD.actions('Pick the square to engage from: its terrain counts in the clash (R14). Click the target again for the first one.', []);
    if (!this.sel) return HUD.actions('Select a card on the board or in your hand. Tab cycles your cards, 1–5 your hand, L your Leader, ? the keys.', []);
    const btns = (T ? T.buttons : []).map(b => ({ key: b.key, label: b.label, cb: () => this.commit(b.act) }));
    if (T && T.moveUp.size) btns.push({ key: 'V', label: this.upMode ? 'Move and unveil: on' : 'Move and unveil: off', cb: () => this.toggleUp() });
    let hint;
    if (this.sel.kind === 'leader') hint = T && T.move.size ? 'Move your Leader (once a turn). Stepping onto your own card sends it to the Barrow (R9).' : 'Your Leader has moved this turn.';
    else if (this.sel.kind === 'hand') {
      const c = Rules.card(this.handCard(this.sel.iid));
      if (!T || !Look.hasTargets(T)) hint = (c.k === 'K' || c.k === 'S') && this.sc.players[this.viewer].mustered ? 'You have mustered or set a card this turn (once a turn, R4).' : c.k === 'K' || c.k === 'A' ? 'Not enough Command, or nowhere to play it.' : 'Nowhere to play it now.';
      else if (c.k === 'K') hint = 'Muster it veiled into the Muster ring round your Leader.';
      else if (c.k === 'A') hint = 'Put it on a knight in Banner range.';
      else if (c.k === 'S') hint = 'Set it veiled in the Muster ring (uses the turn\'s muster).';
      else hint = T.unit.size || T.castSq.size || T.buttons.length ? 'Cast it (on a target if it needs one), or set it veiled in the Muster ring as a bluff.' : 'Set it veiled in the Muster ring.';
    } else {
      const u = this.unitS(this.sel.u);
      hint = !T || !Look.hasTargets(T) ? (u && u.weary ? 'Mustered this turn: it can act next turn (R5).' : u && u.sh ? 'Shackled: it can\'t act (R27).' : 'It has acted this turn.')
        : (T.eng.size ? 'Move, or engage an enemy (red). Hover a target for the clash preview.' : 'Move it, or use an action below.')
          + (T.moveUp.size ? (this.upMode ? ' It unveils where it stops (still one action).' : ' V: move and unveil in one action.') : '');
    }
    HUD.actions(hint, btns);
  },
  updateInspect() {
    if (!this.sc) return;
    const sq = this.hover >= 0 ? this.hover : this.kbd && this.cursor >= 0 ? this.cursor : this.selSq();
    if (sq < 0) {
      if (this.sel && this.sel.kind === 'hand') return this.inspectHand(this.sel.iid);
      return HUD.inspect(null);
    }
    const id = this.view.board[sq], t = this.view.terrain[sq];
    const terr = `${Rules.sqName(sq)} · ${TERRAIN[t].name}${t === T_RAMPART ? ': blocks movement' : t === T_MIRE ? ': knights with Might 15+ sink' : ''}`;
    if (id < 0) return HUD.inspect({ name: TERRAIN[t].name, sub: terr, lines: this.terrainLines(t) });
    const u = this.unitS(id);
    if (u.c < 0) return HUD.inspect({ name: 'Veiled card', sub: terr, glyph: HUD.GLYPH.snare.replace('snare', ''), color: HOUSES[u.o].field, lines: ['A knight in either stance, a Snare or a set Edict. You can\'t tell until it is revealed (R20).'], status: u.arc >= 0 ? `Arms: ${CARDS[u.arc].name}` : '' });
    const info = HUD.cardInspect(u.c, { leader: u.k === 'L' });
    info.sub = (u.k === 'L' ? `${this.names[u.o]}'s Leader · ` : u.o !== this.viewer ? 'Enemy · ' : '') + info.sub + ` · ${terr}`;
    if (u.k === 'L') info.stats = [['Resolve', this.sc.players[u.o].resolve, this.sc.players[u.o].resolve]];
    else if (u.k === 'K') {
      const b = Look.breakdown(this.view, this.det, id);
      if (b) {
        const why = mods => mods.slice(1).map(m => Look.modText(m, { sq: u.sq, terrain: this.view.terrain })).join(', ');
        info.stats = [['Might', b.m, u.mb, why(b.mm)], ['Counter', b.c, u.cb, why(b.cm)]];
      }
    }
    const st = [];
    if (u.k === 'K' || u.k === 'S' || u.k === 'E') {
      if (u.v) st.push(u.o === this.viewer ? 'Veiled (the enemy sees only its back)' : 'Veiled');
      if (u.k === 'K') st.push(u.st === 1 ? 'Counter stance' : 'Advance stance');
      if (u.sh) st.push('Shackled');
      if (u.arc >= 0) st.push(`Arms: ${CARDS[u.arc].name}`);
      if (u.o === this.viewer && this.sc.active === this.viewer) st.push(u.can ? 'Can act' : u.weary ? 'Mustered this turn' : 'Has acted');
    }
    info.status = st.join(' · ');
    HUD.inspect(info);
  },
  inspectHand(iid) { const ci = this.handCard(iid); if (ci >= 0) HUD.inspect(HUD.cardInspect(ci, { leader: false })); },
  terrainLines(t) {
    if (t < NDOMAIN) { const h = HINDERS[t]; return [`${TERRAIN[t].name} knights: +${BAL.terrain} Might and Counter, +${BAL.homeMove} move once revealed.`, h >= 0 ? `${TERRAIN[h].name} knights: −${BAL.terrain}.` : 'Hinders no one.']; }
    if (t === T_RAMPART) return ['Nothing can stand on it. Winged knights fly over; a Siege knight can breach it (R12).'];
    if (t === T_MIRE) return [`A non-Wraith knight with Might ${BAL.mireThreshold} or more sinks (Heavy always). Wraiths +${BAL.wraithMire}. Leaders can't enter (R11).`];
    return ['Open Field: no bonus, no penalty.'];
  },
  setHover(sq) {
    if (sq === this.hover) return;
    this.hover = sq;
    this.updateMarks(); this.updatePreview(); this.updateInspect();
  },

  /* ---------- input ---------- */
  onDown(e) {
    if (e.button !== 0) return;
    if (Queue.running) { Queue.skipNow(); return; }
    if (this.phase !== 'idle' || HUD.dlgOpen()) return;
    this.kbd = false;
    const sq = Board.sqAt(e.clientX, e.clientY);
    if (sq < 0) { this.select(null); return; }
    // a target of the current selection: committed on release over the same square
    if (this.sel && this.isTarget(sq)) { this.drag = { sq, commit: true, x: e.clientX, y: e.clientY }; return; }
    // otherwise pick up what's here (highlights show at once, before release)
    this.clickSq(sq);
    if (this.sel && this.sel.kind !== 'hand') this.drag = { sq, from: sq, x: e.clientX, y: e.clientY, moved: false };
  },
  onMove(e) {
    if (!this.mounted || UI.current !== 'match') return;
    if (e.pointerType === 'mouse' && this.kbd && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) { this.kbd = false; this.updateMarks(); }
    const sq = Board.sqAt(e.clientX, e.clientY);
    if (this.drag) { if (Math.abs(e.clientX - this.drag.x) + Math.abs(e.clientY - this.drag.y) > 6) this.drag.moved = true; }
    if (e.target.closest && (e.target.closest('.m-board') || this.drag)) this.setHover(sq);
  },
  onUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d || this.phase !== 'idle') return;
    const sq = Board.sqAt(e.clientX, e.clientY);
    if (d.commit) { if (sq === d.sq) this.clickSq(sq); return; }
    // a drag from a card (board or hand) onto a target
    if (d.moved && sq >= 0 && sq !== d.from && this.isTarget(sq)) this.clickSq(sq);
  },
  onHandDown(e) {
    if (e.button !== 0) return;
    if (Queue.running) { Queue.skipNow(); return; }
    if (this.phase !== 'idle' || HUD.dlgOpen()) return;
    const iid = HUD.handSlotOf(e.target);
    if (iid == null) return;
    if (this.sel && this.sel.kind === 'hand' && this.sel.iid === iid) { this.select(null); return; }
    this.select({ kind: 'hand', iid });
    this.drag = { from: -1, x: e.clientX, y: e.clientY, moved: false };
  },
  onRight(e) {
    if (Queue.running) { Queue.skipNow(); return; }
    const sq = Board.sqAt(e.clientX, e.clientY);
    if (this.via) { this.via = null; this.updateMarks(); this.updateActs(); return; }
    if (this.sel) { this.select(null); }
    this.hover = sq; this.updateInspect();
  },
  isTarget(sq) {
    const T = this.T;
    if (!T) return false;
    if (this.via) return sq === this.via.to || this.via.list.some(a => a.via === sq);
    const id = this.view.board[sq];
    return T.eng.has(sq) || T.move.has(sq) || T.place.has(sq) || T.breach.has(sq) || T.castSq.has(sq) || (id >= 0 && T.unit.has(id));
  },
  // a square chosen (click, Enter, drop)
  clickSq(sq) {
    if (this.phase !== 'idle') return;
    if (this.via) {
      const a = this.engageAt(sq);
      if (a) return this.commit(a);
      this.via = null; this.updateMarks(); this.updateActs(); this.updatePreview();
      return;
    }
    const T = this.T;
    if (this.sel && T) {
      if (T.eng.has(sq)) {
        const list = T.eng.get(sq);
        if (list.length === 1) return this.commit(list[0]);
        this.via = { to: sq, list };
        this.updateMarks(); this.updateActs(); this.updatePreview();
        return;
      }
      const a = T.move.get(sq) || T.place.get(sq) || T.breach.get(sq) || T.castSq.get(sq);
      if (a) return this.commit(a);
      const id = this.view.board[sq];
      if (id >= 0 && T.unit.has(id)) return this.commit(T.unit.get(id));
    }
    const id = this.view.board[sq];
    if (id >= 0) {
      const u = this.unitV(id);
      if (u.o === this.viewer) return this.select(u.k === 'L' ? { kind: 'leader' } : { kind: 'unit', u: id });
    }
    this.select(null);
  },
  async commit(a) {
    if (this.phase !== 'idle') return;
    if (a.t === 'lmove' && this.view.board[a.sq] >= 0) {          // R9: the game asks first
      const u = this.unitS(this.view.board[a.sq]);
      this.phase = 'dlg';
      const ok = await HUD.confirm(`Your Leader will step onto <b>${esc(u.c >= 0 ? CARDS[u.c].name : 'your card')}</b> and send it to the Barrow (R9).`, 'Trample it', 'Cancel');
      this.phase = 'idle';
      if (!ok) return;
    }
    this.send(a);
  },
  async endTurn() {
    if (this.phase !== 'idle' || HUD.dlgOpen()) return;
    if (Save.meta.settings.confirmEnd !== false && !this.autoplay && this.sc.units.some(u => u.o === this.viewer && u.k === 'K' && u.can)) {
      this.phase = 'dlg';
      const ok = await HUD.confirm('Some of your knights can still act. End the turn anyway?', 'End turn', 'Keep playing');
      this.phase = 'idle';
      if (!ok) return;
    }
    this.send({ t: 'end' });
  },

  /* ---------- keyboard (and the pad, through Pad → onKey) ---------- */
  onKey(e) {
    if (!this.mounted || UI.current !== 'match' || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key;
    if (k === 'Shift') { this.fast = true; return; }
    if (HUD.curtainOpen()) { if (k === 'Enter' || k === ' ') { e.preventDefault(); HUD.curtainDone(); } return; }
    if (HUD.dlgOpen()) {
      if (k === 'Enter') { e.preventDefault(); const y = HUD.el.dlgBox.querySelector('.md-yes, button'); if (y) y.click(); }
      else if (k === 'Escape') { e.preventDefault(); HUD.closeDlg(false); }
      return;
    }
    if (Queue.running) { if (k === ' ' || k === 'Enter' || k === 'Escape') { e.preventDefault(); Queue.skipNow(); } return; }
    if (k === 'f' || k === 'F') return this.cycleSpeed();
    if (k === '?' || k === 'h' && !this.sel) return this.help();
    if (this.phase === 'over') { if (k === 'Enter') UI.show('result'); return; }
    if (k === 'Escape') { e.preventDefault(); if (this.via) { this.via = null; this.updateMarks(); this.updateActs(); } else if (this.sel) this.select(null); else this.menu(); return; }
    if (this.phase !== 'idle') return;
    const arrows = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[k]) { e.preventDefault(); return this.moveCursor(...arrows[k]); }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); if (!this.kbd || this.cursor < 0) return this.moveCursor(0, 0); return this.clickSq(this.cursor); }
    if (k === 'Tab') { e.preventDefault(); return this.cycleUnits(e.shiftKey ? -1 : 1); }
    if (k >= '1' && k <= '9') {
      const i = +k - 1;
      if (this.via && this.via.list[i]) return this.commit(this.via.list[i]);
      const h = this.sc.hand[i];
      if (h) { this.kbd = true; return this.select(this.sel && this.sel.kind === 'hand' && this.sel.iid === h.iid ? null : { kind: 'hand', iid: h.iid }); }
      return;
    }
    if (k === 'l' || k === 'L') { this.kbd = true; this.cursor = this.sc.players[this.viewer].leaderSq; return this.select({ kind: 'leader' }); }
    if (k === 'e' || k === 'E') return this.endTurn();
    if (k === '[' || k === ']') return this.cycleHand(k === ']' ? 1 : -1);
    const key = k.toUpperCase();
    if (key === 'V') return this.toggleUp();
    if (this.T) { const b = this.T.buttons.find(x => x.key === key); if (b) return this.commit(b.act); }
  },
  moveCursor(dr, dc) {
    const n = this.view.n;
    if (!this.kbd || this.cursor < 0) {
      this.kbd = true;
      this.cursor = this.hover >= 0 ? this.hover : this.selSq() >= 0 ? this.selSq() : this.sc.players[this.viewer].leaderSq;
    } else {
      if (this.viewer === 1) { dr = -dr; dc = -dc; }        // the viewer's back row is always at the bottom
      const r = Math.max(0, Math.min(n - 1, ((this.cursor / n) | 0) + dr)), c = Math.max(0, Math.min(n - 1, (this.cursor % n) + dc));
      this.cursor = r * n + c;
    }
    this.hover = -1;
    this.updateMarks(); this.updateInspect(); this.updatePreview();
  },
  cycleUnits(dir) {
    const mine = this.sc.units.filter(u => u.o === this.viewer && u.can).sort((a, b) => a.sq - b.sq);
    if (!mine.length) return;
    const cur = this.sel && this.sel.kind !== 'hand' ? mine.findIndex(u => (this.sel.kind === 'leader' ? u.k === 'L' : u.id === this.sel.u)) : -1;
    const u = mine[(cur + dir + mine.length) % mine.length];
    this.kbd = true; this.cursor = u.sq;
    this.select(u.k === 'L' ? { kind: 'leader' } : { kind: 'unit', u: u.id });
  },
  cycleHand(dir) {
    const h = this.sc.hand;
    if (!h.length) return;
    const cur = this.sel && this.sel.kind === 'hand' ? h.findIndex(x => x.iid === this.sel.iid) : -1;
    this.kbd = true;
    this.select({ kind: 'hand', iid: h[(cur + dir + h.length) % h.length].iid });
  },
  help() {
    HUD.confirm(`<h3>Keys</h3><table class="keys">
      <tr><td>Arrows</td><td>move the cursor</td></tr><tr><td>Enter / Space</td><td>select, confirm</td></tr>
      <tr><td>Esc / right-click</td><td>cancel (Esc with nothing selected: menu)</td></tr><tr><td>Tab, Shift+Tab</td><td>next / previous card that can act</td></tr>
      <tr><td>1–5, [ ]</td><td>a card in your hand</td></tr><tr><td>L</td><td>your Leader</td></tr>
      <tr><td>U / S / C</td><td>unveil / change stance / cast the selected card</td></tr><tr><td>V</td><td>a veiled knight: its next move also unveils it (one action)</td></tr><tr><td>1–9 (picking a square to engage from)</td><td>that square</td></tr>
      <tr><td>E</td><td>end the turn</td></tr><tr><td>F</td><td>animation speed</td></tr>
      <tr><td>Space, click</td><td>skip an animation</td></tr><tr><td>Hold Shift</td><td>fast-forward</td></tr>
      <tr><td>Pad</td><td>D-pad cursor, A confirm, B cancel, Y end turn, LB / RB cycle cards, LT / RT hand, Start menu</td></tr></table>`, 'Close', null);
  },
  speedLabel() { const s = Save.meta.settings.speed; return s === 0 ? 'Instant' : s + '×'; },
  cycleSpeed() { const s = Save.meta.settings.speed, next = s === 1 ? 2 : s === 2 ? 0 : 1; Save.meta.settings.speed = next; Save.saveMeta(); HUD.setSpeed(this.speedLabel()); },
  async menu() {
    if (HUD.dlgOpen() || this.phase === 'pass') return;
    const st = Save.meta.settings, prev = this.phase;
    if (prev === 'idle') this.phase = 'dlg';
    const v = await HUD.choose('<h3>Menu</h3>', [
      { label: 'Resume', key: 'Esc', value: 'resume' },
      { label: `Animation speed: ${this.speedLabel()}`, value: 'speed' },
      { label: `Clash close-ups: ${st.closeups === false ? 'off' : 'on'}`, value: 'close' },
      { label: `Screen shake: ${st.shake === false ? 'off' : 'on'}`, value: 'shake' },
      { label: `Ask before ending a turn: ${st.confirmEnd === false ? 'no' : 'yes'}`, value: 'confirm' },
      { label: 'Keys', key: '?', value: 'help' },
      ...(this.phase !== 'over' && !this.truth.over ? [{ label: 'Concede', value: 'concede' }] : []),
      { label: 'Quit to the title', value: 'quit' },
    ]);
    if (this.phase === 'dlg') this.phase = prev;
    if (v === 'speed') { this.cycleSpeed(); return this.menu(); }
    if (v === 'close') { st.closeups = st.closeups === false; Save.saveMeta(); return this.menu(); }
    if (v === 'shake') { st.shake = st.shake === false; Save.saveMeta(); return this.menu(); }
    if (v === 'confirm') { st.confirmEnd = st.confirmEnd === false; Save.saveMeta(); return this.menu(); }
    if (v === 'help') return this.help();
    if (v === 'concede') { const ok = await HUD.confirm('Concede the duel?', 'Concede', 'Cancel'); if (ok) this.concede(); }
    if (v === 'quit') { Queue.skipNow(); this.phase = 'over'; this.truth = null; UI.show('title'); }
  },
  concede() {
    const p = this.mode === 'ai' ? 0 : this.viewer;
    Queue.skipNow();
    this.phase = 'busy';
    this.apply({ t: 'concede', p });
  },

  /* ---------- the turn loop ---------- */
  send(a) {
    if (this.phase !== 'idle') return;
    this.sel = null; this.T = null; this.via = null;
    this.phase = 'busy';
    this.apply(a);
  },
  async apply(a) {
    let res;
    try { res = Rules.apply(this.truth, a); }
    catch (err) { console.error(err); this.phase = 'idle'; this.refresh(); return; }
    const actor = this.truth.active;
    this.truth = res.state;
    this.history.push(a);
    this.last = { a, actor };
    // what the viewer sees of it
    const evs = Rules.viewEvents(res.state, res.events, this.viewer);
    HUD.preview(null); Board.setMarks({});
    this.bar = this.sc.players.map(P => P.barrow.length);
    HUD.setEnd(false);
    this.drawHand();
    const ai = actor === this.aiSeat || this.autoplay;
    const sp = Save.meta.settings.speed;
    await Queue.play(evs, sp === 0 ? 0 : sp * (ai ? UI_T.aiSpeed : 1));
    this.next();
  },
  next() {
    const s = this.truth;
    if (!s) return;
    if (s.over) return this.finish();
    if (this.mode === 'hot' && s.active !== this.viewer) {
      this.phase = 'pass';
      HUD.hand([], true);
      HUD.curtain(`${this.names[s.active]}, take the seat`, `${this.names[this.viewer]}, look away. Turn ${s.turn}.`).then(() => {
        this.viewer = s.active;
        Board.setViewer(this.viewer);
        this.turnBanner();
        this.next();          // idle for the new player (or the dev panel's "AI plays me" carries on)
      });
      this.refresh();
      return;
    }
    if (s.active === this.aiSeat || (this.autoplay && s.active === this.viewer)) {
      this.phase = 'ai';
      this.refresh();
      setTimeout(() => this.aiStep(), Queue.d(UI_T.aiPause) || 0);
      return;
    }
    this.phase = 'idle';
    this.refresh();
  },
  aiStep() {
    if (this.phase !== 'ai' || !this.truth || this.truth.over) return;
    const p = this.truth.active;
    const player = p === this.aiSeat ? this.ai : (this.helper || (this.helper = AI.player('knight', { seed: 99 })));
    const a = player.act(Rules.view(this.truth, p));
    this.phase = 'busy';
    this.apply(a);
  },
  turnBanner() {
    const s = this.truth, p = s.active;
    const you = this.mode === 'ai' ? p === 0 : true;
    HUD.banner(this.mode === 'ai' ? (you ? 'Your turn' : 'Their turn') : `${this.names[p]}'s turn`, `Turn ${s.turn}`, p, Queue.d(UI_T.turnBanner) || 1);
  },
  finish() {
    this.phase = 'over';
    this.refresh();
    const s = this.truth, me = this.mode === 'ai' ? 0 : -1;
    this.result = {
      mode: this.mode, winner: s.winner, reason: s.reason, me, names: this.names.slice(), turns: s.turn,
      resolve: [s.p[0].resolve, s.p[1].resolve], rmax: [s.p[0].rmax, s.p[1].rmax], stats: { ...this.stats, secs: Math.round((performance.now() - this.stats.started) / 1000) },
      map: MAPS[this.cfg.map].name, leaders: this.sc.players.map(P => P.leaderCard >= 0 ? CARDS[P.leaderCard].name : '?'),
      replay: { cfg: this.cfg, seed: this.seed, actions: this.history.slice() },
    };
    if (this.mode === 'ai' && s.winner === 0) { Save.meta.stats.wins++; } else if (this.mode === 'ai' && s.winner === 1) Save.meta.stats.losses++;
    Save.meta.stats.matches++; Save.saveMeta();
    const text = s.winner === 2 ? 'A draw' : this.mode === 'ai' ? (s.winner === 0 ? 'Victory' : 'Defeat') : `${this.names[s.winner]} wins`;
    HUD.banner(text, Look.REASONS[s.reason] || '', s.winner === 2 ? -1 : s.winner, 1600);
    HUD.actions('The duel is over. Enter for the result.', [{ key: 'Enter', label: 'See the result', cb: () => UI.show('result') }]);
    setTimeout(() => { if (this.phase === 'over' && UI.current === 'match') UI.show('result'); }, 1900);
  },

  /* ---------- one event → the board and HUD (→ how long to wait) ---------- */
  event(e, Q) {
    const me = this.viewer, d = ms => Q.d(ms), B = Board;
    const uname = id => { const u = B.unit(id); return !u ? 'a card' : u.k === 'L' ? `${this.names[u.o]}'s Leader` : u.c >= 0 ? CARDS[u.c].name : 'A veiled card'; };
    const ctx = { name: p => this.names[p], you: p => this.mode === 'ai' && p === 0, unit: uname };
    const line = Look.eventText(e, ctx);
    const at = sq => B.center(sq);
    const floatAt = (sq, text, cls, ms) => { const c = at(sq); HUD.float(c.x, c.y - 20, text, cls, ms || d(UI_T.floater) || 1); };
    const unitSq = id => B.sqOfUnit(id);
    const st = this.stats;
    switch (e.e) {
      case 'turn': if (this.mode === 'ai') this.turnBannerFor(e.p, e.turn, d); return d(UI_T.turnBanner * 0.4);
      case 'command': HUD.cmdTo(e.p, me, e.cmd); return 0;
      case 'draw': return 0;
      case 'muster': case 'set': case 'place': case 'raise': {
        if (e.e !== 'raise') st.played[e.p]++;
        HUD.log(line, e.p === me ? 'me' : 'them');
        const known = e.p === me && e.card != null;
        const kind = known ? Rules.card(e.card).k : '?';
        B.addUnit({ id: e.u, o: e.p, sq: e.sq, k: kind, v: 1, c: known ? e.card : -1, st: known ? 0 : -1, sh: false, arc: -1, m: known && kind === 'K' ? Rules.card(e.card).might : -1, ct: known && kind === 'K' ? Rules.card(e.card).ctr : -1, mb: known ? Rules.card(e.card).might : -1, cb: known ? Rules.card(e.card).ctr : -1, can: false }, d(UI_T.muster));
        if (e.cmd != null) HUD.cmdTo(e.p, me, e.cmd);
        if (e.e === 'raise') floatAt(e.sq, 'Raised', 'fx');
        if (this.helperLog) this.helperLog(e);
        return d(UI_T.muster);
      }
      case 'move': case 'push': {
        const u = B.unit(e.u);
        if (!u) return 0;
        let kind = e.e === 'push' ? 'push' : 'hop';
        if (kind === 'hop' && u.c >= 0 && u.k === 'K') {
          const c = Rules.card(u.c), tr = c.tr | (u.arc >= 0 ? Rules.card(u.arc).gtr : 0);
          if (c.cls === C_WING || (tr & TR_WINGED)) kind = 'fly'; else if (tr & TR_MOUNTED) kind = 'gallop';
        }
        // flying over cards shows anyway: a path through an occupied square is a flight
        if (kind === 'hop' && e.path.slice(1, -1).some(sq => this.occupied(sq, e.u))) kind = 'fly';
        const step = kind === 'fly' ? d(UI_T.fly) : kind === 'gallop' ? d(UI_T.gallop) : kind === 'push' ? d(UI_T.push) : d(UI_T.hop);
        const ms = B.moveUnit(e.u, e.path, kind, step);
        if (e.e === 'push') floatAt(e.path[e.path.length - 1], 'Pushed', 'fx', d(UI_T.floater * 0.7) || 1);
        // arriving on home terrain: "+5"
        const end = e.path[e.path.length - 1];
        if (u.c >= 0 && u.k === 'K' && !u.v && this.terrainNow(end) === Rules.card(u.c).dom) setTimeout(() => { floatAt(end, `+${BAL.terrain}`, 'up', d(UI_T.floater * 0.8) || 1); B.flash(end, 'rgba(230,210,120,.6)', d(400) || 1); }, ms);
        return ms;
      }
      case 'unveil': {
        if (!e.free) HUD.log(line, '');
        const c = Rules.card(e.card);
        B.flipUnit(e.u, { v: 0, c: e.card, k: c.k, st: e.st, m: c.might, ct: c.ctr, mb: c.might, cb: c.ctr }, d(UI_T.unveil));
        return d(UI_T.unveil);
      }
      case 'stance': B.turnUnit(e.u, e.st, d(UI_T.stance)); return d(UI_T.stance);
      case 'acted': B.jolt(e.u, d(UI_T.acted)); return d(UI_T.acted);
      case 'clash': return this.clash(e, Q, line);
      case 'repelled': HUD.log(line); B.jolt(e.u, d(UI_T.acted)); floatAt(unitSq(e.u), 'Repelled', 'tie'); return d(UI_T.acted);
      case 'fall': {
        HUD.log(line, 'fall');
        const u = B.unit(e.u);
        if (u) { st.fell[u.o]++; HUD.count(u.o, me, 'barrow', ++this.bar[u.o]); }
        if (e.why === 'sink' || e.why === 'smite' || e.why === 'trampled') floatAt(e.sq, e.why === 'sink' ? 'Sinks' : e.why === 'smite' ? 'Smitten' : 'Trampled', 'down');
        B.removeUnit(e.u, e.why, d(UI_T.fall));
        return d(UI_T.fall * 0.8);
      }
      case 'damage': {
        HUD.log(line, 'dmg');
        const P = this.sc.players[e.p];
        st.dealt[1 - e.p] += e.n;
        HUD.resolveTo(e.p, me, e.resolve, P.rmax);
        const r = HUD.resolveAt(e.p, me);
        HUD.float(r.x, r.y, `−${e.n}`, 'dmg big', d(UI_T.floater) || 1);
        floatAt(P.leaderSq, `−${e.n}`, 'dmg', d(UI_T.floater) || 1);
        B.shake(Math.min(12, 2 + e.n * 0.4));
        B.flash(P.leaderSq, 'rgba(160,30,20,.55)', d(UI_T.damage) || 1);
        return d(UI_T.damage);
      }
      case 'heal': { HUD.log(line, 'me'); HUD.resolveTo(e.p, me, e.resolve, this.sc.players[e.p].rmax); const r = HUD.resolveAt(e.p, me); HUD.float(r.x, r.y, `+${e.n}`, 'up big', d(UI_T.floater) || 1); return d(UI_T.floater * 0.4); }
      case 'spring': {
        st.snares++;
        HUD.log(line, 'fx');
        B.flipUnit(e.u, { v: 0, c: e.card, k: 'S' }, d(UI_T.unveil));
        B.flash(e.sq, 'rgba(200,100,30,.7)', d(UI_T.callout) || 1);
        floatAt(e.sq, CARDS[e.card].name + '!', 'callout', d(UI_T.callout * 1.4) || 1);
        B.shake(3);
        return d(UI_T.callout);
      }
      case 'effect': {
        const sq = unitSq(e.src);
        B.glow(e.src, d(UI_T.callout));
        if (e.card != null && sq >= 0) floatAt(sq, CARDS[e.card].name, 'fx', d(UI_T.callout) || 1);
        return d(UI_T.callout * 0.6);
      }
      case 'buff': {
        const sq = unitSq(e.u);
        if (sq >= 0) floatAt(sq, e.n == null ? '?' : e.set ? `= ${e.n}` : (e.n > 0 ? '+' : '−') + Math.abs(e.n), e.n < 0 ? 'down' : 'up');
        return d(UI_T.floater * 0.35);
      }
      case 'shackle': HUD.log(line, 'fx'); B.patchUnit(e.u, { sh: true }); floatAt(unitSq(e.u), 'Shackled', 'down'); return d(UI_T.floater * 0.5);
      case 'cast': {
        st.played[e.p]++;
        HUD.log(line, e.p === me ? 'me' : 'them');
        if (e.u != null) B.removeUnit(e.u, 'cast', d(UI_T.fall));
        const c = B.center(Math.floor(this.view.n * this.view.n / 2));
        HUD.float(c.x, c.y - 40, CARDS[e.card].name, 'callout edict', d(UI_T.callout * 1.4) || 1);
        if (e.tsq != null) B.flash(e.tsq, 'rgba(110,60,150,.55)', d(UI_T.callout) || 1);
        if (e.tu != null) B.glow(e.tu, d(UI_T.callout));
        return d(UI_T.callout);
      }
      case 'arm': {
        st.played[e.p]++;
        HUD.log(line, e.p === me ? 'me' : 'them');
        B.patchUnit(e.u, { arc: e.card });
        if (e.cmd != null) HUD.cmdTo(e.p, me, e.cmd);
        floatAt(unitSq(e.u), CARDS[e.card].name, 'up');
        B.glow(e.u, d(UI_T.floater * 0.5));
        return d(UI_T.floater * 0.4);
      }
      case 'unarm': B.patchUnit(e.u, { arc: -1 }); return 0;
      case 'fizzle': {
        HUD.log(line, 'fx');
        const sq = e.u != null ? unitSq(e.u) : -1;
        if (sq >= 0) { B.jolt(e.u, d(UI_T.stance) || 1); floatAt(sq, 'No effect', 'down'); }
        return d(UI_T.floater * 0.45);
      }
      case 'terrain': B.paintSq(e.sq, e.t, d(UI_T.terrain)); return d(UI_T.terrain * 0.4);
      case 'breach': HUD.log(line); B.paintSq(e.sq, T_OPEN, d(UI_T.terrain)); B.burst(e.sq, '#9a8a72', 14, 'shard', d(500) || 1); B.shake(3); return d(UI_T.terrain);
      case 'oath': {
        HUD.log(line, 'fx');
        const L = this.sc.players[e.p];
        B.flash(L.leaderSq, 'rgba(230,200,110,.6)', d(UI_T.callout) || 1);
        floatAt(L.leaderSq, OATHS[e.oath].name, 'callout oath', d(UI_T.callout * 1.4) || 1);
        return d(UI_T.callout);
      }
      case 'check': HUD.log(line, 'dmg'); floatAt(this.sc.players[e.p].leaderSq, 'Check!', 'callout check', d(UI_T.callout * 1.5) || 1); B.shake(4); return d(UI_T.callout);
      case 'timeout': HUD.log(line); return 0;
      case 'end': return 0;
      case 'over': HUD.log(line, 'sys'); return d(400);
      default: return 0;
    }
  },
  turnBannerFor(p, turn, d) {
    HUD.banner(this.mode === 'ai' ? (p === 0 ? 'Your turn' : 'Their turn') : `${this.names[p]}'s turn`, `Turn ${turn}`, p, d(UI_T.turnBanner) || 1);
  },
  // the board as the viewer last saw it (the scene before this action): is a card on that square?
  occupied(sq, except) { const u = this.sc.units.find(x => x.sq === sq); return !!u && u.id !== except; },
  terrainNow(sq) { return this.view.terrain[sq]; },

  // the clash close-up: both cards face off, the modifiers fly in, the result stamps (PLAN "Juice by moment")
  clash(e, Q, line) {
    const B = Board, d = ms => Q.d(ms), me = this.viewer;
    const floatAt = (sq, txt, cls) => { const c = B.center(sq); HUD.float(c.x, c.y - 20, txt, cls, d(UI_T.floater) || 1); };
    const a = B.unit(e.a), t = B.unit(e.d);
    this.stats.clashes++;
    if (e.leader) this.stats.hits++;
    HUD.log(line, 'clash');
    if (!a || !t) return 0;
    const after = Q.ahead();
    const aFell = after.some(x => x.e === 'fall' && x.u === e.a), dFell = after.some(x => x.e === 'fall' && x.u === e.d);
    const outcome = e.leader ? 'hit' : aFell && dFell ? 'both' : dFell ? 'win' : aFell ? 'lose' : 'repel';
    const countered = after.some(x => x.e === 'fall' && x.u === e.a && x.why === 'countered');
    if (countered) this.stats.counters++;
    const aSq = B.sqOfUnit(e.a), dSq = B.sqOfUnit(e.d);
    const mod = (m, side) => Look.modText(m, side === 'a' ? { sq: aSq, terrain: this.view.terrain, card: a.c, foe: t.c } : { sq: dSq, terrain: this.view.terrain, card: t.c, foe: a.c });
    const who = u => u.o === me ? 'mine' : 'theirs';
    const text = e.leader ? `Direct hit! −${e.av}` : countered ? 'Countered!' : outcome === 'win' ? `${CARDS[a.c].name} wins` : outcome === 'lose' ? `${CARDS[t.c].name} holds` : outcome === 'both' ? 'Both fall' : 'Repelled';
    const cls = e.leader || countered ? 'big' : outcome === 'repel' || outcome === 'both' ? 'tie' : '';
    const diff = e.leader ? e.av : Math.abs(e.av - e.dv);
    this.lastClash = { e, a: { ...a }, t: { ...t }, outcome, text };
    if (Save.meta.settings.closeups === false || !Q.speed || Q.skip || this.fast) {
      B.jolt(e.a, d(UI_T.acted)); B.jolt(e.d, d(UI_T.acted));
      floatAt(dSq, text, cls || 'tie');
      return d(UI_T.clashHold);
    }
    const info = (u, m) => u.k === 'L'
      ? { html: `<div class="cd-top"><span class="cd-gl">${HUD.GLYPH.crown}</span></div><div class="cd-name">${esc(this.names[u.o])}'s Leader</div><div class="cd-kind">${esc(CARDS[u.c].name)}</div><div class="cd-res">Resolve ${this.sc.players[u.o].resolve}</div>`, color: HOUSES[u.o].field, cls: who(u) + ' leader' }
      : { html: HUD.cardHTML(u.c, m.m, m.ct), color: HUD.cardColor(u.c), cls: who(u) + (e.dst && u === t ? ' counter' : '') };
    const ms = HUD.closeup({ a: info(a, { m: e.av, ct: '' }), d: info(t, { m: '', ct: e.dv }), amods: e.amods, dmods: e.dmods, av: e.av, dv: e.dv, leader: !!e.leader, outcome: countered ? 'lose' : outcome, text, cls, mod }, Q.speed);
    // impact: hit-stop and shake scaled by the damage (never on small things)
    const impact = ms - Q.d(UI_T.clashHold);
    setTimeout(() => { if (!Q.skip) { B.shake(diff >= 4 ? Math.min(12, 2 + diff * 0.5) : 0); } }, impact);
    const stop = Math.min(UI_T.hitStopMax, UI_T.hitStop + diff * UI_T.hitStopPer);
    const out = Math.round(UI_T.clashOut / Q.speed);
    setTimeout(() => { if (!Q.skip) HUD.closeupOut(Q.speed); }, ms + Q.d(stop));
    return ms + Q.d(stop) + out;
  },
};
