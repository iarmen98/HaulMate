const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  net,
  protocol,
  screen: electronScreen,
  shell,
} = require('electron');
const { pathToFileURL } = require('node:url');
const { GAME_LOG_FILE_NAME, findGameFolders, hasGameLog } = require('./game-folder.cjs');
const { createLogTail } = require('./log-tail.cjs');

const APP_SCHEME = 'app';
const APP_HOST = 'haulmate';
const DIST_FOLDER = path.join(__dirname, '..', 'dist');
const CONFIG_FILE_NAME = 'desktop-config.json';
const HOTKEYS = {
  confirmLoaded: 'F8',
  toggleOverlay: 'Shift+F8',
  toggleOverlaySize: 'Ctrl+F8',
  markJumpStart: 'F9',
};
const COMPACT_WIDTH_PX = 400;
const COMPACT_HEIGHT_PX = 540;
const EXPANDED_MAX_WIDTH_PX = 1480;
const EXPANDED_MAX_HEIGHT_PX = 960;
const OVERLAY_MARGIN_PX = 24;
const MIN_VISIBLE_PX = 80;
const EXPANDED_MIN_WIDTH_PX = 520;
const EXPANDED_MIN_HEIGHT_PX = 420;

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let overlayWindow = null;
let overlaySize = 'compact';
const tailsBySender = new Map();

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), CONFIG_FILE_NAME), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), CONFIG_FILE_NAME), JSON.stringify(config, null, 2));
}

function resolveDistFile(requestUrl) {
  const { pathname } = new URL(requestUrl);
  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const filePath = path.normalize(path.join(DIST_FOLDER, relative));
  return filePath.startsWith(DIST_FOLDER) ? filePath : null;
}

function stopFollowing(sender) {
  tailsBySender.get(sender.id)?.stop();
  tailsBySender.delete(sender.id);
}

function startFollowing(sender, folder) {
  stopFollowing(sender);
  const logPath = path.join(folder, GAME_LOG_FILE_NAME);
  const send = (channel, payload) => {
    if (!sender.isDestroyed()) {
      sender.send(channel, payload);
    }
  };
  tailsBySender.set(
    sender.id,
    createLogTail(
      logPath,
      (chunk) => send('log:chunk', chunk),
      (message) => send('log:error', message),
    ),
  );
  sender.once('destroyed', () => stopFollowing(sender));
  return { folder, logPath };
}

function isPositionVisible(bounds) {
  return electronScreen.getAllDisplays().some(({ workArea }) => {
    const overlapX =
      Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x);
    const overlapY =
      Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y);
    return overlapX >= MIN_VISIBLE_PX && overlapY >= MIN_VISIBLE_PX;
  });
}

function measureOverlayBounds(size) {
  const defaults = measureDefaultOverlayBounds(size);
  const saved = readConfig().overlayPositions?.[size];
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const hasSize = size === 'expanded' && Number.isFinite(saved.width) && Number.isFinite(saved.height);
    const bounds = {
      ...defaults,
      x: Math.round(saved.x),
      y: Math.round(saved.y),
      ...(hasSize
        ? {
            width: Math.max(EXPANDED_MIN_WIDTH_PX, Math.round(saved.width)),
            height: Math.max(EXPANDED_MIN_HEIGHT_PX, Math.round(saved.height)),
          }
        : {}),
    };
    if (isPositionVisible(bounds)) {
      return bounds;
    }
  }
  return defaults;
}

function saveOverlayPosition() {
  if (overlayWindow === null) {
    return;
  }
  const { x, y, width, height } = overlayWindow.getBounds();
  const config = readConfig();
  const position = overlaySize === 'expanded' ? { x, y, width, height } : { x, y };
  writeConfig({ ...config, overlayPositions: { ...config.overlayPositions, [overlaySize]: position } });
}

function measureDefaultOverlayBounds(size) {
  const { workArea } = electronScreen.getPrimaryDisplay();
  if (size === 'compact') {
    return {
      width: COMPACT_WIDTH_PX,
      height: COMPACT_HEIGHT_PX,
      x: workArea.x + OVERLAY_MARGIN_PX,
      y: workArea.y + workArea.height - COMPACT_HEIGHT_PX - OVERLAY_MARGIN_PX,
    };
  }
  const width = Math.min(EXPANDED_MAX_WIDTH_PX, workArea.width - 2 * OVERLAY_MARGIN_PX);
  const height = Math.min(EXPANDED_MAX_HEIGHT_PX, workArea.height - 2 * OVERLAY_MARGIN_PX);
  return {
    width,
    height,
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
  };
}

