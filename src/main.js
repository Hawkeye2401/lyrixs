const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  nativeImage,
  powerSaveBlocker,
  globalShortcut,
  shell,
  desktopCapturer,
  dialog,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { SpotifyWatcher } = require('./spotify-watcher');
const { LyricsService, DEMO_TRACK } = require('./lyrics-service');
const { ArtworkService } = require('./artwork-service');
const { TranslateService } = require('./translate-service');
const { JournalService } = require('./journal-service');
const { CoListenServer } = require('./colisten-server');
const { SettingsStore, DEFAULT_SETTINGS } = require('./settings-store');
const { createLogoPngBuffer } = require('./tray-icon');

// Keep single instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let controlWindow = null;
let overlayWindows = new Map(); // displayId -> BrowserWindow
let tray = null;
let settingsStore = null;
let spotifyWatcher = null;
let lyricsService = null;
let artworkService = null;
let translateService = null;
let journalService = null;
let colistenServer = null;
let powerSaveId = null;
let isQuitting = false;
let cursorTimer = null;

let currentTrackKey = '';
let currentLyrics = null;
let currentArtworkUrl = '';
let lyricsStatus = 'idle'; // 'idle' | 'loading' | 'found' | 'not-found'
let lyricsRequestId = 0;

function getIconImage(size = 32) {
  return nativeImage.createFromBuffer(createLogoPngBuffer(size));
}

function getTargetDisplays() {
  const settings = settingsStore.get();
  const all = screen.getAllDisplays();
  if (settings.displayId === 'all') return all;
  if (settings.displayId === 'primary') return [screen.getPrimaryDisplay()];
  const match = all.find((d) => String(d.id) === String(settings.displayId));
  return match ? [match] : [screen.getPrimaryDisplay()];
}

function serializeDisplays() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => ({
    id: String(d.id),
    label: d.label || `Display ${idx + 1}`,
    primary: d.id === primaryId,
    bounds: d.bounds,
    workArea: d.workArea,
  }));
}

function getOverlayBounds(display, layout, sp) {
  if (layout === 'spotify-window' && sp && sp.windowRect && !sp.isMinimized) {
    try {
      const dip = screen.screenToDipRect(null, {
        x: Math.round(sp.windowRect.x),
        y: Math.round(sp.windowRect.y),
        width: Math.round(sp.windowRect.width),
        height: Math.round(sp.windowRect.height),
      });
      if (dip.width > 120 && dip.height > 120) return dip;
    } catch {
      return {
        x: Math.round(sp.windowRect.x),
        y: Math.round(sp.windowRect.y),
        width: Math.round(sp.windowRect.width),
        height: Math.round(sp.windowRect.height),
      };
    }
  }
  const b = display.workArea;
  if (layout === 'subtitle-bar') {
    const width = Math.min(b.width - 80, Math.max(520, Math.round(b.width * 0.62)));
    const height = 106;
    return {
      x: b.x + Math.round((b.width - width) / 2),
      y: b.y + b.height - height - 12,
      width,
      height,
    };
  }
  if (layout === 'floating-band') {
    const width = Math.min(b.width - 64, Math.max(760, Math.round(b.width * 0.78)));
    const height = Math.min(460, Math.max(280, Math.round(b.height * 0.44)));
    return {
      x: b.x + Math.round((b.width - width) / 2),
      y: b.y + Math.round(b.height - height - 38),
      width,
      height,
    };
  }
  return { x: b.x, y: b.y, width: b.width, height: b.height };
}

let currentAnnotations = null;

function buildStatePayload() {
  const spotify = spotifyWatcher ? spotifyWatcher.getState() : null;
  const settings = settingsStore.get();
  const usingDemo = Boolean(settings.previewDemo);

  return {
    spotify: spotify || {
      isRunning: false,
      hasSession: false,
      status: 'Stopped',
      title: '',
      artist: '',
      album: '',
      positionMs: 0,
      durationMs: 0,
      lastUpdatedMs: Date.now(),
      sampledAtMs: Date.now(),
      thumbnail: '',
    },
    lyrics: usingDemo ? DEMO_TRACK : currentLyrics,
    annotations: usingDemo ? null : currentAnnotations,
    artworkUrl: usingDemo ? '' : (currentArtworkUrl || (spotify && spotify.thumbnail) || ''),
    lyricsStatus: usingDemo ? 'found' : lyricsStatus,
    usingDemo,
    serverNowMs: Date.now(),
  };
}

