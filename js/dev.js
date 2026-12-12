'use strict';
/* =========================================================
   Dev tools — a cheat panel on the right edge of the screen.
   Only in the dev build (dist/RivalsOfIron-Dev.html) or with ?dev in development.
   tools/build.mjs strips this file from every build players get, and fails if it leaks.
   Loads before data.js (it sets the DEV flag); the panel itself starts once the page has loaded.
   Toggle: the DEV tab on the right edge, or the ` key.
   ========================================================= */
if (typeof window !== 'undefined' && /[?&]dev\b/.test(window.location.search)) window.RIVALS_DEV = true;

const Dev = {
  open: false,
  opts: {},
  el: null,

  boot() {
    if (!window.RIVALS_DEV) return;
    try { Object.assign(this.opts, JSON.parse(localStorage.getItem('rivals-dev.tools') || '{}')); } catch (e) { /* */ }
    this.open = !!this.opts.open;
    document.title = 'Rivals of Iron (Dev)';
    this.style();
    this.build();
    window.addEventListener('keydown', e => {
      if (e.key === '`' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); this.toggle(); }
    });
  },
  saveOpts() { try { localStorage.setItem('rivals-dev.tools', JSON.stringify(Object.assign({}, this.opts, { open: this.open }))); } catch (e) { /* */ } },
  toggle(on = !this.open) { this.open = on; this.el.classList.toggle('open', on); this.saveOpts(); },
  toast(msg) {
    const t = this.el.querySelector('.dv-toast');
    t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  },

  /* ---------- actions ---------- */
  actions: {
    perf() { Dev.perf(!Dev.perfOn); },
    explain() { Dev.explain(); },
    auto() {
      if (typeof Play === 'undefined' || !Play.truth) return Dev.toast('No match running');
      Play.autoplay = !Play.autoplay;
      Dev.toast(Play.autoplay ? 'The AI plays your side' : 'You play your side');
      if (Play.autoplay && Play.phase === 'idle') Play.next();
    },
    slow() { const st = Save.meta.settings; st.speed = st.speed === 0.25 ? 1 : 0.25; Dev.toast('Animation speed ' + st.speed + '×'); if (typeof HUD !== 'undefined') HUD.setSpeed(st.speed + '×'); },
    replay() {
      if (!Play.truth && !Play.result) return Dev.toast('No match');
      const r = Play.result ? Play.result.replay : { cfg: Play.cfg, seed: Play.seed, actions: Play.history };
      const txt = JSON.stringify(r);
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => Dev.toast(`Replay copied (${r.actions.length} actions)`), () => { console.log(txt); Dev.toast('Replay in the console'); });
    },
    lowfoe() { if (!Play.truth) return; const q = Play.mode === 'ai' ? 1 : 1 - Play.viewer; Play.truth.p[q].resolve = 1; Play.refresh(); Dev.toast('Enemy Resolve set to 1'); },

    wipe() { Save.wipe(); Dev.toast('Dev save wiped'); UI.show('title'); },
    sim() {
      const t0 = performance.now(); let turns = 0;
      for (let g = 0; g < 100; g++) turns += Rules.randomGame(Rules.testConfig(), 1000 + g).turn;
      Dev.toast(`100 random games: ${Math.round(performance.now() - t0)} ms, avg ${Math.round(turns / 100)} turns`);
    },
  },

  /* ---------- AI.explain for the current position: every candidate's score, best first ---------- */
  explain() {
    const box = this.el.querySelector('.dv-explain');
    if (typeof Play === 'undefined' || !Play.truth || Play.truth.over) { box.textContent = 'No match running.'; return; }
    const p = Play.truth.active, v = Rules.view(Play.truth, p), t0 = performance.now();
    const r = AI.explain(v), ms = performance.now() - t0;
    const rows = r.cand.slice(0, 14).map(c => `<tr><td>${c.best.toFixed(1)}</td><td>${c.sc.toFixed(1)}</td><td>${esc(Look.actText(v, c.a))}</td></tr>`).join('');
    box.innerHTML = `<div>Player ${p + 1}, from its view. Now ${r.base.toFixed(1)}; ${r.cand.length} candidates, ${ms.toFixed(0)} ms. best = after it and the best follow-up.</div><table><tr><th>best</th><th>alone</th><th>action</th></tr>${rows}</table>`;
  },
  /* ---------- perf overlay: fps, frame-time graph, longest frame, board redraws ---------- */
  // The overlay runs its own animation loop while it's shown (to measure fps); the board's own counters show
  // whether the board draws at all when nothing moves (it shouldn't: 0 board frames a second when idle).
  perfOn: false,
  perf(on) {
    this.perfOn = on; this.opts.perf = on; this.saveOpts();
    let el = document.getElementById('dv-perf');
    if (!on) { if (el) el.remove(); cancelAnimationFrame(this.perfRaf); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'dv-perf';
      el.innerHTML = '<canvas width="240" height="60"></canvas><pre></pre>';
      document.body.appendChild(el);
    }
    const cv = el.querySelector('canvas'), g = cv.getContext('2d'), pre = el.querySelector('pre');
    const dts = new Float32Array(240); let i = 0, last = performance.now(), lastText = 0, frames = 0, worst = 0;
    let b0 = typeof Board !== 'undefined' ? { ...Board.stats.draws, frames: Board.stats.frames } : null;
    const loop = now => {
      this.perfRaf = requestAnimationFrame(loop);
      const dt = now - last; last = now; frames++;
      dts[i = (i + 1) % dts.length] = dt; if (dt > worst) worst = dt;
      g.clearRect(0, 0, 240, 60);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 60 - 16.7 * 1.8, 240, 1);
      for (let k = 0; k < 240; k++) {
        const v = dts[(i + 1 + k) % 240], h = Math.min(60, v * 1.8);
        g.fillStyle = v > 33 ? '#ff5a4a' : v > 17.5 ? '#ffc84a' : '#6ad06a'; g.fillRect(k, 60 - h, 1, h);
      }
      if (now - lastText > 500 && typeof Board !== 'undefined') {
        const B = Board.stats, secs = (now - lastText) / 1000, d = B.draws;
        const per = k => b0 ? ((d[k] - b0[k]) / secs).toFixed(0) : '-';
        const bf = b0 ? ((B.frames - b0.frames) / secs).toFixed(0) : '-';
        const mem = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(0) + ' MB' : 'n/a';
        pre.textContent = `fps ${(frames / secs).toFixed(0)}  longest ${worst.toFixed(1)} ms\nboard frames/s ${bf}  (terrain ${per('t')} marks ${per('m')} units ${per('u')} fx ${per('f')})\nboard draw: last ${B.last.toFixed(2)} ms, max ${B.max.toFixed(2)} ms\ncard faces drawn ${B.faces}  heap ${mem}`;
        b0 = { ...d, frames: B.frames }; lastText = now; frames = 0; worst = 0;
      }
    };
    lastText = performance.now();
    this.perfRaf = requestAnimationFrame(loop);
  },

  build() {
    const el = this.el = document.createElement('div');
    el.id = 'dev';
    el.className = this.open ? 'open' : '';
    el.innerHTML = `
      <button class="dv-tab">DEV</button>
      <div class="dv-body">
        <h3>Dev tools</h3>
        <div class="dv-row"><button data-dv="perf">Perf overlay</button><button data-dv="slow">Slow motion</button></div>
        <div class="dv-row"><button data-dv="explain">Explain AI here</button><button data-dv="auto">AI plays me</button></div>
        <div class="dv-row"><button data-dv="replay">Copy replay</button><button data-dv="lowfoe">Foe to 1</button></div>
        <div class="dv-explain"></div>
        <div class="dv-row"><button data-dv="sim">Run 100 random games</button></div>
        <div class="dv-row"><button data-dv="wipe">Wipe dev save</button></div>
        <div class="dv-toast"></div>
      </div>`;
    el.querySelector('.dv-tab').onclick = () => this.toggle();
    el.addEventListener('click', e => { const b = e.target.closest('[data-dv]'); if (b) this.actions[b.dataset.dv](); });
    document.body.appendChild(el);
    if (this.opts.perf) this.perf(true);
  },
  style() {
    const s = document.createElement('style');
    s.textContent = `
      #dev { position: fixed; top: 0; right: 0; bottom: 0; width: 260px; transform: translateX(260px); transition: transform .2s; z-index: 9999; font: 13px system-ui, sans-serif; color: #eee; }
      #dev.open { transform: none; }
      #dev .dv-tab { position: absolute; left: -34px; top: 40%; width: 34px; padding: 8px 0; writing-mode: vertical-rl; background: #7a1d1d; color: #fff; border: 0; border-radius: 6px 0 0 6px; cursor: pointer; font: bold 12px system-ui; }
      #dev .dv-body { height: 100%; overflow: auto; background: rgba(20, 16, 14, .96); padding: 10px; border-left: 1px solid #555; }
      #dev h3 { margin: 0 0 8px; font-size: 14px; }
      #dev .dv-row { display: flex; gap: 6px; margin: 6px 0; }
      #dev button[data-dv] { flex: 1; background: #333; color: #eee; border: 1px solid #555; border-radius: 4px; padding: 5px; cursor: pointer; }
      #dev .dv-toast { margin-top: 10px; min-height: 2em; color: #ffd27a; opacity: 0; transition: opacity .3s; }
      #dev .dv-toast.show { opacity: 1; }
      #dev .dv-explain { font-size: 11.5px; color: #ddd; }
      #dev .dv-explain table { border-collapse: collapse; margin-top: 4px; width: 100%; }
      #dev .dv-explain td, #dev .dv-explain th { padding: 1px 3px; border-bottom: 1px solid #333; text-align: left; vertical-align: top; }
      #dev .dv-explain td:first-child, #dev .dv-explain td:nth-child(2) { color: #ffd27a; white-space: nowrap; }
      #dv-perf { position: fixed; left: 6px; bottom: 6px; z-index: 9998; background: rgba(10,10,10,.82); padding: 6px; border-radius: 4px; pointer-events: none; }
      #dv-perf pre { margin: 4px 0 0; font: 11px/1.35 ui-monospace, monospace; color: #cfe; }`;
    document.head.appendChild(s);
  },
};
if (typeof window !== 'undefined') window.addEventListener('load', () => Dev.boot());
