'use strict';
/* =========================================================
   Boot
   ========================================================= */
(function boot() {
  Save.load();
  UI.applyTheme();
  UI.applyZoom();
  addEventListener('resize', () => { UI.applyZoom(); Play.onResize(); });
  Pad.init();
  // Esc / Enter on the menu pages (the match has its own keys)
  addEventListener('keydown', e => {
    if (UI.current === 'setup') { if (e.key === 'Escape') UI.show('title'); else if (e.key === 'Enter' && document.activeElement === document.body) UI.begin(); }
    else if (UI.current === 'result' && e.key === 'Escape') UI.show('title');
  });
  UI.show('title');
})();