function broadcast(channel, payload) {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send(channel, payload);
  }
  for (const win of overlayWindows.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function broadcastState() {
  broadcast('state:update', buildStatePayload());
}

function updateWakeLock() {
  const settings = settingsStore.get();
  const sp = spotifyWatcher ? spotifyWatcher.getState() : null;
  const isPlaying = (sp && sp.status === 'Playing') || settings.previewDemo;
  const shouldKeep = settings.keepAwake && isPlaying;

  if (shouldKeep && powerSaveId === null) {
    powerSaveId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (!shouldKeep && powerSaveId !== null) {
    try {
      powerSaveBlocker.stop(powerSaveId);
    } catch {
      // ignore
    }
    powerSaveId = null;
  }
}

function createControlWindow() {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.show();
    controlWindow.focus();
    return;
  }

  const wa = screen.getPrimaryDisplay().workArea;
  controlWindow = new BrowserWindow({
    width: Math.min(1380, wa.width - 40),
    height: Math.min(800, wa.height - 40),
    minWidth: 740,
    minHeight: 520,
    backgroundColor: '#050507',
    title: 'Lyrixs',
    icon: getIconImage(64),
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  controlWindow.loadFile(path.join(__dirname, 'renderer', 'control.html'));

  controlWindow.once('ready-to-show', () => {
    controlWindow.show();
  });

  controlWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      controlWindow.hide();
    }
  });

  controlWindow.on('closed', () => {
    controlWindow = null;
  });
}

function createOverlayForDisplay(display) {
  const settings = settingsStore.get();
  const sp = spotifyWatcher ? spotifyWatcher.getState() : null;
  const bounds = getOverlayBounds(display, settings.overlayLayout, sp);

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: !settings.clickThrough,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(Boolean(settings.clickThrough), { forward: true });

  win.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));

  win.once('ready-to-show', () => {
    if (settingsStore.get().showLyrics) {
      win.showInactive();
    }
    win.webContents.send('settings:update', settingsStore.get());
    win.webContents.send('state:update', buildStatePayload());
  });

  win.on('closed', () => {
    overlayWindows.delete(String(display.id));
  });

  overlayWindows.set(String(display.id), win);
  return win;
}

function syncOverlayWindows() {
  const settings = settingsStore.get();
  const sp = spotifyWatcher ? spotifyWatcher.getState() : null;

  if (!settings.showLyrics) {
    for (const win of overlayWindows.values()) {
      if (!win.isDestroyed()) win.hide();
    }
    return;
  }

  // Spotify Window Frame mode hugs the live Spotify desktop window directly
  if (settings.overlayLayout === 'spotify-window' && !settings.cinemaMode) {
    const hasWindow = sp && sp.isRunning && sp.windowRect && !sp.isMinimized;
    if (!hasWindow) {
      for (const win of overlayWindows.values()) {
        if (!win.isDestroyed()) win.hide();
      }
      return;
    }
    const primary = screen.getPrimaryDisplay();
    const pid = String(primary.id);
    // Keep only one frame overlay for Spotify window
    for (const [id, win] of overlayWindows.entries()) {
      if (id !== pid && !win.isDestroyed()) {
        win.destroy();
        overlayWindows.delete(id);
      }
    }
    let win = overlayWindows.get(pid);
    const bounds = getOverlayBounds(primary, 'spotify-window', sp);
    if (!win || win.isDestroyed()) {
      win = createOverlayForDisplay(primary);
    } else {
      const cur = win.getBounds();
      if (cur.x !== bounds.x || cur.y !== bounds.y || cur.width !== bounds.width || cur.height !== bounds.height) {
        win.setBounds(bounds);
      }
      win.setIgnoreMouseEvents(Boolean(settings.clickThrough), { forward: true });
      win.setFocusable(!settings.clickThrough);
      if (!win.isVisible()) win.showInactive();
      win.setAlwaysOnTop(true, 'floating');
    }
    return;
  }

  const targets = getTargetDisplays();
  const targetIds = new Set(targets.map((d) => String(d.id)));

  // Remove unused displays
  for (const [id, win] of overlayWindows.entries()) {
    if (!targetIds.has(id)) {
      if (!win.isDestroyed()) win.destroy();
      overlayWindows.delete(id);
    }
  }

  // Create or update target displays
  for (const display of targets) {
    const id = String(display.id);
    let win = overlayWindows.get(id);
    if (!win || win.isDestroyed()) {
      createOverlayForDisplay(display);
    } else {
      const bounds = getOverlayBounds(display, settings.cinemaMode ? 'fullscreen' : settings.overlayLayout, sp);
      win.setBounds(bounds);
      win.setIgnoreMouseEvents(Boolean(settings.clickThrough), { forward: true });
      win.setFocusable(!settings.clickThrough);
      if (!win.isVisible()) {
        win.showInactive();
      }
      win.setAlwaysOnTop(true, settings.cinemaMode ? 'screen-saver' : 'floating');
    }
  }
}

