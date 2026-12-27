const fs = require('fs');
const path = require('path');

const USER_AGENT = 'Lyrixs/1.0';

function cleanQuery(str) {
  if (!str) return '';
  return str
    .replace(/\s*[\(\[](?:feat\.?|ft\.?|with|prod\.?|remaster(?:ed)?|live|acoustic|bonus track|deluxe|radio edit|explicit|clean|version|mono|stereo|single)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:remaster(?:ed)?|live|single|radio edit|acoustic|deluxe|mono|stereo|20\d{2}|19\d{2}).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

class ArtworkService {
  constructor(cacheDir) {
    this.cache = new Map();
    this.cacheFile = cacheDir ? path.join(cacheDir, 'artwork-cache.json') : null;
    this._loadCache();
  }

  _loadCache() {
    if (!this.cacheFile) return;
    try {
      if (fs.existsSync(this.cacheFile)) {
        const data = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
        for (const [k, v] of Object.entries(data)) {
          this.cache.set(k, v);
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  _saveCache() {
    if (!this.cacheFile) return;
    try {
      const entries = Array.from(this.cache.entries()).slice(-180);
      fs.writeFileSync(this.cacheFile, JSON.stringify(Object.fromEntries(entries)), 'utf8');
    } catch {
      // ignore write errors
    }
  }

  _key(artist, title) {
    return `${(artist || '').toLowerCase().trim()}::${(title || '').toLowerCase().trim()}`;
  }

  async _fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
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

  async getHighResArtwork({ title, artist, album = '' }) {
    if (!title || !artist) return '';
    const key = this._key(artist, title);
    if (this.cache.has(key)) return this.cache.get(key);

    const cTitle = cleanQuery(title);
    const cArtist = artist.split(/[,;&\/]|feat\.?/i)[0].trim();
    const query = encodeURIComponent(`${cArtist} ${album || cTitle}`.trim());

    // 1. iTunes Search API (reliable 1000x1000 artwork, zero API key)
    const itunes = await this._fetchJson(
      `https://itunes.apple.com/search?term=${query}&entity=song&limit=6`
    );
    if (itunes && Array.isArray(itunes.results) && itunes.results.length > 0) {
      const lowerTitle = cTitle.toLowerCase();
      const lowerArtist = cArtist.toLowerCase();
      const best =
        itunes.results.find((r) =>
          (r.trackName || '').toLowerCase().includes(lowerTitle) &&
          (r.artistName || '').toLowerCase().includes(lowerArtist)
        ) ||
        itunes.results.find((r) => (r.artistName || '').toLowerCase().includes(lowerArtist)) ||
        itunes.results[0];

      if (best && best.artworkUrl100) {
        const hiRes = best.artworkUrl100.replace(/100x100bb/i, '1000x1000bb');
        this.cache.set(key, hiRes);
        this._saveCache();
        return hiRes;
      }
    }

    // 2. Deezer Search API fallback (500x500 / 1000x1000 cover)
    const dzQuery = encodeURIComponent(`${cArtist} ${cTitle}`.trim());
    const dz = await this._fetchJson(`https://api.deezer.com/search?q=${dzQuery}&limit=5`);
    if (dz && Array.isArray(dz.data) && dz.data.length > 0) {
      const hit = dz.data.find((d) => d.album && (d.album.cover_xl || d.album.cover_big));
      if (hit && hit.album) {
        const url = hit.album.cover_xl || hit.album.cover_big || hit.album.cover_medium || '';
        if (url) {
          this.cache.set(key, url);
          this._saveCache();
          return url;
        }
      }
    }

    return '';
  }
}

module.exports = { ArtworkService };
