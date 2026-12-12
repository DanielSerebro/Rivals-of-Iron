'use strict';
/* =========================================================
   Board — the war table: a 7×7 campaign map on vellum, with cards standing in carved stands.
   Draws only what Look.scene() returns (and what the event queue tells it to animate): never the match state.

   Layers (stacked canvases, PLAN "Performance and optimization"):
     terrain   the map: drawn once per match (and a square again when an effect repaints it)
     marks     Banner ranges, the Muster ring, selection, targets, the engage arrow: redrawn when they change
     units     the cards: redrawn when a card changes, or each frame while something moves
     fx        particles and square flashes: drawn only while one is alive
   The loop runs only while a tween, particle, flash or shake is alive: idle draws nothing.
   Card faces are drawn once per look into small cached bitmaps (key: card, stats, stance, side).

   Coordinates: squares r*n + c (row 0 = Player 1's back row). The viewer's back row is always at the bottom
   (flip = true for Player 2). Display units keep float (r, c) for animation.
   ========================================================= */
const Board = (() => {
  const PAD = 24, CELL = 78;
  let N = 7, SIZE = 7 * CELL + 2 * PAD;
  let wrap = null, cv = {}, cx = {}, K = 1, rect = null, off = { x: 0, y: 0 };
  let flip = false, me = 0, sc = null, terrain = null, painting = new Map();
  const D = new Map();                  // display units by id
  let M = {};                           // marks (from Play.marks)
  const tweens = [], parts = [], flashes = [];
  const MAX_PARTS = 180;
  let raf = 0, shakeT0 = 0, shakeAmt = 0;
  const dirty = { t: true, m: true, u: true };
  const stats = { frames: 0, draws: { t: 0, m: 0, u: 0, f: 0 }, hist: new Float32Array(120), hi: 0, last: 0, max: 0, faces: 0 };
  const faces = new Map();

  /* ---------- palette ---------- */
  const DOM_COL = ['#c99a22', '#3f6b35', '#8f99a6', '#2f5f9a', '#a23a22', '#6f6a62', '#3d2a4f'];
  const TINT = ['#ead27e', '#a9c48a', '#d5d9dc', '#9fbcd8', '#d9a07a', '#bdb5a6', '#9b8aa6', null, null, null];
  const INK = '#3a2a1a';
  const KIND_COL = { S: '#4a4f57', E: '#7b5a2a' };

  /* ---------- setup ---------- */
  function mount(el) {
    wrap = el;
    for (const k of ['t', 'm', 'u', 'f']) {
      const c = document.createElement('canvas');
      c.className = 'bd-layer bd-' + k;
      el.appendChild(c);
      cv[k] = c; cx[k] = c.getContext('2d');
    }
    addEventListener('resize', () => { rect = null; });
  }
  function setup(n, viewer) {
    N = n; SIZE = N * CELL + 2 * PAD; me = viewer; flip = viewer === 1;
    D.clear(); tweens.length = 0; parts.length = 0; flashes.length = 0; painting.clear(); terrain = null; sc = null; M = {};
    resize();
  }
  function setViewer(viewer) { me = viewer; flip = viewer === 1; faces.clear(); dirty.t = dirty.m = dirty.u = true; req(); }
  // backing size: CSS size × UI zoom × device pixels, so lines and text stay crisp at any zoom
  function resize() {
    const uz = +getComputedStyle(document.documentElement).getPropertyValue('--uz') || 1;
    const k = Math.min(3, uz * (window.devicePixelRatio || 1));
    wrap.style.width = wrap.style.height = SIZE + 'px';
    for (const c of Object.values(cv)) { c.width = Math.round(SIZE * k); c.height = Math.round(SIZE * k); c.style.width = c.style.height = SIZE + 'px'; }
    if (k !== K) faces.clear();
    K = k; rect = null;
    off = { x: wrap.offsetLeft, y: wrap.offsetTop };
    dirty.t = dirty.m = dirty.u = true; req();
  }

  /* ---------- geometry ---------- */
  const scr = (r, c) => ({ x: PAD + (flip ? N - 1 - c : c) * CELL + CELL / 2, y: PAD + (flip ? r : N - 1 - r) * CELL + CELL / 2 });
  const sqXY = sq => scr((sq / N) | 0, sq % N);
  const sqRect = sq => { const p = sqXY(sq); return [p.x - CELL / 2, p.y - CELL / 2, CELL, CELL]; };
  // a square → stage coordinates (for floaters and the HUD), in the stage's own (unzoomed) pixels
  function center(sq) { const p = sqXY(sq); return { x: off.x + p.x, y: off.y + p.y }; }
  function sqAt(clientX, clientY) {
    if (!rect) rect = wrap.getBoundingClientRect();
    const f = SIZE / rect.width, x = (clientX - rect.left) * f - PAD, y = (clientY - rect.top) * f - PAD;
    if (x < 0 || y < 0 || x >= N * CELL || y >= N * CELL) return -1;
    let col = (x / CELL) | 0, row = (y / CELL) | 0;
    if (flip) col = N - 1 - col; else row = N - 1 - row;
    return row * N + col;
  }

  /* ---------- the loop (idle stops it) ---------- */
  function req() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    const t0 = performance.now();
    if (tweens.length) { stepTweens(now); dirty.u = true; }
    if (painting.size) dirty.t = true;
    if (dirty.t) { drawTerrain(now); dirty.t = false; stats.draws.t++; }
    if (dirty.m) { drawMarks(); dirty.m = false; stats.draws.m++; }
    if (dirty.u) { drawUnits(); dirty.u = false; stats.draws.u++; }
    const fxAlive = parts.length || flashes.length;
    if (fxAlive || stats.fxShown) { drawFx(now); stats.draws.f++; stats.fxShown = !!fxAlive; }
    let shaking = false;
    if (shakeAmt) {
      const t = (now - shakeT0) / UI_T.shake;
      if (t >= 1) { shakeAmt = 0; wrap.style.transform = ''; }
      else { const a = shakeAmt * (1 - t); wrap.style.transform = `translate(${(Math.sin(now * 0.09) * a).toFixed(1)}px, ${(Math.cos(now * 0.13) * a * 0.7).toFixed(1)}px)`; shaking = true; }
    }
    const ms = performance.now() - t0;
    stats.frames++; stats.last = ms; if (ms > stats.max) stats.max = ms;
    stats.hist[stats.hi = (stats.hi + 1) % stats.hist.length] = ms;
    if (tweens.length || parts.length || flashes.length || painting.size || shaking) req();
  }

  /* ---------- tweens ---------- */
  const EASE = {
    lin: t => t, out: t => 1 - (1 - t) * (1 - t), inOut: t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
    back: t => { const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    arc: t => Math.sin(Math.PI * t),           // 0 → 1 → 0 (hops)
  };
  // tween one display property: from → to over dur ms, starting after delay
  function tw(u, key, from, to, dur, delay = 0, ease = 'out') {
    if (dur <= 0) { u[key] = ease === 'arc' ? 0 : to; dirty.u = true; req(); return; }
    const now = performance.now();
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].u === u && tweens[i].key === key && tweens[i].t0 >= now + delay) tweens.splice(i, 1);
    tweens.push({ u, key, from, to, t0: now + delay, dur, ease: EASE[ease] });
    if (!delay) u[key] = from;
    req();
  }
  function stepTweens(now) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i];
      if (now < w.t0) continue;
      const t = Math.min(1, (now - w.t0) / w.dur);
      w.u[w.key] = w.from + (w.to - w.from) * w.ease(t);
      if (t >= 1) { if (w.ease === EASE.arc) w.u[w.key] = 0; tweens.splice(i, 1); if (w.done) w.done(); }
    }
  }
  // skip: every animation jumps to its end
  function finish() {
    for (const w of tweens.splice(0)) { w.u[w.key] = w.ease === EASE.arc ? 0 : w.to; if (w.done) w.done(); }
    parts.length = 0; flashes.length = 0;
    for (const [sq] of painting) painting.delete(sq);
    for (const [id, u] of D) if (u.gone) D.delete(id);
    shakeAmt = 0; if (wrap) wrap.style.transform = '';
    dirty.t = dirty.m = dirty.u = true; req();
  }

  /* ---------- the scene ---------- */
  function disp(x) {
    return Object.assign({ fr: (x.sq / N) | 0, fc: x.sq % N, lift: 0, alpha: 1, scale: 1, rot: x.st === 1 ? 1 : 0, fx: 1, jolt: 0, glow: 0, gone: false }, x);
  }
  // the scene after a batch of events: snaps every card to where it stands
  function sync(scene) {
    sc = scene;
    if (!terrain || terrain.length !== scene.terrain.length || terrain.some((t, i) => t !== scene.terrain[i])) { terrain = scene.terrain.slice(); dirty.t = true; }
    const seen = new Set();
    for (const x of scene.units) {
      seen.add(x.id);
      const u = D.get(x.id);
      if (!u) { D.set(x.id, disp(x)); continue; }
      Object.assign(u, x, { fr: (x.sq / N) | 0, fc: x.sq % N, lift: 0, alpha: 1, scale: 1, rot: x.st === 1 ? 1 : 0, fx: 1, jolt: 0, gone: false });
    }
    for (const id of [...D.keys()]) if (!seen.has(id)) D.delete(id);
    dirty.u = dirty.m = true; req();
  }
  function setMarks(m) { M = m || {}; dirty.m = true; req(); }
  const unit = id => D.get(id);
  const sqOfUnit = id => { const u = D.get(id); return u ? Math.round(u.fr) * N + Math.round(u.fc) : -1; };

  /* ---------- animation primitives (the queue calls these; each returns how long it takes) ---------- */
  function addUnit(x, dur) {
    const u = disp(x);
    D.set(x.id, u);
    tw(u, 'alpha', 0, 1, dur * 0.5);
    tw(u, 'scale', 1.5, 1, dur, 0, 'back');
    burst(x.sq, '#8a6a3a', 10, 'dust', dur * 0.6);
    return dur;
  }
  // path: squares from the start; kind 'hop' | 'gallop' | 'fly' | 'push'
  function moveUnit(id, path, kind, step) {
    const u = D.get(id);
    if (!u || path.length < 2) return 0;
    if (kind === 'fly') {
      const a = path[0], b = path[path.length - 1];
      tw(u, 'fr', (a / N) | 0, (b / N) | 0, step, 0, 'inOut'); tw(u, 'fc', a % N, b % N, step, 0, 'inOut');
      tw(u, 'lift', 0, 1.6, step, 0, 'arc');
      u.sq = b;
      return step;
    }
    let t = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      tw(u, 'fr', (a / N) | 0, (b / N) | 0, step, t, kind === 'push' ? 'out' : 'inOut');
      tw(u, 'fc', a % N, b % N, step, t, kind === 'push' ? 'out' : 'inOut');
      if (kind !== 'push') tw(u, 'lift', 0, kind === 'gallop' ? 0.35 : 0.5, step, t, 'arc');
      t += step;
    }
    u.fr = (path[0] / N) | 0; u.fc = path[0] % N;
    u.sq = path[path.length - 1];
    if (kind === 'push') burst(u.sq, '#7a6a5a', 6, 'dust', step);
    return t;
  }
  function removeUnit(id, why, dur) {
    const u = D.get(id);
    if (!u) return 0;
    if (dur <= 0) { D.delete(id); dirty.u = true; req(); return 0; }
    u.gone = true;
    const sq = Math.round(u.fr) * N + Math.round(u.fc);
    const col = why === 'sink' ? '#203a40' : why === 'smite' ? '#f3e2a0' : u.c >= 0 && CARDS[u.c].kind === 'knight' && Rules.card(u.c).cls >= 3 ? '#8a5ab0' : '#b8b0a0';
    burst(sq, col, why === 'erased' || why === 'sprung' ? 8 : 18, 'shard', dur);
    tw(u, 'alpha', 1, 0, dur, 0, 'lin');
    tw(u, 'scale', 1, why === 'sink' ? 0.4 : 0.75, dur);
    tweens[tweens.length - 1].done = () => { if (D.get(id) === u && u.gone) D.delete(id); };
    return dur;
  }
  // unveil: the card flips (scale x through 0) and shows its face halfway
  function flipUnit(id, patch, dur) {
    const u = D.get(id);
    if (!u) return 0;
    if (dur <= 0) { Object.assign(u, patch); dirty.u = true; req(); return 0; }
    tw(u, 'fx', 1, 0, dur / 2, 0, 'inOut');
    const w = tweens[tweens.length - 1];
    w.done = () => { Object.assign(u, patch); tw(u, 'fx', 0, 1, dur / 2, 0, 'out'); };
    return dur;
  }
  function turnUnit(id, st, dur) {
    const u = D.get(id);
    if (!u) return 0;
    u.st = st;
    tw(u, 'rot', u.rot, st ? 1 : 0, dur, 0, 'back');
    return dur;
  }
  function jolt(id, dur) { const u = D.get(id); if (!u) return 0; tw(u, 'jolt', 0, 1, dur, 0, 'arc'); return dur; }
  function glow(id, dur) { const u = D.get(id); if (!u) return 0; tw(u, 'glow', 1, 0, dur, 0, 'lin'); return dur; }
  function patchUnit(id, patch) { const u = D.get(id); if (u) { Object.assign(u, patch); dirty.u = true; req(); } }
  function paintSq(sq, t, dur) {
    if (!terrain) return 0;
    painting.set(sq, { from: terrain[sq], t0: performance.now(), dur });
    terrain[sq] = t;
    dirty.t = true; req();
    return dur;
  }
  function flash(sq, color, dur) { flashes.push({ sq, color, t0: performance.now(), dur }); req(); }
  function burst(sq, color, n, kind, dur = 500) {
    if (Save.meta && Save.meta.settings.reduced) return;
    const p = sqXY(sq);
    for (let i = 0; i < n && parts.length < MAX_PARTS; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.4 + Math.random()) * (kind === 'shard' ? 2.6 : 1.3);
      parts.push({ x: p.x + (Math.random() - 0.5) * CELL * 0.4, y: p.y + CELL * (kind === 'dust' ? 0.3 : 0), vx: Math.cos(a) * s, vy: Math.sin(a) * s - (kind === 'shard' ? 1.5 : 0.4),
        g: kind === 'shard' ? 0.12 : -0.01, r: kind === 'shard' ? 2 + Math.random() * 3 : 3 + Math.random() * 4, color, t0: performance.now(), life: dur * (0.7 + Math.random() * 0.6), kind, rot: Math.random() * 6 });
    }
    req();
  }
  function shake(amt) {
    if (Save.meta && (Save.meta.settings.shake === false || Save.meta.settings.reduced)) return;
    shakeAmt = Math.min(12, shakeAmt + amt); shakeT0 = performance.now(); req();
  }

  /* ---------- terrain layer ---------- */
  // a seeded random per square, so the vignettes never change between draws
  function srand(seed) { let x = seed * 9301 + 49297; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }
  function drawTerrain(now) {
    const g = cx.t;
    g.setTransform(K, 0, 0, K, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    // the vellum sheet with a gilt frame
    const bg = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.2, SIZE / 2, SIZE / 2, SIZE * 0.75);
    bg.addColorStop(0, '#efe2bf'); bg.addColorStop(1, '#cdb283');
    g.fillStyle = bg; roundRect(g, 2, 2, SIZE - 4, SIZE - 4, 6); g.fill();
    g.strokeStyle = '#8a6a26'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(201,162,74,.7)'; g.lineWidth = 1; roundRect(g, 7, 7, SIZE - 14, SIZE - 14, 4); g.stroke();
    if (!terrain) return;
    for (let sq = 0; sq < N * N; sq++) {
      const pt = painting.get(sq);
      if (pt) {
        const t = Math.min(1, (now - pt.t0) / pt.dur);
        drawSquare(g, sq, pt.from, 1);
        drawSquare(g, sq, terrain[sq], t);
        if (t >= 1) painting.delete(sq);
      } else drawSquare(g, sq, terrain[sq], 1);
    }
    // grid
    g.strokeStyle = 'rgba(58,42,26,.45)'; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= N; i++) { g.moveTo(PAD + i * CELL, PAD); g.lineTo(PAD + i * CELL, PAD + N * CELL); g.moveTo(PAD, PAD + i * CELL); g.lineTo(PAD + N * CELL, PAD + i * CELL); }
    g.stroke();
    g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(PAD, PAD, N * CELL, N * CELL);
    // coordinates: A–G and 1–7 in the margin
    g.fillStyle = 'rgba(58,42,26,.75)'; g.font = '600 12px Alegreya, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < N; i++) {
      const col = flip ? N - 1 - i : i, row = flip ? i : N - 1 - i;
      g.fillText('ABCDEFGHI'[col], PAD + i * CELL + CELL / 2, SIZE - PAD / 2);
      g.fillText(String(row + 1), PAD / 2, PAD + i * CELL + CELL / 2);
    }
  }
  function drawSquare(g, sq, t, alpha) {
    const [x, y, w, h] = sqRect(sq), rnd = srand(sq * 31 + t * 7 + 3);
    g.save();
    g.globalAlpha = alpha;
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    if (TINT[t]) { g.fillStyle = TINT[t]; g.globalAlpha = alpha * 0.55; g.fillRect(x, y, w, h); g.globalAlpha = alpha; }
    else if (t !== T_OPEN) { g.fillStyle = t === T_MIRE ? '#2c3f3a' : '#9a8a72'; g.fillRect(x, y, w, h); }
    else { g.fillStyle = 'rgba(255,248,225,.25)'; g.fillRect(x, y, w, h); }
    g.strokeStyle = 'rgba(58,42,26,.55)'; g.fillStyle = 'rgba(58,42,26,.5)'; g.lineWidth = 1.1; g.lineCap = 'round';
    const R = () => rnd();
    switch (t) {
      case 0: // Plains: wheat strokes
        for (let i = 0; i < 7; i++) { const px = x + 10 + R() * (w - 20), py = y + 14 + R() * (h - 24); g.beginPath(); g.moveTo(px, py + 8); g.lineTo(px, py - 4); g.moveTo(px, py); g.lineTo(px - 3, py - 4); g.moveTo(px, py); g.lineTo(px + 3, py - 4); g.moveTo(px, py - 3); g.lineTo(px - 3, py - 7); g.moveTo(px, py - 3); g.lineTo(px + 3, py - 7); g.stroke(); }
        break;
      case 1: // Woodland: ink trees
        for (let i = 0; i < 5; i++) { const px = x + 12 + R() * (w - 24), py = y + 16 + R() * (h - 26), s = 6 + R() * 4; g.beginPath(); g.moveTo(px, py + s); g.lineTo(px, py + s + 4); g.stroke(); g.beginPath(); g.moveTo(px - s * 0.7, py + s); g.lineTo(px, py - s); g.lineTo(px + s * 0.7, py + s); g.closePath(); g.fillStyle = 'rgba(40,70,35,.45)'; g.fill(); g.stroke(); }
        break;
      case 2: // Highlands: peaks with hatching
        for (let i = 0; i < 3; i++) { const px = x + 14 + R() * (w - 28), py = y + 26 + R() * (h - 36), s = 9 + R() * 5; g.beginPath(); g.moveTo(px - s, py + s * 0.6); g.lineTo(px, py - s * 0.8); g.lineTo(px + s, py + s * 0.6); g.stroke(); for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(px + k * s / 4, py - s * 0.8 + k * s * 0.35); g.lineTo(px + k * s / 4 - 2, py + s * 0.6); g.stroke(); } }
        break;
      case 3: // Tidelands: waves
        for (let i = 0; i < 4; i++) { const py = y + 14 + i * (h - 20) / 4 + R() * 4, px = x + 8 + R() * 10; g.beginPath(); for (let k = 0; k < 3; k++) { const sx = px + k * 18; g.moveTo(sx, py); g.quadraticCurveTo(sx + 4.5, py - 5, sx + 9, py); g.quadraticCurveTo(sx + 13.5, py + 5, sx + 18, py); } g.stroke(); }
        break;
      case 4: // Badlands: cracks
        g.strokeStyle = 'rgba(110,40,20,.5)';
        for (let i = 0; i < 4; i++) { let px = x + R() * w, py = y + R() * h; g.beginPath(); g.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (R() - 0.5) * 22; py += (R() - 0.5) * 22; g.lineTo(px, py); } g.stroke(); }
        break;
      case 5: // Stronghold: flagstones
        g.strokeStyle = 'rgba(60,55,50,.5)';
        for (let row = 0; row < 4; row++) { const py = y + row * h / 4; g.beginPath(); g.moveTo(x, py); g.lineTo(x + w, py); g.stroke(); const o = (row % 2) * w / 6; for (let k = 0; k < 3; k++) { const px = x + o + k * w / 3; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + h / 4); g.stroke(); } }
        break;
      case 6: // Gravemoor: crosses and mist
        g.strokeStyle = 'rgba(40,20,50,.55)';
        for (let i = 0; i < 3; i++) { const px = x + 14 + R() * (w - 28), py = y + 16 + R() * (h - 30); g.beginPath(); g.moveTo(px, py - 7); g.lineTo(px, py + 7); g.moveTo(px - 4, py - 3); g.lineTo(px + 4, py - 3); g.stroke(); }
        g.strokeStyle = 'rgba(255,255,255,.35)';
        for (let i = 0; i < 2; i++) { const py = y + 20 + R() * (h - 30); g.beginPath(); g.moveTo(x + 6, py); g.bezierCurveTo(x + w * 0.3, py - 6, x + w * 0.6, py + 6, x + w - 6, py); g.stroke(); }
        break;
      case 8: { // Rampart: a drawn wall
        g.fillStyle = '#b9a98c'; g.fillRect(x + 6, y + 18, w - 12, h - 26);
        g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(x + 6, y + 18, w - 12, h - 26);
        g.fillStyle = '#b9a98c';
        for (let k = 0; k < 4; k++) { const bx = x + 6 + k * (w - 12) / 4 + 2; g.fillRect(bx, y + 10, (w - 12) / 4 - 7, 9); g.strokeRect(bx, y + 10, (w - 12) / 4 - 7, 9); }
        g.lineWidth = 1; g.strokeStyle = 'rgba(58,42,26,.5)';
        for (let row = 0; row < 3; row++) { const py = y + 18 + (row + 1) * (h - 26) / 4; g.beginPath(); g.moveTo(x + 6, py); g.lineTo(x + w - 6, py); g.stroke(); }
        break;
      }
      case 9: // Mire: dark water and ripples
        g.strokeStyle = 'rgba(160,200,190,.35)';
        for (let i = 0; i < 4; i++) { const px = x + 14 + R() * (w - 28), py = y + 14 + R() * (h - 28); g.beginPath(); g.ellipse(px, py, 8 + R() * 6, 2.5, 0, 0, Math.PI * 2); g.stroke(); }
        break;
      default: // Open Field: a few ink dots
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + 10 + R() * (w - 20), y + 10 + R() * (h - 20), 0.9, 0, 7); g.fill(); }
    }
    g.restore();
  }

  /* ---------- marks layer ---------- */
  function drawMarks() {
    const g = cx.m;
    g.setTransform(K, 0, 0, K, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    if (!sc) return;
    // Banner ranges: a faint heraldic border round each Leader's range (the viewer's stronger)
    for (let p = 0; p < 2; p++) {
      const P = sc.players[p];
      if (P.leaderSq < 0) continue;
      const lr = (P.leaderSq / N) | 0, lc = P.leaderSq % N, r = P.range;
      const r0 = Math.max(0, lr - r), r1 = Math.min(N - 1, lr + r), c0 = Math.max(0, lc - r), c1 = Math.min(N - 1, lc + r);
      const a = scr(r0, c0), b = scr(r1, c1);
      const x0 = Math.min(a.x, b.x) - CELL / 2 + 3, y0 = Math.min(a.y, b.y) - CELL / 2 + 3, x1 = Math.max(a.x, b.x) + CELL / 2 - 3, y1 = Math.max(a.y, b.y) + CELL / 2 - 3;
      g.save();
      g.strokeStyle = HOUSES[p].field; g.globalAlpha = p === me ? 0.75 : 0.4; g.lineWidth = 2; g.setLineDash([6, 4]);
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      g.restore();
    }
    const fillSq = (sq, color, inset = 2) => { const [x, y, w, h] = sqRect(sq); g.fillStyle = color; g.fillRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset); };
    const ringSq = (sq, color, lw = 2.5, inset = 3, dash) => { const [x, y, w, h] = sqRect(sq); g.save(); g.strokeStyle = color; g.lineWidth = lw; if (dash) g.setLineDash(dash); g.strokeRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset); g.restore(); };
    if (M.ring) for (const sq of M.ring) fillSq(sq, 'rgba(201,162,74,.20)');
    if (M.move) for (const sq of M.move) {
      fillSq(sq, M.trample && M.trample.has(sq) ? 'rgba(160,40,30,.22)' : 'rgba(40,70,120,.20)');
      const p = sqXY(sq);
      g.fillStyle = 'rgba(30,50,90,.55)'; g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill();
      if (M.home && M.home.has(sq)) { g.fillStyle = '#2e6b2e'; g.beginPath(); g.moveTo(p.x + 18, p.y - 26); g.lineTo(p.x + 24, p.y - 18); g.lineTo(p.x + 12, p.y - 18); g.closePath(); g.fill(); }
    }
    if (M.place) for (const sq of M.place) { fillSq(sq, 'rgba(201,162,74,.32)'); ringSq(sq, 'rgba(138,106,38,.9)', 1.5, 4, [4, 3]); }
    if (M.breach) for (const sq of M.breach) ringSq(sq, '#c46a1a', 3, 4, [5, 3]);
    if (M.castSq) for (const sq of M.castSq) { fillSq(sq, 'rgba(110,60,150,.18)'); ringSq(sq, 'rgba(110,60,150,.8)', 1.5, 5); }
    if (M.unitT) for (const sq of M.unitT) ringSq(sq, '#6e3c96', 3, 3);
    if (M.eng) for (const sq of M.eng) {
      ringSq(sq, '#a8221c', 3.5, 2);
      const tri = M.tri && M.tri.get(sq), p = sqXY(sq);
      if (tri != null) {          // weapon-triangle hint: ▲ advantage, ▼ disadvantage, ● neutral
        g.fillStyle = tri > 0 ? '#2e7a2e' : tri < 0 ? '#a8221c' : '#6b5a44';
        g.beginPath();
        const x = p.x + CELL / 2 - 13, y = p.y - CELL / 2 + 12;
        if (tri > 0) { g.moveTo(x, y - 6); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); }
        else if (tri < 0) { g.moveTo(x, y + 6); g.lineTo(x + 6, y - 5); g.lineTo(x - 6, y - 5); }
        else g.arc(x, y, 4.5, 0, 7);
        g.closePath(); g.fill();
      }
    }
    if (M.via) M.via.forEach((sq, i) => {
      ringSq(sq, '#c9a24a', 3, 4);
      const p = sqXY(sq);
      g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(p.x - CELL / 2 + 14, p.y - CELL / 2 + 14, 9, 0, 7); g.fill();
      g.fillStyle = '#2a1e14'; g.font = '700 12px Alegreya, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), p.x - CELL / 2 + 14, p.y - CELL / 2 + 14);
    });
    if (M.sel >= 0) ringSq(M.sel, '#e3c15b', 3.5, 1);
    if (M.hover >= 0 && M.hover !== M.sel) ringSq(M.hover, 'rgba(255,250,230,.85)', 1.5, 1);
    if (M.cursor >= 0) {           // the keyboard / pad cursor: gilt corner brackets
      const [x, y, w, h] = sqRect(M.cursor), k = 12;
      g.strokeStyle = '#f0d27a'; g.lineWidth = 3; g.beginPath();
      for (const [cx0, cy0, dx, dy] of [[x + 2, y + 2, 1, 1], [x + w - 2, y + 2, -1, 1], [x + 2, y + h - 2, 1, -1], [x + w - 2, y + h - 2, -1, -1]]) { g.moveTo(cx0 + dx * k, cy0); g.lineTo(cx0, cy0); g.lineTo(cx0, cy0 + dy * k); }
      g.stroke();
    }
    if (M.arrow) {                  // the engage arrow: attacker (or the square it engages from) → target
      const a = sqXY(M.arrow[0]), b = sqXY(M.arrow[1]);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const sx = a.x + ux * 14, sy = a.y + uy * 14, ex = b.x - ux * 18, ey = b.y - uy * 18;
      g.save(); g.strokeStyle = 'rgba(168,34,28,.9)'; g.fillStyle = 'rgba(168,34,28,.9)'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + ex) / 2 - uy * 14, (sy + ey) / 2 + ux * 14, ex, ey); g.stroke();
      g.beginPath(); g.moveTo(ex + ux * 10, ey + uy * 10); g.lineTo(ex - uy * 8 - ux * 4, ey + ux * 8 - uy * 4); g.lineTo(ex + uy * 8 - ux * 4, ey - ux * 8 - uy * 4); g.closePath(); g.fill();
      g.restore();
    }
  }

  /* ---------- units layer ---------- */
  function drawUnits() {
    const g = cx.u;
    g.setTransform(K, 0, 0, K, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    const list = [...D.values()];
    // back to front on screen; anything lifted (moving) last
    list.sort((a, b) => (a.lift > 0) - (b.lift > 0) || scr(a.fr, a.fc).y - scr(b.fr, b.fc).y);
    for (const u of list) drawUnit(g, u);
  }
  function drawUnit(g, u) {
    const p = scr(u.fr, u.fc), lift = u.lift * CELL * 0.28, isL = u.k === 'L';
    const w = CELL * (isL ? 0.66 : 0.6), h = CELL * (isL ? 0.82 : 0.78);
    g.save();
    g.globalAlpha = u.alpha;
    // shadow and the carved stand
    g.fillStyle = 'rgba(30,18,8,.35)';
    g.beginPath(); g.ellipse(p.x, p.y + h * 0.42, w * 0.55 * (1 - u.lift * 0.2), 6, 0, 0, 7); g.fill();
    g.translate(p.x + Math.sin(u.jolt * 20) * 3 * u.jolt, p.y - lift);
    // the stand: a wooden block under the card
    if (!u.rot || u.rot < 0.5) { g.fillStyle = '#5a3a1e'; roundRect(g, -w * 0.42, h * 0.36, w * 0.84, 8, 2); g.fill(); g.fillStyle = '#7a5230'; g.fillRect(-w * 0.42, h * 0.36, w * 0.84, 2); }
    g.rotate(u.rot * Math.PI / 2 * (u.o === me ? 1 : -1));
    g.scale(u.fx * u.scale, u.scale);
    const img = face(u, w, h);
    g.drawImage(img, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
    if (u.glow > 0) { g.globalAlpha = u.alpha * u.glow; g.strokeStyle = '#fff1b8'; g.lineWidth = 4; roundRect(g, -w / 2, -h / 2, w, h, 4); g.stroke(); g.globalAlpha = u.alpha; }
    g.restore();
    // pennant: own side points right, the enemy's left (and an outline), never colour alone
    if (u.alpha > 0.05) {
      g.save(); g.globalAlpha = u.alpha;
      const H = HOUSES[u.o], dir = u.o === me ? 1 : -1, px = p.x + (dir > 0 ? -w * 0.42 : w * 0.42), py = p.y - lift - h * 0.5;
      g.strokeStyle = '#3a2410'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, py + 8); g.lineTo(px, py - 10); g.stroke();
      g.fillStyle = H.field; g.beginPath(); g.moveTo(px, py - 10); g.lineTo(px + dir * 14, py - 6); g.lineTo(px, py - 2); g.closePath(); g.fill();
      g.strokeStyle = H.metal; g.lineWidth = 1; g.stroke();
      g.restore();
    }
  }

  /* ---------- card faces (cached bitmaps) ---------- */
  function face(u, w, h) {
    const hidden = u.c < 0, mine = u.o === me;
    const key = hidden ? `back${u.o}|${u.arc}` : [u.c, u.k, u.v, mine, u.m, u.ct, u.sh ? 1 : 0, u.arc, u.st, u.k === 'L' && sc ? sc.players[u.o].resolve : '', mine && sc && sc.active === me && !u.can ? 'd' : ''].join('|');
    let f = faces.get(key);
    if (f) return f;
    if (faces.size > 400) faces.clear();
    const c = document.createElement('canvas');
    c.width = Math.ceil((w + 6) * K); c.height = Math.ceil((h + 6) * K);
    const g = c.getContext('2d');
    g.setTransform(K, 0, 0, K, (w / 2 + 3) * K, (h / 2 + 3) * K);
    paintCard(g, u, w, h, hidden, mine);
    faces.set(key, c); stats.faces++;
    return c;
  }
  function paintCard(g, u, w, h, hidden, mine) {
    const x = -w / 2, y = -h / 2, H = HOUSES[u.o];
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
    if (hidden) {               // the house card back
      g.fillStyle = H.field; roundRect(g, x, y, w, h, 4); g.fill();
      g.shadowColor = 'transparent';
      g.strokeStyle = H.metal; g.lineWidth = 1.5; roundRect(g, x + 3, y + 3, w - 6, h - 6, 3); g.stroke();
      charge(g, H.charge, 0, -2, w * 0.32, H.metal);
      outline(g, x, y, w, h, mine);
      if (u.arc >= 0) armsBadge(g, x, y, w, h);
      return;
    }
    const card = Rules.card(u.c), isL = u.k === 'L';
    const frame = u.k === 'S' || u.k === 'E' ? KIND_COL[u.k] : card.dom >= 0 ? DOM_COL[card.dom] : '#6b5a44';
    g.fillStyle = frame; roundRect(g, x, y, w, h, 4); g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = '#f1e6c8'; roundRect(g, x + 3, y + 3, w - 6, h - 6, 3); g.fill();
    if (isL) {                  // a Leader: crown, house banner, Resolve on a shield
      g.fillStyle = H.field; g.fillRect(x + 3, y + 3, w - 6, h * 0.5);
      crown(g, 0, y + h * 0.22, w * 0.26, H.metal);
      glyph(g, card.cls, 0, y + h * 0.58, w * 0.2, INK);
      if (sc) {
        const R = sc.players[u.o].resolve;
        g.fillStyle = '#7a1d1d'; shield(g, 0, y + h - 13, 11); g.fill();
        g.fillStyle = '#fff6dc'; g.font = '700 12px Alegreya, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(R), 0, y + h - 14);
      }
    } else if (u.k === 'S' || u.k === 'E') {
      kindGlyph(g, u.k, 0, -3, w * 0.28);
      g.fillStyle = INK; g.font = '600 9px Alegreya, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(u.k === 'S' ? 'Snare' : 'Edict', 0, y + h - 9);
    } else {
      // class glyph large, class shield top left, Might (sword seal) bottom left, Counter (shield seal) bottom right
      glyph(g, card.cls, 0, -4, w * 0.3, INK);
      for (let i = 0; i < Math.min(card.cmd, 12); i++) { g.fillStyle = '#c9a24a'; g.fillRect(x + w - 8 - (i % 6) * 5, y + 6 + ((i / 6) | 0) * 5, 3, 3); }
      if (card.legend) { g.strokeStyle = '#e3c15b'; g.lineWidth = 1.5; roundRect(g, x + 1.5, y + 1.5, w - 3, h - 3, 4); g.stroke(); }
      seal(g, x + 11, y + h - 11, u.m, u.mb, '#7a1d1d');
      seal(g, x + w - 11, y + h - 11, u.ct, u.cb, '#2b4f8e');
    }
    if (u.v) {                  // own veiled card: a sash of the card back and a wax seal (the enemy sees only the back, R22)
      g.save(); g.beginPath(); g.moveTo(x, y + h * 0.42); g.lineTo(x, y); g.lineTo(x + w * 0.62, y); g.closePath(); g.clip();
      g.fillStyle = H.field; g.globalAlpha = 0.9; roundRect(g, x, y, w, h, 4); g.fill(); g.restore();
      g.fillStyle = '#9b1c1c'; g.beginPath(); g.arc(x + w - 9, y + 9, 6.5, 0, 7); g.fill();
      g.fillStyle = '#e8b0a0'; g.beginPath(); g.arc(x + w - 9, y + 9, 2.2, 0, 7); g.fill();
    }
    if (u.st === 1) { g.fillStyle = '#2b4f8e'; shield(g, x + 10, y + 12, 8); g.fill(); g.strokeStyle = '#e3c15b'; g.lineWidth = 1; g.stroke(); }
    if (u.sh) chains(g, x, y, w, h);
    if (u.arc >= 0) armsBadge(g, x, y, w, h);
    if (mine && sc && sc.active === me && !u.can) { g.fillStyle = 'rgba(30,20,10,.45)'; roundRect(g, x, y, w, h, 4); g.fill(); }
    outline(g, x, y, w, h, mine);
  }
  function outline(g, x, y, w, h, mine) {
    g.strokeStyle = mine ? '#e3c15b' : '#1b1410'; g.lineWidth = mine ? 1.5 : 2;
    roundRect(g, x, y, w, h, 4); g.stroke();
  }
  function seal(g, x, y, v, base, col) {
    g.fillStyle = col; g.beginPath(); g.arc(x, y, 8.5, 0, 7); g.fill();
    g.fillStyle = v > base ? '#b8f0a0' : v < base ? '#ffb0a0' : '#fff6dc';
    g.font = '700 11px Alegreya, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(v), x, y + 0.5);
  }
  function chains(g, x, y, w, h) {
    g.save(); g.strokeStyle = '#4a4a4a'; g.lineWidth = 1.6;
    for (const [ax, ay, bx, by] of [[x, y + h * 0.2, x + w, y + h * 0.8], [x + w, y + h * 0.2, x, y + h * 0.8]]) {
      const n = 7;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; g.beginPath(); g.ellipse(ax + (bx - ax) * t, ay + (by - ay) * t, 3.5, 2, Math.atan2(by - ay, bx - ax), 0, 7); g.stroke(); }
    }
    g.restore();
  }
  function armsBadge(g, x, y, w, h) {
    g.fillStyle = '#5a5f66'; g.beginPath(); g.arc(0, y + h - 4, 6, 0, 7); g.fill();
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(-2.5, y + h - 1.5); g.lineTo(2.5, y + h - 6.5); g.moveTo(-1, y + h - 6.5); g.lineTo(-3.5, y + h - 4); g.stroke();
  }
  function shield(g, x, y, r) { g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y - r); g.lineTo(x + r, y); g.quadraticCurveTo(x + r, y + r * 0.8, x, y + r * 1.2); g.quadraticCurveTo(x - r, y + r * 0.8, x - r, y); g.closePath(); }
  function crown(g, x, y, s, col) {
    g.fillStyle = col; g.beginPath(); g.moveTo(x - s, y + s * 0.5); g.lineTo(x - s, y - s * 0.3); g.lineTo(x - s * 0.5, y + s * 0.1); g.lineTo(x, y - s * 0.6); g.lineTo(x + s * 0.5, y + s * 0.1); g.lineTo(x + s, y - s * 0.3); g.lineTo(x + s, y + s * 0.5); g.closePath(); g.fill();
  }
  function charge(g, kind, x, y, s, col) {
    g.fillStyle = col; g.strokeStyle = col;
    if (kind === 'tower') {
      g.fillRect(x - s * 0.5, y - s * 0.4, s, s * 1.2);
      for (let i = 0; i < 3; i++) g.fillRect(x - s * 0.5 + i * s * 0.4, y - s * 0.65, s * 0.22, s * 0.3);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - s * 0.12, y + s * 0.3, s * 0.24, s * 0.5);
    } else {        // rose: five petals and a seed
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * s * 0.42, y + Math.sin(a) * s * 0.42, s * 0.36, 0, 7); g.fill(); }
      g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(x, y, s * 0.24, 0, 7); g.fill();
    }
  }
  // class glyphs: sword, bow, wing, faith, shadow, arcane
  function glyph(g, cls, x, y, s, col) {
    g.save(); g.translate(x, y); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = Math.max(1.5, s * 0.14); g.lineCap = 'round'; g.lineJoin = 'round';
    switch (cls) {
      case 0: g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s * 0.55); g.moveTo(-s * 0.45, s * 0.35); g.lineTo(s * 0.45, s * 0.35); g.moveTo(0, s * 0.55); g.lineTo(0, s * 0.9); g.stroke(); break;
      case 1: g.beginPath(); g.arc(-s * 0.35, 0, s * 0.95, -Math.PI / 2.6, Math.PI / 2.6); g.stroke(); g.lineWidth *= 0.5; g.beginPath(); g.moveTo(s * 0.2, -s * 0.78); g.lineTo(s * 0.2, s * 0.78); g.moveTo(-s * 0.7, 0); g.lineTo(s * 0.75, 0); g.stroke(); g.beginPath(); g.moveTo(s * 0.9, 0); g.lineTo(s * 0.6, -s * 0.18); g.lineTo(s * 0.6, s * 0.18); g.closePath(); g.fill(); break;
      case 2: for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-s * 0.8, s * 0.5); g.quadraticCurveTo(-s * 0.2 + i * s * 0.1, -s * 0.9 + i * s * 0.35, s * 0.9 - i * s * 0.15, -s * 0.8 + i * s * 0.42); g.stroke(); } break;
      case 3: g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s); g.moveTo(-s * 0.65, -s * 0.3); g.lineTo(s * 0.65, -s * 0.3); g.stroke(); break;
      case 4: g.beginPath(); g.arc(0, 0, s * 0.85, Math.PI * 0.25, Math.PI * 1.75); g.arc(s * 0.35, 0, s * 0.62, Math.PI * 1.6, Math.PI * 0.4, true); g.closePath(); g.fill(); break;
      case 5: g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 4 / 5; g.lineTo(Math.cos(a) * s, Math.sin(a) * s); } g.closePath(); g.stroke(); break;
      default: g.beginPath(); g.arc(0, 0, s * 0.5, 0, 7); g.stroke();
    }
    g.restore();
  }
  function kindGlyph(g, k, x, y, s) {
    g.save(); g.translate(x, y); g.lineWidth = 2; g.lineJoin = 'round';
    if (k === 'S') {            // iron jaws
      g.strokeStyle = '#3a3f45'; g.beginPath(); g.arc(0, 0, s, 0, 7); g.stroke();
      g.fillStyle = '#3a3f45'; g.beginPath();
      for (let i = 0; i < 5; i++) { const xx = -s * 0.8 + i * s * 0.4; g.moveTo(xx, -s * 0.15); g.lineTo(xx + s * 0.2, s * 0.45); g.lineTo(xx + s * 0.4, -s * 0.15); }
      g.fill();
    } else {                    // a sealed scroll
      g.fillStyle = '#e8d9b0'; g.strokeStyle = '#7b5a2a'; g.fillRect(-s * 0.7, -s * 0.8, s * 1.4, s * 1.6); g.strokeRect(-s * 0.7, -s * 0.8, s * 1.4, s * 1.6);
      g.fillStyle = '#9b1c1c'; g.beginPath(); g.arc(0, s * 0.45, s * 0.32, 0, 7); g.fill();
    }
    g.restore();
  }

  /* ---------- fx layer ---------- */
  function drawFx(now) {
    const g = cx.f;
    g.setTransform(K, 0, 0, K, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i], t = (now - f.t0) / f.dur;
      if (t >= 1) { flashes.splice(i, 1); continue; }
      const [x, y, w, h] = sqRect(f.sq);
      g.globalAlpha = 0.7 * (1 - t); g.fillStyle = f.color; g.fillRect(x, y, w, h);
    }
    g.globalAlpha = 1;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], t = (now - p.t0) / p.life;
      if (t >= 1) { parts.splice(i, 1); continue; }
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += 0.2;
      g.globalAlpha = 1 - t; g.fillStyle = p.color;
      if (p.kind === 'shard') { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8); g.restore(); }
      else { g.beginPath(); g.arc(p.x, p.y, p.r * (1 + t), 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  }

  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function invalidate() { faces.clear(); dirty.t = dirty.m = dirty.u = true; req(); }
  const busy = () => !!(raf || tweens.length || parts.length || flashes.length);

  return { mount, setup, setViewer, resize, sync, setMarks, center, sqAt, unit, sqOfUnit, addUnit, moveUnit, removeUnit, flipUnit, turnUnit,
    jolt, glow, patchUnit, paintSq, flash, burst, shake, finish, invalidate, busy, stats, paintCard, glyph, get size() { return SIZE; }, get cell() { return CELL; }, PAD };
})();
