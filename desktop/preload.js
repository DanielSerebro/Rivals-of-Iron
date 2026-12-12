// Exposes the few desktop-only actions the game uses (Quit button, fullscreen, save files).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rivalsDesktop', {
  quit: () => ipcRenderer.send('quit'),
  toggleFullscreen: () => ipcRenderer.send('fullscreen'),
  setFullscreen: (on) => ipcRenderer.send('set-fullscreen', !!on),
  isFullscreen: () => ipcRenderer.sendSync('is-fullscreen'),
  onFullscreen: (cb) => ipcRenderer.on('fullscreen-changed', (e, on) => cb(on)),
  // Saves as files in the app's save folder (see main.js). Reads are synchronous (once, at load);
  // writes are queued to the main process in order, so play never waits on the disk.
  store: {
    read: (k) => ipcRenderer.sendSync('store-read', String(k)),
    write: (k, v) => ipcRenderer.send('store-write', String(k), String(v)),
    writeSync: (k, v) => ipcRenderer.sendSync('store-write-sync', String(k), String(v)),
    remove: (k) => ipcRenderer.send('store-remove', String(k)),
  },
});
