const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('haulmateDesktop', {
  getInitialFolder: () => ipcRenderer.invoke('folder:get-initial'),
  pickFolder: () => ipcRenderer.invoke('folder:pick'),
  follow: (folder) => ipcRenderer.invoke('log:follow', folder),
  stop: () => ipcRenderer.invoke('log:stop'),
  onChunk: (listener) => {
    const handler = (_event, chunk) => listener(chunk);
    ipcRenderer.on('log:chunk', handler);
    return () => ipcRenderer.removeListener('log:chunk', handler);
  },
  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  getHotkeys: () => ipcRenderer.invoke('overlay:hotkeys'),
  onConfirmNextStop: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('hotkey:confirm-loaded', handler);
    return () => ipcRenderer.removeListener('hotkey:confirm-loaded', handler);
  },
  onMarkJumpStart: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('hotkey:mark-jump-start', handler);
    return () => ipcRenderer.removeListener('hotkey:mark-jump-start', handler);
  },
  onError: (listener) => {
    const handler = (_event, message) => listener(message);
    ipcRenderer.on('log:error', handler);
    return () => ipcRenderer.removeListener('log:error', handler);
  },
});
