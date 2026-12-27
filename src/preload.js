const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lyrixs', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  getDisplays: () => ipcRenderer.invoke('app:get-displays'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  refreshLyrics: () => ipcRenderer.invoke('lyrics:refresh'),
  searchLyrics: (query) => ipcRenderer.invoke('lyrics:search', query),
  selectLyricsResult: (payload) => ipcRenderer.invoke('lyrics:select', payload),
  openOverlayNow: () => ipcRenderer.invoke('overlay:focus'),
  spotifyControl: (action, value) => ipcRenderer.invoke('spotify:control', { action, value }),
  launchSpotify: () => ipcRenderer.invoke('spotify:launch'),
  toggleCinemaMode: () => ipcRenderer.invoke('app:toggle-cinema'),
  // Audio loopback source for real-time beat/bass pulse
  getDesktopAudioSourceId: () => ipcRenderer.invoke('audio:get-source-id'),
  // Translation / Romaji
  annotateLyrics: (targetLang) => ipcRenderer.invoke('lyrics:translate', targetLang),
  // Shareable Lyric Card PNG export
  saveLyricCard: (dataUrl, fileName) => ipcRenderer.invoke('card:save', { dataUrl, fileName }),
  // Auto-Mood Journal
  journalList: () => ipcRenderer.invoke('journal:list'),
  journalAdd: (entry) => ipcRenderer.invoke('journal:add', entry),
  journalDelete: (id) => ipcRenderer.invoke('journal:delete', id),
  // Co-Listening Constellation
  colistenInfo: () => ipcRenderer.invoke('colisten:info'),
  colistenAddFriend: () => ipcRenderer.invoke('colisten:add-sim'),
  colistenClear: () => ipcRenderer.invoke('colisten:clear'),
  colistenPush: (payload) => ipcRenderer.send('colisten:push', payload),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  // Quick actions from main/hotkeys
  onQuickAction: (cb) => {
    const handler = (_e, action) => cb(action);
    ipcRenderer.on('app:quick-action', handler);
    return () => ipcRenderer.removeListener('app:quick-action', handler);
  },
  onCoListenUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('colisten:update', handler);
    return () => ipcRenderer.removeListener('colisten:update', handler);
  },
  onAudioPulse: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('audio:pulse', handler);
    return () => ipcRenderer.removeListener('audio:pulse', handler);
  },
  sendAudioPulse: (data) => ipcRenderer.send('audio:pulse', data),
  windowControl: (action) => ipcRenderer.send('window:control', action),
  onStateUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('state:update', handler);
    return () => ipcRenderer.removeListener('state:update', handler);
  },
  onSettingsUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('settings:update', handler);
    return () => ipcRenderer.removeListener('settings:update', handler);
  },
  onDisplaysUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('displays:update', handler);
    return () => ipcRenderer.removeListener('displays:update', handler);
  },
  onCursorMove: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('overlay:cursor', handler);
    return () => ipcRenderer.removeListener('overlay:cursor', handler);
  },
});
