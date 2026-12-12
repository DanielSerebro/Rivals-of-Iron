'use strict';
/* =========================================================
   Save system — meta (settings, decks later) through Store.
   ========================================================= */
const SAVE_PREFIX = DEMO ? 'rivals-demo' : DEV ? 'rivals-dev' : 'rivals';

/* Where saves live. The desktop app keeps one JSON file per key in its own save folder
   (desktop/main.js; Steam Cloud syncs that folder), everything else uses localStorage.
   Each write keeps the last good copy as `<key>.bak`, read only if the save itself won't parse. */
const Store = {
  disk: (typeof window !== 'undefined' && window.rivalsDesktop && window.rivalsDesktop.store) || null,
  get(k) {
    try {
      if (!this.disk) return localStorage.getItem(k);
      let v = this.disk.read(k);
      if (v == null) {
        // first launch with file saves: move any old localStorage copy into the file
        const old = localStorage.getItem(k);
        if (old != null && this.disk.writeSync(k, old)) { localStorage.removeItem(k); v = old; }
      }
      return v;
    } catch (e) { return null; }
  },
  set(k, v) {
    try { if (this.disk) this.disk.write(k, v); else localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ }
  },
  remove(k) {
    try { if (this.disk) this.disk.remove(k); localStorage.removeItem(k); } catch (e) { /* */ }
  },
  // A save that won't parse is kept as `<key>.broken` and the backup is used instead.
  readJSON(k) {
    const raw = this.get(k);
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch (e) { /* damaged */ }
    this.set(k + '.broken', raw);
    const bak = this.get(k + '.bak');
    try { const v = JSON.parse(bak || 'null'); if (v) { this.set(k, bak); return v; } } catch (e) { /* backup damaged too */ }
    return null;
  },
  writeJSON(k, obj) {
    const v = JSON.stringify(obj);
    const cur = this.last[k] !== undefined ? this.last[k] : this.get(k);
    if (cur === v) return;
    this.last[k] = v;
    this.set(k, v);
    if (cur != null) { try { JSON.parse(cur); this.set(k + '.bak', cur); } catch (e) { /* don't back up a damaged save */ } }
  },
  drop(k) { this.last[k] = null; this.remove(k); this.remove(k + '.bak'); },
  last: {},
};

const Save = {
  META_KEY: SAVE_PREFIX + '.meta.v1',
  meta: null,
  defaults() {
    return {
      settings: { sound: true, master: 0.8, music: 0.6, sfx: 0.8, dark: true, speed: 1, shake: true, closeups: true, confirmEnd: true, reduced: false },
      stats: { matches: 0, wins: 0, losses: 0 },
      decks: [],
    };
  },
  load() {
    const d = this.defaults(), m = Store.readJSON(this.META_KEY) || {};
    this.meta = Object.assign(d, m, { settings: Object.assign(d.settings, m.settings || {}), stats: Object.assign(d.stats, m.stats || {}) });
    return this.meta;
  },
  saveMeta() { Store.writeJSON(this.META_KEY, this.meta); },
  wipe() { Store.drop(this.META_KEY); this.load(); },
};
