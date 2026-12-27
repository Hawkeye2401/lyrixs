const fs = require('fs');
const path = require('path');

const LRCLIB_BASE = 'https://lrclib.net/api';
const USER_AGENT = 'Lyrixs/1.0';

// Built-in demo track with authentic word-by-word timestamps
const DEMO_TRACK = {
  id: '__demo__',
  title: 'Midnight Signal',
  artist: 'Lyrixs Demo',
  album: 'Preview Sessions',
  durationMs: 36000,
  thumbnail: '',
  syncType: 'word',
  source: 'demo',
  lines: buildDemoLines(),
};

function buildDemoLines() {
  const raw = [
    { start: 0, end: 4200, text: 'City lights are melting through the midnight glass' },
    { start: 4400, end: 8600, text: 'Static hums a promise that we made to last' },
    { start: 8900, end: 13200, text: 'Every silver shadow dances on the floor' },
    { start: 13500, end: 17800, text: 'Keep the needle spinning till we know no more' },
    { start: 18200, end: 22400, text: 'Draw a constellation out of neon rain' },
    { start: 22700, end: 26800, text: 'Every falling syllable calls out your name' },
    { start: 27100, end: 31400, text: 'Hold the quiet echo till the morning breaks' },
    { start: 31700, end: 35600, text: 'Turn the volume higher while the skyline wakes' },
  ];

  return raw.map((item) => ({
    startMs: item.start,
    endMs: item.end,
    text: item.text,
    words: distributeWords(item.text, item.start, item.end),
    estimatedWords: false,
  }));
}

