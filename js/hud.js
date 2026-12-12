'use strict';
/* =========================================================
   HUD — the match screen's DOM: player panels (Resolve bar, Command candles, hand / deck / Barrow), the turn
   and log, the inspect panel, the clash preview, action buttons, the hand, the clash close-up, banners, floaters,
   dialogs and the hotseat curtain. Built once per page; every update writes into the same elements.
   It shows what Play hands it (all from Look / Rules.view); it never reads the match state and has no rules logic.
   Animations are CSS transform / opacity only.
   ========================================================= */
const HUD = (() => {
  let S = null;                  // the stage element
  const E = {};                  // cached elements
  const P = [];                  // player panels: [bottom, top]
  let logRows = [], logAt = 0, handSlots = [], actBtns = [], dlgResolve = null, curtainResolve = null;

  /* ---------- small drawn glyphs (SVG, currentColor) ---------- */
  const SV = (body, fill) => `<svg viewBox="-10 -10 20 20" class="gl" aria-hidden="true"><g fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
  const GLYPH = {
    sword: SV('<path d="M0-9V5M-4.5 3H4.5M0 5V8.5"/>'),
    bow: SV('<path d="M-4-8.5A9.5 9.5 0 0 1-4 8.5M1.5-7.5V7.5M-7 0H8M8 0L5.5-2M8 0L5.5 2"/>'),
    wing: SV('<path d="M-8 5Q-2-9 8-8M-7 6Q-1-5 7-4.5M-6 7Q0-1 6-1"/>'),
    faith: SV('<path d="M0-9V9M-6-3H6"/>'),
    shadow: SV('<path d="M3-8A8 8 0 1 0 3 8A6 6 0 1 1 3-8Z"/>', true),
    arcane: SV('<path d="M0-9L2.6-2.8L9-2.8L3.9 1.2L5.8 8L0 4L-5.8 8L-3.9 1.2L-9-2.8L-2.6-2.8Z"/>'),
    snare: SV('<circle r="8"/><path d="M-6-1L-4 4L-2-1L0 4L2-1L4 4L6-1"/>'),
    edict: SV('<path d="M-6-8H6V8H-6Z"/><circle cy="4" r="2.5" fill="currentColor"/>'),
    arms: SV('<path d="M-6 6L6-6M2-6H6V-2M-7 2L-2 7"/>'),
    crown: SV('<path d="M-8 5V-3L-4 1L0-6L4 1L8-3V5Z"/>', true),
  };
  const glyphOf = info => info.kind === 'K' ? GLYPH[CLASSES[info.cls]] || '' : info.kind === 'S' ? GLYPH.snare : info.kind === 'E' ? GLYPH.edict : GLYPH.arms;
  const DOM_COL = ['#c99a22', '#3f6b35', '#8f99a6', '#2f5f9a', '#a23a22', '#6f6a62', '#3d2a4f'];
  const frameOf = info => info.kind === 'S' ? '#4a4f57' : info.kind === 'E' ? '#7b5a2a' : info.kind === 'A' ? '#5a5f66' : info.dom >= 0 ? DOM_COL[info.dom] : '#6b5a44';
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const q = (s, r = S) => r.querySelector(s);

  /* ---------- build (once) ---------- */
  function build(stage) {
    S = stage;
    S.innerHTML = `
      <div class="m-left">
        <div class="pl pl-top"></div>
        <div class="m-turn"><div class="mt-num"></div><div class="mt-who"></div></div>
        <div class="m-log"></div>
        <div class="pl pl-bot"></div>
      </div>
      <div class="m-board" id="m-board"></div>
      <div class="m-chip"></div>
      <div class="m-right">
        <div class="insp">
          <div class="in-head"><span class="in-gl"></span><div><div class="in-name"></div><div class="in-sub"></div></div></div>
          <div class="in-stats"></div>
          <div class="in-lines"></div>
          <div class="in-status"></div>
        </div>
        <div class="m-prev"></div>
        <div class="m-acts"><div class="ma-hint"></div><div class="ma-btns"></div></div>
        <div class="m-ctl">
          <button class="m-btn" data-hud="speed" title="Animation speed (F)"></button>
          <button class="m-btn" data-hud="menu" title="Menu (Esc)">Menu</button>
        </div>
        <button class="m-end" data-hud="end">End turn <kbd>E</kbd></button>
      </div>
      <div class="m-hand"></div>
      <div class="m-close">
        <div class="mc-side mc-a"><div class="mc-card"></div><div class="mc-chips"></div><div class="mc-total"></div></div>
        <div class="mc-vs">vs</div>
        <div class="mc-side mc-d"><div class="mc-card"></div><div class="mc-chips"></div><div class="mc-total"></div></div>
        <div class="mc-result"></div>
      </div>
      <div class="m-banner"><div class="mb-text"></div><div class="mb-sub"></div></div>
      <div class="m-float"></div>
      <div class="m-dlg"><div class="md-box"></div></div>
      <div class="m-curtain"><div class="mcu-box"><div class="mcu-title"></div><div class="mcu-sub"></div><button class="t-btn primary mcu-go">I'm ready <kbd>Enter</kbd></button></div></div>`;
    for (const [k, s] of Object.entries({ board: '.m-board', chip: '.m-chip', turnNum: '.mt-num', turnWho: '.mt-who', log: '.m-log', insp: '.insp',
      inGl: '.in-gl', inName: '.in-name', inSub: '.in-sub', inStats: '.in-stats', inLines: '.in-lines', inStatus: '.in-status', prev: '.m-prev',
      hint: '.ma-hint', btns: '.ma-btns', speed: '[data-hud=speed]', end: '.m-end', hand: '.m-hand', close: '.m-close', banner: '.m-banner',
      float: '.m-float', dlg: '.m-dlg', dlgBox: '.md-box', curtain: '.m-curtain' })) E[k] = q(s);
    P[0] = panel(q('.pl-bot')); P[1] = panel(q('.pl-top'));
    for (let i = 0; i < 9; i++) { const r = el('div', 'lg-row'); E.log.appendChild(r); logRows.push(r); }
    for (let i = 0; i < BAL.hand; i++) {
      const s = el('div', 'hc', `<div class="hc-top"><span class="hc-gl"></span><span class="hc-cmd"></span></div><div class="hc-name"></div><div class="hc-kind"></div><div class="hc-text"></div><div class="hc-stats"><span class="hc-m"></span><span class="hc-c"></span></div><div class="hc-key">${i + 1}</div>`);
      s.dataset.slot = i;
      E.hand.appendChild(s);
      handSlots.push({ el: s, ci: -2, gl: q('.hc-gl', s), cmd: q('.hc-cmd', s), name: q('.hc-name', s), kind: q('.hc-kind', s), text: q('.hc-text', s), m: q('.hc-m', s), c: q('.hc-c', s) });
    }
    for (let i = 0; i < 4; i++) { const b = el('button', 'm-btn ma-btn'); b.dataset.act = i; E.btns.appendChild(b); actBtns.push(b); }
    q('.mcu-go').onclick = () => curtainDone();
    return E.board;
  }
  function panel(root) {
    root.innerHTML = `
      <div class="pl-head"><span class="pl-pen"></span><span class="pl-name"></span><span class="pl-check">Check</span></div>
      <div class="pl-leader"></div>
      <div class="pl-res"><div class="pl-bar"><div class="pl-ghost"></div><div class="pl-fill"></div></div><span class="pl-num"></span></div>
      <div class="pl-cmd"></div>
      <div class="pl-counts"><span class="pl-hand" title="Cards in hand"></span><span class="pl-deck" title="Cards in the deck"></span><button class="pl-barrow" title="The Barrow (fallen and spent cards)"></button></div>`;
    const cmd = q('.pl-cmd', root), candles = [];
    for (let i = 0; i < BAL.cmdMax; i++) { const c = el('span', 'cn'); cmd.appendChild(c); candles.push(c); }
    const label = el('span', 'cn-num'); cmd.appendChild(label);
    return { root, pen: q('.pl-pen', root), name: q('.pl-name', root), check: q('.pl-check', root), leader: q('.pl-leader', root),
      fill: q('.pl-fill', root), ghost: q('.pl-ghost', root), num: q('.pl-num', root), candles, cmdNum: label,
      hand: q('.pl-hand', root), deck: q('.pl-deck', root), barrow: q('.pl-barrow', root), seat: -1, last: {} };
  }

  /* ---------- player panels and the turn ---------- */
  // names: [name of player 0, name of player 1]; me: the viewer (bottom panel)
  function sync(sc, names) {
    for (let side = 0; side < 2; side++) {
      const p = side === 0 ? sc.me : 1 - sc.me, pl = P[side], X = sc.players[p], L = pl.last;
      if (pl.seat !== p) {
        pl.seat = p; pl.root.dataset.p = p;
        pl.pen.style.background = HOUSES[p].field; pl.pen.style.borderColor = HOUSES[p].metal;
        pl.barrow.dataset.p = p; L.res = null;
      }
      if (L.name !== names[p]) pl.name.textContent = L.name = names[p];
      if (L.lc !== X.leaderCard) { L.lc = X.leaderCard; const c = Look.cardInfo(X.leaderCard); pl.leader.innerHTML = `${GLYPH.crown}<b>${esc(c.name)}</b><span>${c.oaths.map(o => esc(o.split(':')[0])).join(' · ') || 'no Oath'}</span>`; pl.leader.title = c.oaths.join('\n'); }
      setResolve(side, X.resolve, X.rmax, false);
      if (L.cmd !== X.cmd) { L.cmd = X.cmd; pl.candles.forEach((c, i) => c.classList.toggle('lit', i < X.cmd)); pl.cmdNum.textContent = X.cmd; }
      if (L.hand !== X.hand) pl.hand.textContent = `✋ ${L.hand = X.hand}`;
      if (L.deck !== X.deck) pl.deck.textContent = `▤ ${L.deck = X.deck}`;
      if (L.bar !== X.barrow.length) { L.bar = X.barrow.length; pl.barrow.textContent = `Barrow ${L.bar}`; }
      pl.check.classList.toggle('on', X.check);
      pl.root.classList.toggle('active', sc.active === p && !sc.over);
    }
    E.turnNum.textContent = `Turn ${sc.turn}`;
    E.turnWho.textContent = sc.over ? 'The duel is over' : sc.active === sc.me ? (names[sc.me] === 'You' ? 'Your turn' : `${names[sc.me]}'s turn`) : `${names[sc.active]}'s turn`;
    E.turnWho.dataset.p = sc.active;
  }
  // the Resolve bar: transform only; the pale ghost bar drains after the real one (fighting-game style)
  function setResolve(side, v, max, animate) {
    const pl = P[side], L = pl.last;
    const f = Math.max(0, Math.min(1, v / max));
    if (L.res === v && L.max === max) return;
    const was = L.res;
    L.res = v; L.max = max;
    pl.num.textContent = `${v} / ${max}`;
    pl.fill.style.transform = `scaleX(${f})`;
    pl.root.classList.toggle('low', f <= 0.25);
    if (animate && was != null && v < was) {
      pl.ghost.style.transitionDelay = UI_T.ghost + 'ms';
    } else pl.ghost.style.transitionDelay = '0ms';
    pl.ghost.style.transform = `scaleX(${f})`;
  }
  function resolveTo(p, me, v, max) { setResolve(p === me ? 0 : 1, v, max, true); }
  function cmdTo(p, me, cmd) {
    const pl = P[p === me ? 0 : 1];
    pl.last.cmd = cmd; pl.candles.forEach((c, i) => c.classList.toggle('lit', i < cmd)); pl.cmdNum.textContent = cmd;
  }
  function count(p, me, what, n) {
    const pl = P[p === me ? 0 : 1];
    if (what === 'hand') pl.hand.textContent = `✋ ${pl.last.hand = n}`;
    else if (what === 'deck') pl.deck.textContent = `▤ ${pl.last.deck = n}`;
    else if (what === 'barrow') { pl.barrow.textContent = `Barrow ${pl.last.bar = n}`; bump(pl.barrow); }
  }
  // where a player's Resolve number sits on the stage (damage floaters land there)
  function resolveAt(p, me) {
    const pl = P[p === me ? 0 : 1], r = pl.num, x = r.offsetLeft + r.offsetWidth / 2, base = pl.root;
    return { x: base.offsetLeft + base.parentElement.offsetLeft + x, y: base.parentElement.offsetTop + base.offsetTop + r.offsetTop };
  }
  function bump(e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }

  /* ---------- the log ---------- */
  function log(text, cls = '') {
    if (!text) return;
    const r = logRows[logAt % logRows.length];
    logAt++;
    r.textContent = text; r.className = 'lg-row ' + cls;
    E.log.appendChild(r);              // a move, not a rebuild: the oldest row goes to the bottom with the new text
  }
  function clearLog() { for (const r of logRows) { r.textContent = ''; r.className = 'lg-row'; } logAt = 0; }

  /* ---------- inspect ---------- */
  // info: null | { hidden, o, name, sub, glyph info, stats: [[label, value, base, mods text]], lines, status }
  function inspect(info) {
    E.insp.classList.toggle('empty', !info);
    if (!info) { E.inName.textContent = ''; E.inSub.textContent = 'Hover a square or a card to inspect it.'; E.inGl.innerHTML = ''; E.inStats.innerHTML = ''; E.inLines.innerHTML = ''; E.inStatus.textContent = ''; return; }
    E.inGl.innerHTML = info.glyph || '';
    E.inGl.style.color = info.color || '';
    E.inName.textContent = info.name;
    E.inSub.textContent = info.sub || '';
    E.inStats.innerHTML = (info.stats || []).map(([k, v, base, why]) =>
      `<div class="is-row"><span>${esc(k)}</span><b class="${v > base ? 'up' : v < base ? 'down' : ''}">${v}</b><em>${esc(why || '')}</em></div>`).join('');
    E.inLines.innerHTML = (info.lines || []).map(l => `<p>${esc(l)}</p>`).join('');
    E.inStatus.textContent = info.status || '';
  }
  function cardInspect(ci, extra = {}) {
    const c = Look.cardInfo(ci);
    const stats = c.kind === 'K' ? [['Might', c.might, c.might], ['Counter', c.ctr, c.ctr]] : [];
    const sub = [c.legend ? 'Legendary' : '', c.kind === 'K' ? `${c.domName} · ${c.clsName}` : c.kindName, c.traits.join(', '), c.kind === 'K' || c.kind === 'A' ? `Command ${c.cmd}` : '', `DC ${c.dc}`].filter(Boolean).join(' · ');
    return Object.assign({ name: c.name, sub, glyph: glyphOf(c), color: frameOf(c), stats, lines: c.lines.concat(extra.leader ? c.oaths : []) }, extra);
  }

  /* ---------- the clash preview ---------- */
  // pv: Look.preview result; ctx: { me, aName, dName, mod(m, side) → text }
  function preview(pv, ctx, chipAt) {
    if (!pv) { E.prev.classList.remove('on'); E.chip.classList.remove('on'); return; }
    let head, cls;
    if (pv.hidden) { head = 'Veiled: unknown'; cls = 'unk'; }
    else switch (pv.outcome) {
      case 'hit': head = `Direct hit: they lose ${pv.dmg[1 - ctx.me]}`; cls = 'win'; break;
      case 'win': head = pv.dmg[1 - ctx.me] ? `Wins, they lose ${pv.dmg[1 - ctx.me]}` : 'Wins, no damage'; cls = 'win'; break;
      case 'lose': head = pv.dmg[ctx.me] ? `Loses, you lose ${pv.dmg[ctx.me]}` : 'Loses'; cls = 'lose'; break;
      case 'both': head = 'Both fall, no damage'; cls = 'tie'; break;
      case 'repel': head = 'Repelled: nobody falls'; cls = 'tie'; break;
      default: head = 'An effect stops the clash'; cls = 'tie';
    }
    const side = (name, v, mods, sideKey) => `<div class="pv-side"><div class="pv-name">${esc(name)}</div>${(mods || []).map(m => `<span class="pv-mod ${m.n < 0 && m.src !== 'might' && m.src !== 'counter' ? 'down' : ''}">${esc(ctx.mod(m, sideKey))}</span>`).join('')}<div class="pv-val">${v == null || v < 0 ? '?' : v}</div></div>`;
    let body = side(ctx.aName, pv.av, pv.amods, 'a');
    if (pv.hidden) body += `<div class="pv-side unk"><div class="pv-name">Veiled card</div><p>A knight in either stance, a Snare or an Edict (R20).</p><div class="pv-val">?</div></div>`;
    else if (pv.leader) body += `<div class="pv-side"><div class="pv-name">${esc(ctx.dName)}</div><p>Leaders take the attacker's Might as damage.</p></div>`;
    else body += side(ctx.dName + (pv.dst ? ' (Counter)' : ''), pv.dv, pv.dmods, 'd');
    const notes = [];
    if (pv.fx) notes.push('Includes card effects.');
    if (pv.near) notes.push(`${pv.near} veiled card${pv.near > 1 ? 's' : ''} nearby could spring.`);
    if (!pv.hidden && pv.dst && pv.outcome === 'lose') notes.push('Counter stance: the attacker falls.');
    E.prev.className = 'm-prev on ' + cls;
    E.prev.innerHTML = `<div class="pv-head">${esc(head)}</div><div class="pv-body">${body}</div>${notes.length ? `<div class="pv-note">${esc(notes.join(' '))}</div>` : ''}`;
    if (chipAt) {
      E.chip.className = 'm-chip on ' + cls;
      E.chip.textContent = head;
      E.chip.style.transform = `translate(${Math.round(chipAt.x)}px, ${Math.round(chipAt.y)}px) translate(-50%, -100%)`;
    } else E.chip.classList.remove('on');
  }

  /* ---------- action bar ---------- */
  function actions(hint, buttons) {
    E.hint.textContent = hint || '';
    actBtns.forEach((b, i) => {
      const x = buttons[i];
      b.style.display = x ? '' : 'none';
      if (x) { b.innerHTML = `${esc(x.label)} <kbd>${esc(x.key)}</kbd>`; b.onclick = x.cb; b.disabled = !!x.disabled; }
    });
  }
  function setEnd(on, label) { E.end.disabled = !on; if (label) E.end.firstChild.textContent = label + ' '; }
  function setSpeed(label) { E.speed.textContent = label; }

  /* ---------- the hand ---------- */
  // cards: [{ iid, card, playable, selected }] (null slots are empty); hidden: the hand is turned over (hotseat curtain, AI)
  function hand(cards, hidden) {
    E.hand.classList.toggle('hidden', !!hidden);
    handSlots.forEach((s, i) => {
      const x = cards[i];
      s.el.classList.toggle('empty', !x);
      if (!x) { s.ci = -2; return; }
      s.el.dataset.iid = x.iid;
      s.el.classList.toggle('dim', !x.playable);
      s.el.classList.toggle('sel', !!x.selected);
      if (s.ci === x.card) return;
      s.ci = x.card;
      const c = Look.cardInfo(x.card);
      s.el.style.setProperty('--frame', frameOf(c));
      s.el.classList.toggle('legend', !!c.legend);
      s.gl.innerHTML = glyphOf(c);
      s.cmd.textContent = c.kind === 'K' || c.kind === 'A' ? c.cmd : '';
      s.name.textContent = c.name;
      s.kind.textContent = c.kind === 'K' ? `${c.domName} ${c.clsName}${c.traits.length ? ' · ' + c.traits.join(', ') : ''}` : c.kindName;
      s.text.textContent = c.lines.join(' ');
      s.m.textContent = c.kind === 'K' ? c.might : ''; s.c.textContent = c.kind === 'K' ? c.ctr : '';
      s.el.classList.toggle('knight', c.kind === 'K');
    });
  }
  function handSlotOf(target) { const e = target.closest && target.closest('.hc'); return e && !e.classList.contains('empty') ? +e.dataset.iid : null; }
  function handRect(iid) { const s = handSlots.find(x => x.el.dataset.iid == iid); return s ? { x: s.el.offsetLeft + E.hand.offsetLeft + s.el.offsetWidth / 2, y: E.hand.offsetTop } : null; }

  /* ---------- the clash close-up ---------- */
  // d: { a: info, d: info (or leader), amods, dmods, av, dv, outcome, dst, leader, ctxMod(m, side) } → ms
  function closeup(d, speed) {
    const k = speed, t = ms => Math.round(ms / k);
    const C = E.close;
    const fill = (side, info, mods, total, key) => {
      const s = q('.mc-' + side, C), card = q('.mc-card', s), chips = q('.mc-chips', s), tot = q('.mc-total', s);
      card.innerHTML = info.html; card.style.setProperty('--frame', info.color);
      card.className = 'mc-card ' + (info.cls || '');
      chips.innerHTML = '';
      let run = 0;
      (mods || []).forEach((m, i) => {
        if (m.src === 'set') run = m.n + run; else run += m.n;
        const c = el('span', 'mc-chip' + (m.n < 0 && m.src !== 'might' && m.src !== 'counter' ? ' down' : ''), esc(d.mod(m, key)));
        c.style.animationDelay = t(UI_T.clashIn + i * UI_T.clashChip) + 'ms';
        c.style.animationDuration = t(220) + 'ms';
        chips.appendChild(c);
      });
      tot.textContent = total == null || total < 0 ? '' : total;
      tot.style.animationDelay = t(UI_T.clashIn + (mods || []).length * UI_T.clashChip) + 'ms';
      tot.style.animationDuration = t(260) + 'ms';
    };
    const nChips = Math.max((d.amods || []).length, (d.dmods || []).length);
    fill('a', d.a, d.amods, d.av, 'a');
    fill('d', d.d, d.leader ? [] : d.dmods, d.leader ? null : d.dv, 'd');
    const res = q('.mc-result', C), at = UI_T.clashIn + nChips * UI_T.clashChip + 180;
    res.textContent = d.text; res.className = 'mc-result ' + (d.cls || '');
    res.style.animationDelay = t(at) + 'ms'; res.style.animationDuration = t(300) + 'ms';
    q('.mc-a', C).classList.toggle('loser', d.outcome === 'lose' || d.outcome === 'both');
    q('.mc-d', C).classList.toggle('loser', d.outcome === 'win' || d.outcome === 'both');
    for (const x of C.querySelectorAll('.loser .mc-card')) x.style.animationDelay = t(at + 120) + 'ms';
    C.style.setProperty('--ci', t(UI_T.clashIn) + 'ms');
    C.classList.remove('on', 'out'); void C.offsetWidth; C.classList.add('on');
    const total = at + 300 + UI_T.clashHold;
    return t(total);
  }
  function closeupOut(speed) { const C = E.close; if (!C.classList.contains('on')) return 0; C.style.setProperty('--co', Math.round(UI_T.clashOut / speed) + 'ms'); C.classList.add('out'); setTimeout(() => C.classList.remove('on', 'out'), Math.round(UI_T.clashOut / speed)); return Math.round(UI_T.clashOut / speed); }
  function closeupHide() { E.close.classList.remove('on', 'out'); }
  // a card as HTML for the close-up (big)
  function cardHTML(ci, m, ct, extra = '') {
    const c = Look.cardInfo(ci);
    return `<div class="cd-top"><span class="cd-gl">${glyphOf(c)}</span><span class="cd-cmd">${c.kind === 'K' ? c.cmd : ''}</span></div><div class="cd-name">${esc(c.name)}</div><div class="cd-kind">${c.kind === 'K' ? `${esc(c.domName)} ${esc(c.clsName)}` : c.kindName}</div>${extra}${c.kind === 'K' ? `<div class="cd-stats"><span class="cd-m">${m}</span><span class="cd-c">${ct}</span></div>` : ''}`;
  }
  function cardColor(ci) { return frameOf(Look.cardInfo(ci)); }

  /* ---------- floaters, callouts, banners ---------- */
  function float(x, y, text, cls = '', ms = UI_T.floater) {
    const d = el('div', 'fl ' + cls);
    d.textContent = text;
    d.style.left = Math.round(x) + 'px'; d.style.top = Math.round(y) + 'px';
    d.style.animationDuration = ms + 'ms';
    E.float.appendChild(d);
    setTimeout(() => d.remove(), ms + 50);
  }
  function banner(text, sub, p, ms) {
    const b = E.banner;
    b.querySelector('.mb-text').textContent = text; b.querySelector('.mb-sub').textContent = sub || '';
    b.style.setProperty('--field', HOUSES[p] ? HOUSES[p].field : '#3a2a1a'); b.style.setProperty('--metal', HOUSES[p] ? HOUSES[p].metal : '#c9a24a');
    b.style.animationDuration = ms + 'ms';
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  }
  function clearFx() { E.float.innerHTML = ''; E.banner.classList.remove('on'); closeupHide(); }

  /* ---------- dialogs ---------- */
  function confirm(html, yes = 'Yes', no = 'No') {
    return new Promise(res => {
      dlgResolve = res;
      E.dlgBox.innerHTML = `<div class="md-text">${html}</div><div class="md-btns"><button class="t-btn md-yes">${esc(yes)} <kbd>Enter</kbd></button>${no ? `<button class="t-btn md-no">${esc(no)} <kbd>Esc</kbd></button>` : ''}</div>`;
      q('.md-yes', E.dlgBox).onclick = () => closeDlg(true);
      const n = q('.md-no', E.dlgBox); if (n) n.onclick = () => closeDlg(false);
      E.dlg.classList.add('on');
    });
  }
  // a dialog with any buttons: [{ label, key?, value }]
  function choose(html, buttons) {
    return new Promise(res => {
      dlgResolve = res;
      E.dlgBox.innerHTML = `<div class="md-text">${html}</div><div class="md-btns col">${buttons.map((b, i) => `<button class="t-btn" data-i="${i}">${esc(b.label)}${b.key ? ` <kbd>${esc(b.key)}</kbd>` : ''}</button>`).join('')}</div>`;
      E.dlgBox.querySelectorAll('button').forEach(b => { b.onclick = () => closeDlg(buttons[+b.dataset.i].value); });
      E.dlg.classList.add('on');
    });
  }
  function closeDlg(v) { if (!dlgResolve) return; const r = dlgResolve; dlgResolve = null; E.dlg.classList.remove('on'); r(v); }
  const dlgOpen = () => !!dlgResolve;
  function barrow(title, cards) {
    const by = {};
    for (const ci of cards) by[ci] = (by[ci] || 0) + 1;
    const rows = Object.entries(by).map(([ci, n]) => { const c = Look.cardInfo(+ci); return `<li style="--frame:${frameOf(c)}"><span class="br-gl">${glyphOf(c)}</span>${esc(c.name)}${n > 1 ? ` <b>×${n}</b>` : ''}</li>`; }).join('');
    return confirm(`<h3>${esc(title)}</h3>${rows ? `<ul class="br-list">${rows}</ul>` : '<p>Empty.</p>'}`, 'Close', null);
  }
  function curtain(title, sub) {
    return new Promise(res => {
      curtainResolve = res;
      q('.mcu-title').textContent = title; q('.mcu-sub').textContent = sub || '';
      E.curtain.classList.add('on');
    });
  }
  function curtainDone() { if (!curtainResolve) return; const r = curtainResolve; curtainResolve = null; E.curtain.classList.remove('on'); r(); }
  const curtainOpen = () => !!curtainResolve;
  function reset() { closeDlg(undefined); curtainDone(); clearFx(); clearLog(); for (const pl of P) { pl.last = {}; pl.seat = -1; } for (const s of handSlots) s.ci = -2; preview(null); inspect(null); }

  return { build, sync, resolveTo, cmdTo, count, resolveAt, log, clearLog, inspect, cardInspect, preview, actions, setEnd, setSpeed, hand, handSlotOf, handRect,
    closeup, closeupOut, closeupHide, cardHTML, cardColor, float, banner, clearFx, confirm, choose, closeDlg, dlgOpen, barrow, curtain, curtainDone, curtainOpen,
    reset, glyphOf, GLYPH, get el() { return E; } };
})();