function startCursorTracking() {
  if (cursorTimer) return;
  cursorTimer = setInterval(() => {
    if (overlayWindows.size === 0 || !settingsStore.get().showLyrics) return;
    const style = settingsStore.get().style;
    if (style !== 'magnetic-rose' && style !== 'vinyl-record') return;
    const pt = screen.getCursorScreenPoint();
    for (const win of overlayWindows.values()) {
      if (!win.isDestroyed() && win.isVisible()) {
        const b = win.getBounds();
        win.webContents.send('overlay:cursor', {
          x: pt.x - b.x,
          y: pt.y - b.y,
          inside: pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height,
        });
      }
    }
  }, 33);
}

const STYLE_LABELS = {
  silk: 'Silk',
  fisheye: 'Fisheye',
  wall: 'Wall',
  ship: 'Ship',
  butter: 'Butter',
  'slot-machine': 'Slot Machine',
  codestyle: 'Codestyle',
  constellation: 'Constellation',
  branches: 'Branches',
  'magnetic-rose': 'Magnetic Rose',
  'vinyl-record': 'Vinyl Record',
  imessage: 'Native Messages',
  'cyber-glitch': 'Cyber Glitch',
  'neon-tube': 'Neon Sign',
  'chrome-slam': 'Chrome Slam',
  highlighter: 'Marker Swipe',
  'tunnel-3d': 'Letter Tunnel',
  'spotlight-sweep': 'Stage Beam',
  'matrix-rain': 'Matrix Pulse',
  'wave-ribbon': 'Wave Ribbon',
};

const BG_CYCLE = ['fluid-shader', 'liquid-cover', 'reeded-cover', 'album-spotlight', 'album-vinyl', 'ambient-cover', 'obsidian-aurora', 'starfield', 'transparent'];
const STYLE_CYCLE = Object.keys(STYLE_LABELS);

function toggleCinemaMode() {
  const s = settingsStore.get();
  if (!s.cinemaMode) {
    applySettingsPatch({
      cinemaMode: true,
      previousLayout: s.overlayLayout,
      showLyrics: true,
      overlayLayout: 'fullscreen',
      showClock: true,
      edgeLighting: { enabled: true },
    });
  } else {
    applySettingsPatch({
      cinemaMode: false,
      overlayLayout: s.previousLayout || 'fullscreen',
    });
  }
}