function cleanTrackString(str) {
  if (!str) return '';
  return str
    .replace(/\s*[\(\[](?:feat\.?|ft\.?|with|prod\.?|remaster(?:ed)?|live|acoustic|bonus track|deluxe|radio edit|explicit|clean|version|mono|stereo|single)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:remaster(?:ed)?|live|single|radio edit|acoustic|deluxe|mono|stereo|20\d{2}|19\d{2}).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function distributeWords(text, startMs, endMs) {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalSpan = Math.max(400, endMs - startMs);
  // Leave a slight tail breath so the final word finishes cleanly
  const activeSpan = Math.max(300, totalSpan * 0.92);

  const weights = tokens.map((word) => {
    const clean = word.replace(/[^a-zA-Z0-9]/g, '');
    const vowelMatches = clean.match(/[aeiouyAEIOUY]+/g);
    const syllables = vowelMatches ? vowelMatches.length : 1;
    const punctPause = /[,;:\u2014]/.test(word) ? 0.55 : /[\.\!\?]/.test(word) ? 0.8 : 0;
    return Math.max(0.9, clean.length * 0.28 + syllables * 0.65 + punctPause);
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = startMs;
  return tokens.map((word, idx) => {
    const dur = (weights[idx] / weightSum) * activeSpan;
    const wStart = Math.round(cursor);
    const wEnd = Math.round(cursor + dur);
    cursor += dur;
    return { text: word, startMs: wStart, endMs: Math.max(wStart + 80, wEnd) };
  });
}

function parseTimestamp(minStr, secStr) {
  return Math.round((Number(minStr) * 60 + Number(secStr)) * 1000);
}

function parseSyncedLrc(lrcText, durationMs = 0) {
  if (!lrcText || typeof lrcText !== 'string') return null;
  const rawLines = lrcText.split(/\r?\n/);
  const parsed = [];
  let hasWordTags = false;

  const lineRegex = /^((?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\])+)(.*)$/;
  const tsRegex = /\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]/g;
  const wordTsRegex = /<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>\s*([^<]*)/g;

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(lineRegex);
    if (!m) continue;

    const tagsPart = m[1];
    const body = m[2].trim();
    if (!body) continue;

    const timestamps = [];
    let tm;
    tsRegex.lastIndex = 0;
    while ((tm = tsRegex.exec(tagsPart)) !== null) {
      timestamps.push(parseTimestamp(tm[1], tm[2]));
    }

    // Check for enhanced LRC word tags (<mm:ss.xx>word)
    const inlineWords = [];
    let wm;
    wordTsRegex.lastIndex = 0;
    while ((wm = wordTsRegex.exec(body)) !== null) {
      const tMs = parseTimestamp(wm[1], wm[2]);
      const chunk = wm[3].trim();
      if (chunk) {
        const subWords = chunk.split(/\s+/).filter(Boolean);
        subWords.forEach((sw, si) => {
          inlineWords.push({ text: sw, startMs: tMs + si * 120, endMs: tMs + (si + 1) * 260 });
        });
      }
    }

    const plainText = body.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
    if (!plainText) continue;

    for (const startMs of timestamps) {
      if (inlineWords.length > 0 && timestamps.length === 1) {
        hasWordTags = true;
        parsed.push({
          startMs,
          endMs: 0,
          text: plainText,
          words: inlineWords.map((w) => ({ ...w })),
          estimatedWords: false,
        });
      } else {
        parsed.push({
          startMs,
          endMs: 0,
          text: plainText,
          words: [],
          estimatedWords: true,
        });
      }
    }
  }

  if (parsed.length === 0) return null;

  parsed.sort((a, b) => a.startMs - b.startMs);

  // Fill end times and word timings
  for (let i = 0; i < parsed.length; i++) {
    const cur = parsed[i];
    const next = parsed[i + 1];
    const maxLineDur = 6500;
    const rawEnd = next ? next.startMs - 80 : durationMs > cur.startMs ? durationMs : cur.startMs + 4200;
    cur.endMs = Math.max(cur.startMs + 600, Math.min(rawEnd, cur.startMs + maxLineDur));

    if (cur.words.length > 0) {
      for (let w = 0; w < cur.words.length; w++) {
        const nw = cur.words[w + 1];
        cur.words[w].endMs = nw ? Math.max(cur.words[w].startMs + 60, nw.startMs) : cur.endMs;
      }
    } else {
      cur.words = distributeWords(cur.text, cur.startMs, cur.endMs);
    }
  }

  return {
    lines: parsed,
    syncType: hasWordTags ? 'word' : 'line',
  };
}

function parsePlainLyrics(plainText, durationMs = 180000) {
  const rows = (plainText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rows.length === 0) return null;
  const total = durationMs > 10000 ? durationMs - 4000 : rows.length * 3600;
  const step = total / rows.length;

  const lines = rows.map((text, idx) => {
    const startMs = Math.round(idx * step + 1000);
    const endMs = Math.round(startMs + step * 0.9);
    return {
      startMs,
      endMs,
      text,
      words: distributeWords(text, startMs, endMs),
      estimatedWords: true,
    };
  });

  return { lines, syncType: 'plain' };
}

class LyricsService {
  constructor(cacheDir) {
    this.memoryCache = new Map();
    this.cacheFile = cacheDir ? path.join(cacheDir, 'lyrics-cache.json') : null;
    this._loadCache();
  }

  _loadCache() {
    if (!this.cacheFile) return;
    try {
      if (fs.existsSync(this.cacheFile)) {
        const data = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
        for (const [k, v] of Object.entries(data)) {
          this.memoryCache.set(k, v);
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  _saveCache() {
    if (!this.cacheFile) return;
    try {
      const entries = Array.from(this.memoryCache.entries()).slice(-120);
      fs.writeFileSync(this.cacheFile, JSON.stringify(Object.fromEntries(entries)), 'utf8');
    } catch {
      // ignore write errors
    }
  }

  _cacheKey(artist, title) {
    return `${(artist || '').toLowerCase().trim()}::${(title || '').toLowerCase().trim()}`;
  }

  getDemoTrack() {
    return DEMO_TRACK;
  }

  async _fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  _formatResult(item, fallbackDurationMs) {
    if (!item) return null;
    const durMs = item.duration ? Math.round(item.duration * 1000) : fallbackDurationMs;
    if (item.syncedLyrics) {
      const parsed = parseSyncedLrc(item.syncedLyrics, durMs);
      if (parsed) {
        return {
          id: item.id,
          title: item.trackName || '',
          artist: item.artistName || '',
          album: item.albumName || '',
          durationMs: durMs,
          syncType: parsed.syncType,
          source: 'lrclib',
          lines: parsed.lines,
        };
      }
    }
    if (item.plainLyrics) {
      const parsed = parsePlainLyrics(item.plainLyrics, durMs);
      if (parsed) {
        return {
          id: item.id,
          title: item.trackName || '',
          artist: item.artistName || '',
          album: item.albumName || '',
          durationMs: durMs,
          syncType: 'plain',
          source: 'lrclib',
          lines: parsed.lines,
        };
      }
    }
    return null;
  }

  async getLyrics({ title, artist, album = '', durationMs = 0, forceRefresh = false }) {
    if (!title || !artist) return null;
    const key = this._cacheKey(artist, title);
    if (!forceRefresh && this.memoryCache.has(key)) {
      return this.memoryCache.get(key);
    }

    const cleanTitle = cleanTrackString(title);
    const cleanArtist = artist.split(/[,;&\/]|feat\.?/i)[0].trim();
    const durSec = durationMs > 0 ? Math.round(durationMs / 1000) : 0;

    // 1. Exact LRCLIB match
    const params = new URLSearchParams({
      track_name: title,
      artist_name: artist,
    });
    if (album) params.set('album_name', album);
    if (durSec > 0) params.set('duration', String(durSec));

    let data = await this._fetchJson(`${LRCLIB_BASE}/get?${params.toString()}`);
    let result = this._formatResult(data, durationMs);

    // 2. Cleaned title/artist exact match
    if (!result && (cleanTitle !== title || cleanArtist !== artist)) {
      const p2 = new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist });
      if (durSec > 0) p2.set('duration', String(durSec));
      data = await this._fetchJson(`${LRCLIB_BASE}/get?${p2.toString()}`);
      result = this._formatResult(data, durationMs);
    }

    // 3. Search fallback — prefer syncedLyrics + closest duration
    if (!result) {
      const q = encodeURIComponent(`${cleanArtist} ${cleanTitle}`);
      const list = await this._fetchJson(`${LRCLIB_BASE}/search?q=${q}`);
      if (Array.isArray(list) && list.length > 0) {
        const sorted = list
          .filter((item) => item.syncedLyrics || item.plainLyrics)
          .sort((a, b) => {
            const aSync = a.syncedLyrics ? 1 : 0;
            const bSync = b.syncedLyrics ? 1 : 0;
            if (aSync !== bSync) return bSync - aSync;
            if (durSec > 0) {
              return Math.abs((a.duration || 0) - durSec) - Math.abs((b.duration || 0) - durSec);
            }
            return 0;
          });
        result = this._formatResult(sorted[0], durationMs);
      }
    }

    if (result) {
      this.memoryCache.set(key, result);
      this._saveCache();
    }
    return result;
  }

  async search(query) {
    if (!query || !query.trim()) return [];
    const list = await this._fetchJson(`${LRCLIB_BASE}/search?q=${encodeURIComponent(query.trim())}`);
    if (!Array.isArray(list)) return [];
    return list.slice(0, 15).map((item) => ({
      id: item.id,
      title: item.trackName || '',
      artist: item.artistName || '',
      album: item.albumName || '',
      durationMs: item.duration ? Math.round(item.duration * 1000) : 0,
      hasSynced: Boolean(item.syncedLyrics),
      raw: item,
    }));
  }

  selectSearchResult(artist, title, rawItem, durationMs = 0) {
    const result = this._formatResult(rawItem, durationMs);
    if (result && artist && title) {
      this.memoryCache.set(this._cacheKey(artist, title), result);
      this._saveCache();
    }
    return result;
  }
}

module.exports = { LyricsService, parseSyncedLrc, DEMO_TRACK };
