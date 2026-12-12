'use strict';
/* =========================================================
   Boot
   ========================================================= */
(function boot() {
  Save.load();
  UI.applyTheme();
  UI.applyZoom();
  addEventListener('resize', () => UI.applyZoom());
  UI.show('title');
})();