function registerHotkeys() {
  try {
    globalShortcut.register('CommandOrControl+Alt+C', () => toggleCinemaMode());
    globalShortcut.register('CommandOrControl+Alt+L', () => {
      const s = settingsStore.get();
      applySettingsPatch({ showLyrics: !s.showLyrics });
    });
    globalShortcut.register('CommandOrControl+Alt+E', () => {
      const s = settingsStore.get();
      applySettingsPatch({ edgeLighting: { enabled: !(s.edgeLighting && s.edgeLighting.enabled) } });
    });
    globalShortcut.register('CommandOrControl+Alt+B', () => {
      const s = settingsStore.get();
      const idx = BG_CYCLE.indexOf(s.backgroundMode);
      applySettingsPatch({ backgroundMode: BG_CYCLE[(idx + 1) % BG_CYCLE.length] });
    });
    globalShortcut.register('CommandOrControl+Alt+S', () => {
      const s = settingsStore.get();
      const idx = STYLE_CYCLE.indexOf(s.style);
      applySettingsPatch({ style: STYLE_CYCLE[(idx + 1) % STYLE_CYCLE.length] });
    });
    globalShortcut.register('CommandOrControl+Alt+Space', () => {
      if (spotifyWatcher) spotifyWatcher.sendCommand('playPause');
    });
    globalShortcut.register('CommandOrControl+Alt+Right', () => {
      if (spotifyWatcher) spotifyWatcher.sendCommand('next');
    });
    globalShortcut.register('CommandOrControl+Alt+Left', () => {
      if (spotifyWatcher) spotifyWatcher.sendCommand('prev');
    });
    globalShortcut.register('CommandOrControl+Alt+M', () => {
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send('app:quick-action', 'save-moment');
      }
    });
    globalShortcut.register('CommandOrControl+Alt+K', () => {
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.show();
        controlWindow.webContents.send('app:quick-action', 'export-card');
      }
    });
  } catch {
    // ignore hotkey conflicts
  }
}

