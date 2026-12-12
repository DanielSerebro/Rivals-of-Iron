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

  /* ---------- actions (match tools arrive with the board in WP4) ---------- */
  actions: {
    wipe() { Save.wipe(); Dev.toast('Dev save wiped'); UI.show('title'); },
    sim() {
      const t0 = performance.now(); let turns = 0;
      for (let g = 0; g < 100; g++) turns += Rules.randomGame(Rules.testConfig(), 1000 + g).turn;
      Dev.toast(`100 random games: ${Math.round(performance.now() - t0)} ms, avg ${Math.round(turns / 100)} turns`);
    },
  },

  build() {
    const el = this.el = document.createElement('div');
    el.id = 'dev';
    el.className = this.open ? 'open' : '';
    el.innerHTML = `
      <button class="dv-tab">DEV</button>
      <div class="dv-body">
        <h3>Dev tools</h3>
        <div class="dv-row"><button data-dv="sim">Run 100 random games</button></div>
        <div class="dv-row"><button data-dv="wipe">Wipe dev save</button></div>
        <div class="dv-toast"></div>
      </div>`;
    el.querySelector('.dv-tab').onclick = () => this.toggle();
    el.addEventListener('click', e => { const b = e.target.closest('[data-dv]'); if (b) this.actions[b.dataset.dv](); });
    document.body.appendChild(el);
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
      #dev .dv-toast.show { opacity: 1; }`;
    document.head.appendChild(s);
  },
};
if (typeof window !== 'undefined') window.addEventListener('load', () => Dev.boot());
