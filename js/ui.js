'use strict';
/* =========================================================
   UI — screens. Each screen is a <section id="scr-NAME">, drawn by UI.render_NAME().
   No rules logic here: the UI reads Rules.view() and sends actions to Rules.apply().
   ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
// a fresh match / deck seed (not rules: the engine's own randomness is seeded inside the match)
const newSeed = () => (Math.random() * 0x7fffffff) >>> 0 || 1;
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
          <button class="t-btn primary" id="t-skirmish">Skirmish</button>
          <button class="t-btn" id="t-hotseat">Hotseat</button>
          <button class="t-btn" ${soon}>Online</button>
          <button class="t-btn" ${soon}>Decks</button>
          <button class="t-btn" ${soon}>Codex</button>
          <button class="t-btn" id="t-theme">${Save.meta.settings.dark ? 'Vellum by day' : 'By candlelight'}</button>
          <button class="t-btn" ${soon}>Settings</button>
          ${quit}
        </div>
        <div class="t-note">${CARDS.length} test cards · ${Object.keys(MAPS).length} maps · random test decks for now</div>
      </div>`;
    $('#t-theme', el).onclick = () => { Save.meta.settings.dark = !Save.meta.settings.dark; Save.saveMeta(); this.applyTheme(); this.show('title'); };
    const q = $('#t-quit', el); if (q) q.onclick = () => window.rivalsDesktop.quit();
    $('#t-skirmish', el).onclick = () => this.openSetup('ai');
    $('#t-hotseat', el).onclick = () => this.openSetup('hot');
    $('#t-skirmish', el).focus();
  },

  /* ---------- match setup (simple until the deck builder, WP8) ---------- */
  setup: null,
  openSetup(mode) {
    const prev = this.setup || {};
    this.setup = { mode, map: prev.map || 'banners', deckSeed: prev.deckSeed || newSeed(), ai: prev.ai || 'knight' };
    this.show('setup');
  },
  render_setup(el) {
    const S = this.setup, cfg = Rules.testConfig(S.deckSeed, { map: S.map === 'random' ? 'banners' : S.map });
    const mini = id => { const rows = MAPS[id].rows; return `<div class="su-mini">${rows.join('').split('').map(ch => `<i class="tc-${TERRAIN[TERRAIN_BY_CH[ch]].id}"></i>`).join('')}</div>`; };
    const deck = (d, i) => {
      const L = Look.cardInfo(Rules.cardIndex(d.leader)), dc = Rules.deckDC(d.cards);
      const who = S.mode === 'ai' ? (i ? 'The AI' : 'You') : `Player ${i + 1}`;
      return `<div class="su-deck"><b>${who}</b><span class="su-leader">${esc(L.name)}</span><span>${esc(L.domName)} ${esc(L.clsName)} · Leader Cost ${L.lc}</span><span>${esc(L.oaths.join('; ') || 'no Oath')}</span><span>Deck: ${d.cards.length} cards, DC ${dc}</span></div>`;
    };
    el.innerHTML = `
      <div class="t-page su-page">
        <h2 class="su-title">${S.mode === 'ai' ? 'Skirmish' : 'Hotseat'}</h2>
        <div class="su-sec"><h3>Map</h3><div class="su-maps">
          ${Object.keys(MAPS).map(id => `<button class="su-map${S.map === id ? ' on' : ''}" data-map="${id}">${mini(id)}<span>${esc(MAPS[id].name)}</span></button>`).join('')}
          <button class="su-map${S.map === 'random' ? ' on' : ''}" data-map="random"><div class="su-mini su-q">?</div><span>Random</span></button>
        </div></div>
        <div class="su-sec"><h3>Decks <button class="t-btn su-small" id="su-reroll">New decks</button></h3><div class="su-decks">${cfg.decks.map(deck).join('')}</div>
          <p class="t-note">Random legal decks from the ${CARDS.length}-card test set (Leaders with their Oaths). Deck building comes later.</p></div>
        ${S.mode === 'ai' ? `<div class="su-sec"><h3>Opponent</h3><div class="su-lv">
          <button class="t-btn${S.ai === 'squire' ? ' on' : ''}" data-ai="squire">Squire <small>quick</small></button>
          <button class="t-btn${S.ai === 'knight' ? ' on' : ''}" data-ai="knight">Knight <small>thinks longer</small></button></div></div>` : ''}
        <div class="su-btns"><button class="t-btn" id="su-back">Back <kbd>Esc</kbd></button><button class="t-btn primary" id="su-go">Begin the duel <kbd>Enter</kbd></button></div>
      </div>`;
    el.querySelectorAll('[data-map]').forEach(b => b.onclick = () => { S.map = b.dataset.map; this.show('setup'); });
    el.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => { S.ai = b.dataset.ai; this.show('setup'); });
    $('#su-reroll', el).onclick = () => { S.deckSeed = newSeed(); this.show('setup'); };
    $('#su-back', el).onclick = () => this.show('title');
    $('#su-go', el).onclick = () => this.begin();
    $('#su-go', el).focus();
  },
  begin() {
    const S = this.setup, maps = Object.keys(MAPS);
    const map = S.map === 'random' ? maps[newSeed() % maps.length] : S.map;
    Play.start({ mode: S.mode, map, deckSeed: S.deckSeed, seed: newSeed(), ai: S.ai });
  },
  render_match() {},

  /* ---------- the result page ---------- */
  render_result(el) {
    const R = Play.result;
    if (!R) return this.show('title');
    const title = R.winner === 2 ? 'A Draw' : R.mode === 'ai' ? (R.winner === 0 ? 'Victory' : 'Defeat') : `${R.names[R.winner]} Wins`;
    const st = R.stats, row = (k, a, b) => `<tr><th>${k}</th><td>${a}</td><td>${b}</td></tr>`;
    el.innerHTML = `
      <div class="t-page rs-page ${R.mode === 'ai' && R.winner === 1 ? 'defeat' : ''}">
        <h1 class="rs-title">${esc(title)}</h1>
        <p class="t-sub">${esc(Look.REASONS[R.reason] || R.reason)} · turn ${R.turns} · ${esc(R.map)}</p>
        <table class="rs-stats">
          <tr><th></th><td>${esc(R.names[0])}</td><td>${esc(R.names[1])}</td></tr>
          ${row('Leader', esc(R.leaders[0]), esc(R.leaders[1]))}
          ${row('Resolve left', `${Math.max(0, R.resolve[0])} / ${R.rmax[0]}`, `${Math.max(0, R.resolve[1])} / ${R.rmax[1]}`)}
          ${row('Damage dealt', st.dealt[0], st.dealt[1])}
          ${row('Cards played', st.played[0], st.played[1])}
          ${row('Cards lost', st.fell[0], st.fell[1])}
        </table>
        <p class="t-note">${st.clashes} clashes · ${st.hits} direct hits · ${st.counters} Counter kills · ${st.snares} Snares sprung · ${Math.floor(st.secs / 60)} min ${st.secs % 60} s</p>
        <div class="su-btns"><button class="t-btn" id="rs-title">Title</button><button class="t-btn" id="rs-new">New duel</button><button class="t-btn primary" id="rs-again">Rematch <kbd>Enter</kbd></button></div>
      </div>`;
    $('#rs-title', el).onclick = () => this.show('title');
    $('#rs-new', el).onclick = () => this.openSetup(R.mode);
    $('#rs-again', el).onclick = () => Play.rematch();
    $('#rs-again', el).focus();
  },
};
