const fs = require('fs');
const path = require('path');

function computeMoodLabel({ hex = '#e6e8f0', isMonochrome = false, isDarkCover = true, hour = new Date().getHours() }) {
  if (isMonochrome) {
    return isDarkCover ? 'Velvet Noir' : 'Silver Static';
  }
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const isLate = hour >= 22 || hour < 5;
  if (h >= 325 || h < 20) return isLate ? 'Neon Pulse' : 'Crimson Glow';
  if (h < 52) return 'Golden Hour';
  if (h < 85) return 'Electric Citrus';
  if (h < 165) return 'Emerald Drift';
  if (h < 220) return isLate ? 'Midnight Tide' : 'Blue Horizon';
  if (h < 280) return 'Ultraviolet Haze';
  return 'Magenta Dream';
}

class JournalService {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'journal.json');
    this.entries = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.entries.slice(0, 250), null, 2), 'utf8');
    } catch {
      // ignore
    }
  }

  list() {
    return this.entries;
  }

  addMoment(payload) {
    const now = new Date();
    const mood = payload.mood || computeMoodLabel({
      hex: payload.accent || '#e6e8f0',
      isMonochrome: Boolean(payload.isMonochrome),
      isDarkCover: payload.isDarkCover !== false,
      hour: now.getHours(),
    });
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now.toISOString(),
      dateLabel: now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      timeLabel: now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      title: payload.title || 'Unknown Track',
      artist: payload.artist || 'Unknown Artist',
      album: payload.album || '',
      lyric: payload.lyric || '',
      translation: payload.translation || '',
      artwork: payload.artwork || '',
      accent: payload.accent || '#e6e8f0',
      accent2: payload.accent2 || '#9aa0b4',
      bgDark: payload.bgDark || '#050507',
      source: payload.source || 'Spotify',
      mood,
      note: (payload.note || '').slice(0, 220),
    };
    this.entries.unshift(entry);
    this._save();
    return entry;
  }

  remove(id) {
    this.entries = this.entries.filter((e) => e.id !== id);
    this._save();
    return this.entries;
  }

  clear() {
    this.entries = [];
    this._save();
    return this.entries;
  }
}

module.exports = { JournalService, computeMoodLabel };