function applyOverlaySize(size) {
  if (overlayWindow === null) {
    return;
  }
  overlaySize = size;
  const isExpanded = size === 'expanded';
  overlayWindow.setResizable(isExpanded);
  overlayWindow.setMinimumSize(
    isExpanded ? EXPANDED_MIN_WIDTH_PX : COMPACT_WIDTH_PX,
    isExpanded ? EXPANDED_MIN_HEIGHT_PX : COMPACT_HEIGHT_PX,
  );
  overlayWindow.setBounds(measureOverlayBounds(size));
  overlayWindow.setFocusable(isExpanded);
  overlayWindow.setIgnoreMouseEvents(!isExpanded, { forward: true });
  overlayWindow.webContents.send('overlay:size', size);
  if (!overlayWindow.isVisible()) {
    return;
  }
  if (isExpanded) {
    overlayWindow.focus();
  } else {
    overlayWindow.blur();
  }
}

function showOverlay() {
  if (overlayWindow === null) {
    return;
  }
  if (overlaySize === 'expanded') {
    overlayWindow.show();
    overlayWindow.focus();
  } else {
    overlayWindow.showInactive();
  }
}

function toggleOverlay() {
  if (overlayWindow?.isVisible()) {
    overlayWindow.hide();
  } else {
    showOverlay();
  }
}

function toggleOverlaySize() {
  applyOverlaySize(overlaySize === 'compact' ? 'expanded' : 'compact');
  showOverlay();
}

function createOverlayWindow(size) {
  overlaySize = size;
  overlayWindow = new BrowserWindow({
    ...measureOverlayBounds(size),
    icon: path.join(__dirname, 'icon.png'),
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: size === 'expanded',
    minWidth: size === 'expanded' ? EXPANDED_MIN_WIDTH_PX : COMPACT_WIDTH_PX,
    minHeight: size === 'expanded' ? EXPANDED_MIN_HEIGHT_PX : COMPACT_HEIGHT_PX,
    movable: true,
    focusable: size === 'expanded',
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: 'Haulmate',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setIgnoreMouseEvents(size === 'compact', { forward: true });
  overlayWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  overlayWindow.once('ready-to-show', () => showOverlay());
  overlayWindow.on('moved', () => saveOverlayPosition());
  overlayWindow.on('resized', () => saveOverlayPosition());
  overlayWindow.on('closed', () => {
    overlayWindow = null;
    app.quit();
  });
  void overlayWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/?view=overlay`);
}

function registerHotkeys() {
  globalShortcut.register(HOTKEYS.confirmLoaded, () =>
    overlayWindow?.webContents.send('hotkey:confirm-loaded'),
  );
  globalShortcut.register(HOTKEYS.toggleOverlay, () => toggleOverlay());
  globalShortcut.register(HOTKEYS.toggleOverlaySize, () => toggleOverlaySize());
  globalShortcut.register(HOTKEYS.markJumpStart, () =>
    overlayWindow?.webContents.send('hotkey:mark-jump-start'),
  );
}

function findStartFolder() {
  const saved = readConfig().gameFolder;
  if (typeof saved === 'string' && hasGameLog(saved)) {
    return saved;
  }
  return findGameFolders()[0] ?? null;
}

function registerIpcHandlers() {
  ipcMain.handle('folder:get-initial', () => findStartFolder());

  ipcMain.handle('folder:pick', async () => {
    const result = await dialog.showOpenDialog(overlayWindow, {
      title: 'StarCitizen\\LIVE',
      properties: ['openDirectory'],
    });
    const folder = result.canceled ? null : (result.filePaths[0] ?? null);
    if (folder === null) {
      return { status: 'cancelled' };
    }
    if (!hasGameLog(folder)) {
      return { status: 'noGameLog', folder };
    }
    writeConfig({ ...readConfig(), gameFolder: folder });
    return { status: 'ok', folder };
  });

  ipcMain.handle('log:follow', (event, folder) => {
    if (typeof folder !== 'string' || !hasGameLog(folder)) {
      return { status: 'noGameLog' };
    }
    writeConfig({ ...readConfig(), gameFolder: folder });
    return { status: 'ok', ...startFollowing(event.sender, folder) };
  });

  ipcMain.handle('log:stop', (event) => {
    stopFollowing(event.sender);
    writeConfig({ ...readConfig(), gameFolder: null });
  });

  ipcMain.handle('overlay:hide', () => overlayWindow?.hide());
  ipcMain.handle('overlay:get-size', () => overlaySize);
  ipcMain.handle('overlay:toggle-size', () => toggleOverlaySize());
  ipcMain.handle('overlay:set-interactive', (_event, isInteractive) => {
    if (overlaySize === 'compact') {
      overlayWindow?.setIgnoreMouseEvents(isInteractive !== true, { forward: true });
    }
  });
  ipcMain.handle('overlay:hotkeys', () => HOTKEYS);
  ipcMain.handle('app:quit', () => app.quit());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.on('second-instance', () => {
  applyOverlaySize('expanded');
  showOverlay();
});

app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  protocol.handle(APP_SCHEME, (request) => {
    const filePath = resolveDistFile(request.url);
    if (filePath === null || !fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
  registerIpcHandlers();
  registerHotkeys();
  createOverlayWindow(findStartFolder() === null ? 'expanded' : 'compact');
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
