const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  style: 'silk',
  pinnedStyles: ['silk', 'codestyle', 'constellation', 'magnetic-rose', 'imessage'],
  backgroundMode: 'liquid-cover', // 'transparent' | 'fluid-shader' | 'liquid-cover' | 'reeded-cover' | 'album-spotlight' | 'album-vinyl' | 'ambient-cover' | 'obsidian-aurora' | 'starfield'
  backdropOpacity: 78,
  filmGrain: true,
  coverDim: 38,
  overlayLayout: 'fullscreen', // 'fullscreen' | 'floating-band' | 'subtitle-bar' | 'spotify-window'
  cinemaMode: false,
  previousLayout: 'fullscreen',
  playerSource: 'auto', // 'auto' | 'spotify'
  audioReactive: true,
  showTranslation: false,
  showRomaji: true,
  targetLang: 'en',
  petCompanion: {
    enabled: true,
    species: 'cat', // 'cat' | 'ghost' | 'bot' | 'orb'
  },
  showCoListenStars: true,
  showLyrics: true,
  clickThrough: true,
  keepAwake: false,
  displayId: 'primary', // 'primary' | 'all' | string display id
  fontFamily: 'Segoe UI Variable Display',
  fontSizeScale: 1.0,
  matchAlbumCover: true,
  colors: {
    text: '#ffffff',
    highlight: '#e6e8f0',
    secondary: '#9ea3b2',
    background: '#050507',
  },
  edgeLighting: {
    enabled: true,
    mode: 'album', // 'album' | 'rainbow' | 'custom'
    color: '#d946ef',
    thickness: 5, // px
    intensity: 82, // 0..100
    speed: 45, // 0..100
  },
  showClock: true,
  syncOffsetMs: 0,
  customSyncEnabled: false,
  hideWhenPaused: false,
  showTrackBadge: true,
  previewDemo: false,
};

class SettingsStore {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'settings.json');
    this.settings = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        return {
          ...DEFAULT_SETTINGS,
          ...raw,
          colors: {
            ...DEFAULT_SETTINGS.colors,
            ...(raw.colors || {}),
          },
          edgeLighting: {
            ...DEFAULT_SETTINGS.edgeLighting,
            ...(raw.edgeLighting || {}),
          },
          petCompanion: {
            ...DEFAULT_SETTINGS.petCompanion,
            ...(raw.petCompanion || {}),
          },
          pinnedStyles: Array.isArray(raw.pinnedStyles)
            ? raw.pinnedStyles
            : DEFAULT_SETTINGS.pinnedStyles,
        };
      }
    } catch {
      // fall back to defaults
    }
    return {
      ...DEFAULT_SETTINGS,
      colors: { ...DEFAULT_SETTINGS.colors },
      edgeLighting: { ...DEFAULT_SETTINGS.edgeLighting },
      petCompanion: { ...DEFAULT_SETTINGS.petCompanion },
      pinnedStyles: [...DEFAULT_SETTINGS.pinnedStyles],
    };
  }

  get() {
    return this.settings;
  }

  update(patch) {
    this.settings = {
      ...this.settings,
      ...patch,
      colors: {
        ...this.settings.colors,
        ...(patch.colors || {}),
      },
      edgeLighting: {
        ...this.settings.edgeLighting,
        ...(patch.edgeLighting || {}),
      },
      petCompanion: {
        ...this.settings.petCompanion,
        ...(patch.petCompanion || {}),
      },
    };
    this._save();
    return this.settings;
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch {
      // ignore
    }
  }
}

module.exports = { SettingsStore, DEFAULT_SETTINGS };
