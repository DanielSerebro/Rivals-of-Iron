'use strict';
/* =========================================================
   Pad — the gamepad (XInput "standard" mapping) as keys: everything goes through the same handlers as the
   keyboard (Play.onKey), so the pad can do whatever the keys can. Menus: the D-pad moves focus between buttons.
   Polls only while a pad is connected (the connect event starts it), so idle with no pad costs nothing.
     D-pad / left stick  arrows (repeat)      A  Enter       B  Escape      X  ?  (keys)
     Y  end turn (E)      LB / RB  Shift+Tab / Tab (cycle cards)      LT / RT  [ / ] (hand)      Start  Escape (menu)
   Rumble: Pad.rumble(weak, strong, ms) (Input.feedback in Spillover).
   ========================================================= */
const Pad = (() => {
  const MAP = { 0: 'Enter', 1: 'Escape', 2: '?', 3: 'e', 4: 'Tab+', 5: 'Tab', 6: '[', 7: ']', 9: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  let idx = null, raf = 0, prev = [], rep = { key: null, next: 0 };
  function key(k) {
    const shift = k === 'Tab+';
    const name = shift ? 'Tab' : k;
    // menus and dialogs: arrows move focus between buttons, Enter presses
    if (UI.current !== 'match' || (typeof HUD !== 'undefined' && (HUD.dlgOpen() || HUD.curtainOpen()))) {
      if (name.startsWith('Arrow')) return focusMove(name);
      if (name === 'Enter' && document.activeElement && document.activeElement.tagName === 'BUTTON' && UI.current !== 'match') { document.activeElement.click(); return; }
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey: shift, bubbles: true }));
  }
  function focusMove(dir) {
    const btns = [...document.querySelectorAll('.screen.on button:not(:disabled), .m-dlg.on button')].filter(b => b.offsetParent);
    if (!btns.length) return;
    let i = btns.indexOf(document.activeElement);
    i = i < 0 ? 0 : (i + (dir === 'ArrowDown' || dir === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length;
    btns[i].focus();
  }
  function poll(t) {
    raf = 0;
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = idx != null ? list[idx] : null;
    if (!gp) return;
    const b = gp.buttons.map(x => x.pressed);
    // the left stick as a D-pad
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (ay < -0.6) b[12] = true; if (ay > 0.6) b[13] = true; if (ax < -0.6) b[14] = true; if (ax > 0.6) b[15] = true;
    for (const i in MAP) {
      if (b[i] && !prev[i]) { key(MAP[i]); if (i >= 12) rep = { key: MAP[i], i: +i, next: t + 380 }; }
    }
    if (rep.key && b[rep.i] && t > rep.next) { key(rep.key); rep.next = t + 110; }
    if (rep.key && !b[rep.i]) rep.key = null;
    prev = b;
    raf = requestAnimationFrame(poll);
  }
  function init() {
    addEventListener('gamepadconnected', e => { idx = e.gamepad.index; document.body.classList.add('pad-mode'); if (!raf) raf = requestAnimationFrame(poll); });
    addEventListener('gamepaddisconnected', e => { if (idx === e.gamepad.index) { idx = null; document.body.classList.remove('pad-mode'); } });
  }
  function rumble(weak, strong, ms) {
    const gp = idx != null && navigator.getGamepads ? navigator.getGamepads()[idx] : null, a = gp && gp.vibrationActuator;
    if (a && a.playEffect) try { a.playEffect('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong }); } catch (e) { /* */ }
  }
  return { init, rumble, get connected() { return idx != null; } };
})();
