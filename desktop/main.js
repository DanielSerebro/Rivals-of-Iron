// Rivals of Iron desktop shell (Electron). The game itself is the same HTML/JS as the web version.
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// The demo build ships game/edition.json. Renaming the app gives it its own profile (saves) and
// its own single-instance lock, so it can sit next to the full game.
let edition = { name: 'Rivals of Iron', demo: false };
try { edition = { ...edition, ...JSON.parse(fs.readFileSync(path.join(__dirname, 'game', 'edition.json'), 'utf8')) }; } catch (e) { /* full game */ }
if (edition.demo) {
  app.setName(edition.name);
  app.setPath('userData', path.join(app.getPath('appData'), edition.name));
}

// Dev tools (Ctrl+Shift+I) only when launched with --devtools, for testers' bug reports
// (Steam: Properties → Launch Options). Players never get a console by accident.
const devTools = app.commandLine.hasSwitch('devtools');

// sound may start before the first click (the game still waits for one, this just avoids warnings)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Window preferences belong to this machine, not the save (a Steam Deck and a desktop want
// different ones), so they live in <userData>/window.json, outside the Steam Cloud folder.
// Fullscreen is the default; Settings → Display and F11 / Alt+Enter change it.
const prefsFile = () => path.join(app.getPath('userData'), 'window.json');
let prefs = { fullscreen: true };
function loadPrefs() { try { prefs = { ...prefs, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) }; } catch (e) { /* first launch */ } }
function savePrefs() { try { fs.writeFileSync(prefsFile(), JSON.stringify(prefs)); } catch (e) { /* */ } }

let win;
function createWindow() {
  loadPrefs();
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1024, minHeight: 600,
    fullscreen: !!prefs.fullscreen,
    backgroundColor: '#1a1512',
    title: edition.name,
    icon: path.join(__dirname, 'game', 'icons', 'icon-256.png'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
      devTools,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'game', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // (on Windows isFullScreen() still reports the old state inside these events, so trust the event)
  const fsChanged = on => { if (prefs.fullscreen !== on) { prefs.fullscreen = on; savePrefs(); } win.webContents.send('fullscreen-changed', on); };
  win.on('enter-full-screen', () => fsChanged(true));
  win.on('leave-full-screen', () => fsChanged(false));

  // F11 or Alt+Enter: fullscreen.  Ctrl+Shift+I: dev tools (only with --devtools).
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (devTools && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
  });
  // links open in the real browser, never inside the game window
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
}

// Saves: one file per key in <userData>/saves (%APPDATA%\Rivals of Iron\saves, or Rivals of Iron Demo).
// Point Steam Auto-Cloud at that folder. Writes go to a temp file first and are renamed over the
// old one, so a crash or power cut mid-write never leaves half a save.
const saveDir = () => path.join(app.getPath('userData'), 'saves');
const saveFile = (k) => path.join(saveDir(), String(k).replace(/[^\w.-]/g, '_') + '.json');
function storeWrite(k, v) {
  try {
    fs.mkdirSync(saveDir(), { recursive: true });
    const f = saveFile(k), tmp = f + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, v); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, f);
    return true;
  } catch (e) { console.error('save failed', k, e); return false; }
}
ipcMain.on('store-read', (e, k) => { try { e.returnValue = fs.readFileSync(saveFile(k), 'utf8'); } catch (err) { e.returnValue = null; } });
ipcMain.on('store-write', (e, k, v) => storeWrite(k, v));
ipcMain.on('store-write-sync', (e, k, v) => { e.returnValue = storeWrite(k, v); });
ipcMain.on('store-remove', (e, k) => { try { fs.rmSync(saveFile(k), { force: true }); } catch (err) { /* */ } });

ipcMain.on('quit', () => app.quit());
ipcMain.on('fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));
ipcMain.on('set-fullscreen', (e, on) => win && win.setFullScreen(!!on));
ipcMain.on('is-fullscreen', (e) => { e.returnValue = !!prefs.fullscreen; });

// one copy at a time (two would fight over the same save)
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