function rebuildTrayMenu() {
  if (!tray) return;
  const s = settingsStore.get();
  const pinned = s.pinnedStyles.slice(0, 6);

  const menu = Menu.buildFromTemplate([
    { label: 'Open Lyrixs', click: () => createControlWindow() },
    { type: 'separator' },
    {
      label: s.cinemaMode ? 'Exit Cinema Mode (Ctrl+Alt+C)' : 'Enter Cinema Mode (Ctrl+Alt+C)',
      click: () => toggleCinemaMode(),
    },
    {
      label: 'Spotify Window Frame',
      type: 'checkbox',
      checked: s.overlayLayout === 'spotify-window',
      click: () => applySettingsPatch({
        cinemaMode: false,
        showLyrics: true,
        overlayLayout: s.overlayLayout === 'spotify-window' ? 'fullscreen' : 'spotify-window',
      }),
    },
    {
      label: s.showLyrics ? 'Hide Desktop Lyrics (Ctrl+Alt+L)' : 'Show Desktop Lyrics (Ctrl+Alt+L)',
      click: () => applySettingsPatch({ showLyrics: !s.showLyrics }),
    },
    { type: 'separator' },
    { label: 'Play / Pause Spotify (Ctrl+Alt+Space)', click: () => spotifyWatcher && spotifyWatcher.sendCommand('playPause') },
    { label: 'Next Track (Ctrl+Alt+→)', click: () => spotifyWatcher && spotifyWatcher.sendCommand('next') },
    { label: 'Previous Track (Ctrl+Alt+←)', click: () => spotifyWatcher && spotifyWatcher.sendCommand('prev') },
    {
      label: 'Click-Through Overlay',
      type: 'checkbox',
      checked: s.clickThrough,
      click: () => applySettingsPatch({ clickThrough: !s.clickThrough }),
    },
    {
      label: 'Screen Edge Lighting',
      type: 'checkbox',
      checked: Boolean(s.edgeLighting && s.edgeLighting.enabled),
      click: () => applySettingsPatch({ edgeLighting: { enabled: !(s.edgeLighting && s.edgeLighting.enabled) } }),
    },
    {
      label: 'Late-Night Clock',
      type: 'checkbox',
      checked: Boolean(s.showClock),
      click: () => applySettingsPatch({ showClock: !s.showClock }),
    },
    {
      label: 'Keep Screen Awake',
      type: 'checkbox',
      checked: s.keepAwake,
      click: () => applySettingsPatch({ keepAwake: !s.keepAwake }),
    },
    { type: 'separator' },
    {
      label: 'Background',
      submenu: [
        { label: 'Apple Liquid Mesh', type: 'radio', checked: s.backgroundMode === 'liquid-cover', click: () => applySettingsPatch({ backgroundMode: 'liquid-cover' }) },
        { label: 'Reeded Glass Cover', type: 'radio', checked: s.backgroundMode === 'reeded-cover', click: () => applySettingsPatch({ backgroundMode: 'reeded-cover' }) },
        { label: 'Cover Spotlight', type: 'radio', checked: s.backgroundMode === 'album-spotlight', click: () => applySettingsPatch({ backgroundMode: 'album-spotlight' }) },
        { label: 'Vinyl Sleeve Stage', type: 'radio', checked: s.backgroundMode === 'album-vinyl', click: () => applySettingsPatch({ backgroundMode: 'album-vinyl' }) },
        { label: 'Ambient Album Glow', type: 'radio', checked: s.backgroundMode === 'ambient-cover', click: () => applySettingsPatch({ backgroundMode: 'ambient-cover' }) },
        { label: 'Obsidian Aurora', type: 'radio', checked: s.backgroundMode === 'obsidian-aurora', click: () => applySettingsPatch({ backgroundMode: 'obsidian-aurora' }) },
        { label: 'Starfield Glass', type: 'radio', checked: s.backgroundMode === 'starfield', click: () => applySettingsPatch({ backgroundMode: 'starfield' }) },
        { label: 'Transparent Desktop', type: 'radio', checked: s.backgroundMode === 'transparent', click: () => applySettingsPatch({ backgroundMode: 'transparent' }) },
      ],
    },
    {
      label: 'Pinned Styles',
      submenu: pinned.map((id) => ({
        label: STYLE_LABELS[id] || id,
        type: 'radio',
        checked: s.style === id,
        click: () => applySettingsPatch({ style: id }),
      })),
    },
    {
      label: 'Text Size',
      submenu: [
        { label: 'Smaller (85%)', type: 'radio', checked: Math.abs(s.fontSizeScale - 0.85) < 0.05, click: () => applySettingsPatch({ fontSizeScale: 0.85 }) },
        { label: 'Normal (100%)', type: 'radio', checked: Math.abs(s.fontSizeScale - 1.0) < 0.05, click: () => applySettingsPatch({ fontSizeScale: 1.0 }) },
        { label: 'Large (125%)', type: 'radio', checked: Math.abs(s.fontSizeScale - 1.25) < 0.05, click: () => applySettingsPatch({ fontSizeScale: 1.25 }) },
        { label: 'XL (150%)', type: 'radio', checked: Math.abs(s.fontSizeScale - 1.5) < 0.05, click: () => applySettingsPatch({ fontSizeScale: 1.5 }) },
      ],
    },
    { type: 'separator' },
    {
      label: 'Preview Demo Track',
      type: 'checkbox',
      checked: s.previewDemo,
      click: () => applySettingsPatch({ previewDemo: !s.previewDemo }),
    },
    { type: 'separator' },
    {
      label: 'Quit Lyrixs',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function applySettingsPatch(patch) {
  const updated = settingsStore.update(patch);
  if ('playerSource' in patch && spotifyWatcher) {
    spotifyWatcher.sendCommand(`mode:${updated.playerSource || 'auto'}`);
  }
  syncOverlayWindows();
  updateWakeLock();
  rebuildTrayMenu();
  broadcast('settings:update', updated);
  if ('previewDemo' in patch || 'showTranslation' in patch || 'showRomaji' in patch || 'targetLang' in patch) {
    broadcastState();
  }
  if (('showTranslation' in patch || 'showRomaji' in patch || 'targetLang' in patch) && currentLyrics) {
    runAnnotations(currentLyrics, lyricsRequestId);
  }
  return updated;
}

async function runAnnotations(lyricsObj, reqId) {
  const s = settingsStore.get();
  if (!lyricsObj || (!s.showTranslation && !s.showRomaji)) {
    currentAnnotations = null;
    broadcastState();
    return;
  }
  try {
    const ann = await translateService.annotateLyrics(lyricsObj, s.targetLang || 'en');
    if (reqId !== lyricsRequestId) return;
    currentAnnotations = ann;
    broadcastState();
  } catch {
    // ignore translation errors
  }
}

async function fetchLyricsForCurrent(sp, forceRefresh = false) {
  if (!sp || !sp.title || !sp.artist) {
    currentTrackKey = '';
    currentLyrics = null;
    currentArtworkUrl = '';
    lyricsStatus = 'idle';
    broadcastState();
    return;
  }

  const key = `${sp.artist}::${sp.title}`;
  if (!forceRefresh && key === currentTrackKey && (lyricsStatus === 'found' || lyricsStatus === 'loading')) {
    return;
  }

  const isTrackChange = key !== currentTrackKey;
  currentTrackKey = key;

  // Reset per-song sync offset unless custom sync lock is enabled
  if (isTrackChange && !settingsStore.get().customSyncEnabled && settingsStore.get().syncOffsetMs !== 0) {
    applySettingsPatch({ syncOffsetMs: 0 });
  }

  currentLyrics = null;
  currentAnnotations = null;
  if (isTrackChange) currentArtworkUrl = '';
  lyricsStatus = 'loading';
  const reqId = ++lyricsRequestId;
  broadcastState();

  // Fetch high-resolution album cover in parallel with lyrics
  artworkService.getHighResArtwork({
    title: sp.title,
    artist: sp.artist,
    album: sp.album,
  }).then((hiResUrl) => {
    if (reqId !== lyricsRequestId) return;
    if (hiResUrl) {
      currentArtworkUrl = hiResUrl;
      broadcastState();
    }
  }).catch(() => {});

  const found = await lyricsService.getLyrics({
    title: sp.title,
    artist: sp.artist,
    album: sp.album,
    durationMs: sp.durationMs,
    forceRefresh,
  });

  if (reqId !== lyricsRequestId) return; // stale request

  if (found) {
    currentLyrics = found;
    lyricsStatus = 'found';
    runAnnotations(found, reqId);
  } else {
    currentLyrics = null;
    currentAnnotations = null;
    lyricsStatus = 'not-found';
  }
  broadcastState();
}

function setupIpc() {
  ipcMain.handle('app:get-initial-state', () => ({
    settings: settingsStore.get(),
    state: buildStatePayload(),
    displays: serializeDisplays(),
  }));

  ipcMain.handle('app:get-displays', () => serializeDisplays());

  ipcMain.handle('settings:update', (_e, patch) => applySettingsPatch(patch));

  ipcMain.handle('settings:reset', () => {
    const fresh = { ...DEFAULT_SETTINGS, colors: { ...DEFAULT_SETTINGS.colors } };
    return applySettingsPatch(fresh);
  });

  ipcMain.handle('lyrics:refresh', async () => {
    const sp = spotifyWatcher.getState();
    await fetchLyricsForCurrent(sp, true);
    return buildStatePayload();
  });

  ipcMain.handle('lyrics:search', async (_e, query) => {
    return lyricsService.search(query);
  });

  ipcMain.handle('lyrics:select', (_e, { rawItem }) => {
    const sp = spotifyWatcher.getState();
    const chosen = lyricsService.selectSearchResult(sp.artist, sp.title, rawItem, sp.durationMs);
    if (chosen) {
      currentLyrics = chosen;
      lyricsStatus = 'found';
      broadcastState();
      return { ok: true, lyrics: chosen };
    }
    return { ok: false };
  });

  ipcMain.handle('spotify:control', (_e, { action, value }) => {
    if (!spotifyWatcher) return false;
    if (action === 'seek') return spotifyWatcher.sendCommand(`seek:${Math.round(Number(value) || 0)}`);
    if (['playPause', 'play', 'pause', 'next', 'prev'].includes(action)) {
      return spotifyWatcher.sendCommand(action);
    }
    return false;
  });

  ipcMain.handle('spotify:launch', async () => {
    try {
      await shell.openExternal('spotify:');
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('app:toggle-cinema', () => {
    toggleCinemaMode();
    return settingsStore.get();
  });

  // Real-time desktop audio loopback capture source id
  ipcMain.handle('audio:get-source-id', async () => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      return sources[0] ? sources[0].id : null;
    } catch {
      return null;
    }
  });

  ipcMain.on('audio:pulse', (_e, pulse) => {
    for (const win of overlayWindows.values()) {
      if (!win.isDestroyed()) win.webContents.send('audio:pulse', pulse);
    }
  });

  // Translation & Romaji on demand
  ipcMain.handle('lyrics:translate', async (_e, targetLang) => {
    if (!currentLyrics) return null;
    const ann = await translateService.annotateLyrics(currentLyrics, targetLang || settingsStore.get().targetLang || 'en');
    currentAnnotations = ann;
    broadcastState();
    return ann;
  });

  // Save Shareable 1080x1920 Lyric Card PNG
  ipcMain.handle('card:save', async (_e, { dataUrl, fileName }) => {
    try {
      const defaultPath = path.join(app.getPath('pictures'), fileName || 'lyrixs-card.png');
      const res = await dialog.showSaveDialog(controlWindow || undefined, {
        title: 'Save Lyric Card',
        defaultPath,
        filters: [{ name: 'PNG Image', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return { canceled: true };
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync(res.filePath, Buffer.from(base64, 'base64'));
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Auto-Mood Listening Journal
  ipcMain.handle('journal:list', () => journalService.list());
  ipcMain.handle('journal:add', (_e, entry) => journalService.addMoment(entry));
  ipcMain.handle('journal:delete', (_e, id) => journalService.remove(id));

  // Co-Listening Constellation
  ipcMain.handle('colisten:info', () => colistenServer.getInfo());
  ipcMain.handle('colisten:add-sim', () => colistenServer.addSimulatedFriend());
  ipcMain.handle('colisten:clear', () => colistenServer.clearPeers());
  ipcMain.on('colisten:push', (_e, payload) => {
    if (colistenServer) colistenServer.updateHostState(payload);
  });

  ipcMain.handle('app:open-external', async (_e, url) => {
    if (typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('spotify:'))) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.on('window:control', (e, action) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return;
    if (action === 'minimize') win.minimize();
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === 'close') {
      win.hide();
    }
  });
}

app.on('second-instance', () => {
  createControlWindow();
});

app.whenReady().then(() => {
  const userData = app.getPath('userData');
  settingsStore = new SettingsStore(userData);
  lyricsService = new LyricsService(userData);
  artworkService = new ArtworkService(userData);
  translateService = new TranslateService(userData);
  journalService = new JournalService(userData);
  colistenServer = new CoListenServer();
  colistenServer.on('update', (info) => broadcast('colisten:update', info));
  colistenServer.start();
  spotifyWatcher = new SpotifyWatcher();

  setupIpc();

  tray = new Tray(getIconImage(32));
  tray.setToolTip('Lyrixs — Desktop Lyrics for Spotify');
  tray.on('double-click', () => createControlWindow());
  rebuildTrayMenu();

  createControlWindow();
  syncOverlayWindows();
  startCursorTracking();
  registerHotkeys();

  screen.on('display-added', () => {
    syncOverlayWindows();
    broadcast('displays:update', serializeDisplays());
  });
  screen.on('display-removed', () => {
    syncOverlayWindows();
    broadcast('displays:update', serializeDisplays());
  });
  screen.on('display-metrics-changed', () => {
    syncOverlayWindows();
    broadcast('displays:update', serializeDisplays());
  });

  spotifyWatcher.on('update', (sp) => {
    updateWakeLock();
    // Keep Spotify Frame overlay tightly synced with the moving/resizing Spotify window
    if (settingsStore.get().overlayLayout === 'spotify-window' && !settingsStore.get().cinemaMode) {
      syncOverlayWindows();
    }
    const nextKey = sp.title && sp.artist ? `${sp.artist}::${sp.title}` : '';
    if (nextKey !== currentTrackKey) {
      fetchLyricsForCurrent(sp, false);
    } else {
      broadcastState();
    }
  });

  spotifyWatcher.start();
  setTimeout(() => {
    if (spotifyWatcher) spotifyWatcher.sendCommand(`mode:${settingsStore.get().playerSource || 'auto'}`);
  }, 1200);
});

app.on('before-quit', () => {
  isQuitting = true;
  try { globalShortcut.unregisterAll(); } catch {}
  if (cursorTimer) clearInterval(cursorTimer);
  if (colistenServer) colistenServer.stop();
  if (spotifyWatcher) spotifyWatcher.stop();
  if (powerSaveId !== null) {
    try {
      powerSaveBlocker.stop(powerSaveId);
    } catch {
      // ignore
    }
  }
});

app.on('window-all-closed', () => {
  // Keep running in system tray
});
