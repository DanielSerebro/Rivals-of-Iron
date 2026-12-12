'use strict';
/* =========================================================
   UI — screens. Each screen is a <section id="scr-NAME">, drawn by UI.render_NAME().
   No rules logic here: the UI reads Rules.view() and sends actions to Rules.apply().
   ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const UI = {
  current: null,
  show(name) {
    for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === 'scr-' + name);
    this.current = name;
    const r = this['render_' + name];
    if (r) r.call(this, $('#scr-' + name));
  },
  // Big windows: --uz scales menus and books from the 1280×720 design size (1 to 1.8).
  applyZoom() {
    const z = Math.max(1, Math.min(1.8, Math.min(innerWidth / 1280, innerHeight / 720)));
    document.documentElement.style.setProperty('--uz', z.toFixed(3));
  },
  applyTheme() {
    const dark = Save.meta.settings.dark;
    document.documentElement.classList.toggle('menu-dark', dark);
    try { localStorage.setItem('rivals.menuDark', dark ? '1' : '0'); } catch (e) { /* */ }
  },

  render_title(el) {
    const soon = 'disabled data-tip="Coming soon"';
    const quit = window.rivalsDesktop ? '<button class="t-btn quit" id="t-quit">Quit to desktop</button>' : '';
    el.innerHTML = `
      <div class="t-version">v${esc(VERSION)}${DEMO ? ' · Demo' : ''}</div>
      <div class="t-page">
        <h1 class="t-logo"><span class="big">Rivals</span><span class="of">of</span><span class="big">Iron</span></h1>
        <p class="t-sub">A tactics card duel</p>
        <div class="t-menu">
          <button class="t-btn primary" ${soon}>Skirmish</button>
          <button class="t-btn" ${soon}>Hotseat</button>
          <button class="t-btn" ${soon}>Online</button>
          <button class="t-btn" ${soon}>Decks</button>
          <button class="t-btn" ${soon}>Codex</button>
          <button class="t-btn" id="t-theme">${Save.meta.settings.dark ? 'Vellum by day' : 'By candlelight'}</button>
          <button class="t-btn" ${soon}>Settings</button>
          ${quit}
        </div>
        <div class="t-note">${CARDS.length} test cards · ${Object.keys(MAPS).length} maps · rules engine only for now</div>
      </div>`;
    $('#t-theme', el).onclick = () => { Save.meta.settings.dark = !Save.meta.settings.dark; Save.saveMeta(); this.applyTheme(); this.show('title'); };
    const q = $('#t-quit', el); if (q) q.onclick = () => window.rivalsDesktop.quit();
  },
};
