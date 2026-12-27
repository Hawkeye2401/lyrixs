const fs = require('fs');
const path = require('path');

// Script detection helpers
function detectScript(text) {
  if (!text) return 'latin';
  if (/[\u3040-\u30ff]/.test(text)) return 'ja'; // Hiragana/Katakana
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return 'ko'; // Hangul
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh'; // CJK
  if (/[\u0900-\u097f]/.test(text)) return 'hi'; // Devanagari
  if (/[\u0600-\u06ff]/.test(text)) return 'ar'; // Arabic
  if (/[\u0400-\u04ff]/.test(text)) return 'ru'; // Cyrillic
  return 'latin';
}

// Fast built-in Hangul → Romanization (Revised Romanization) for zero-latency K-Pop phonetics
const HANGUL_L = ['g','kk','n','d','tt','r','m','b','pp','s','ss','','j','jj','ch','k','t','p','h'];
const HANGUL_V = ['a','ae','ya','yae','eo','e','yeo','ye','o','wa','wae','oe','yo','u','wo','we','wi','yu','eu','ui','i'];
const HANGUL_T = ['','k','k','ks','n','nj','nh','t','l','lg','lm','lb','ls','lt','lp','lh','m','p','ps','t','t','ng','t','t','k','t','p','h'];

function romanizeHangul(str) {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      const l = Math.floor(s / 588);
      const v = Math.floor((s % 588) / 28);
      const t = s % 28;
      out += HANGUL_L[l] + HANGUL_V[v] + HANGUL_T[t];
    } else {
      out += str[i];
    }
  }
  return out;
}

// Fast built-in Hiragana/Katakana → Romaji for instant J-Pop phonetics
const KANA_MAP = {
  'あ':'a','い':'i','う':'u','え':'e','お':'o','か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
  'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so','た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
  'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no','は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
  'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo','や':'ya','ゆ':'yu','よ':'yo',
  'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro','わ':'wa','を':'o','ん':'n',
  'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go','ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
  'だ':'da','ぢ':'ji','づ':'zu','で':'de','ど':'do','ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
  'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po','きゃ':'kya','きゅ':'kyu','きょ':'kyo',
  'しゃ':'sha','しゅ':'shu','しょ':'sho','ちゃ':'cha','ちゅ':'chu','ちょ':'cho',
  'にゃ':'nya','にゅ':'nyu','にょ':'nyo','りゃ':'rya','りゅ':'ryu','りょ':'ryo',
  'ぎゃ':'gya','ぎゅ':'gyu','ぎょ':'gyo','じゃ':'ja','じゅ':'ju','じょ':'jo',
  'びゃ':'bya','びゅ':'byu','びょ':'byo','ぴゃ':'pya','ぴゅ':'pyu','ぴょ':'pyo',
  'っ':'','ー':'-',
};

function romanizeKana(str) {
  // Normalize Katakana to Hiragana
  let h = '';
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h += c >= 0x30a1 && c <= 0x30f6 ? String.fromCharCode(c - 0x60) : str[i];
  }
  let out = '';
  for (let i = 0; i < h.length; i++) {
    const pair = h.slice(i, i + 2);
    if (KANA_MAP[pair] !== undefined) {
      out += KANA_MAP[pair];
      i++;
    } else if (KANA_MAP[h[i]] !== undefined) {
      out += KANA_MAP[h[i]];
    } else {
      out += h[i];
    }
  }
  return out;
}

class TranslateService {
  constructor(cacheDir) {
    this.cache = new Map();
    this.cacheFile = cacheDir ? path.join(cacheDir, 'translate-cache.json') : null;
    this._loadCache();
  }

  _loadCache() {
    if (!this.cacheFile) return;
    try {
      if (fs.existsSync(this.cacheFile)) {
        const obj = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
        for (const [k, v] of Object.entries(obj)) this.cache.set(k, v);
      }
    } catch {
      // ignore
    }
  }

  _saveCache() {
    if (!this.cacheFile) return;
    try {
      const entries = Array.from(this.cache.entries()).slice(-300);
      fs.writeFileSync(this.cacheFile, JSON.stringify(Object.fromEntries(entries)), 'utf8');
    } catch {
      // ignore
    }
  }

  getInstantRomanization(text) {
    const script = detectScript(text);
    if (script === 'ko') return { script, romaji: romanizeHangul(text) };
    if (script === 'ja') return { script, romaji: romanizeKana(text) };
    return { script, romaji: '' };
  }

  async _fetchGoogleTranslate(lines, targetLang) {
    // Batch translate using lightweight public endpoint (no API key required)
    const joined = lines.join('\n');
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&dt=rm&q=${encodeURIComponent(joined)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
      const translatedText = data[0].map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('');
      const romajiSeg = data[0].map((seg) => (Array.isArray(seg) && seg[3] ? seg[3] : '')).filter(Boolean).join('\n');
      const detectedLang = data[2] || 'auto';
      return {
        detectedLang,
        translatedLines: translatedText.split('\n'),
        romajiFull: romajiSeg,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async annotateLyrics(lyrics, targetLang = 'en') {
    if (!lyrics || !Array.isArray(lyrics.lines) || lyrics.lines.length === 0) return null;
    const key = `${lyrics.id || lyrics.title}::${targetLang}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const rawLines = lyrics.lines.map((l) => l.text || '');
    const sample = rawLines.slice(0, 12).join(' ');
    const script = detectScript(sample);

    // Quick local romanization for Hangul / Kana immediately
    const instant = rawLines.map((t) => {
      const r = this.getInstantRomanization(t);
      return r.romaji || '';
    });

    // Fetch translation + server-side romanization in batches of 35 lines
    const translations = new Array(rawLines.length).fill('');
    const romajis = [...instant];
    let detectedLang = script !== 'latin' ? script : 'auto';

    for (let i = 0; i < rawLines.length; i += 35) {
      const chunk = rawLines.slice(i, i + 35);
      const res = await this._fetchGoogleTranslate(chunk, targetLang);
      if (!res) continue;
      if (i === 0 && res.detectedLang) detectedLang = res.detectedLang;
      for (let j = 0; j < chunk.length; j++) {
        const idx = i + j;
        if (res.translatedLines[j] !== undefined) {
          const orig = (chunk[j] || '').trim().toLowerCase();
          const tr = (res.translatedLines[j] || '').trim();
          // Hide redundant translation when already in target language
          translations[idx] = tr.toLowerCase() === orig ? '' : tr;
        }
      }
      if (res.romajiFull && script !== 'latin') {
        const rLines = res.romajiFull.split('\n');
        if (rLines.length === chunk.length) {
          for (let j = 0; j < chunk.length; j++) {
            if (!romajis[i + j] && rLines[j]) romajis[i + j] = rLines[j];
          }
        }
      }
    }

    const result = {
      targetLang,
      detectedLang,
      script,
      items: rawLines.map((_, idx) => ({
        translation: translations[idx] || '',
        romaji: romajis[idx] || '',
      })),
    };

    this.cache.set(key, result);
    this._saveCache();
    return result;
  }
}

module.exports = { TranslateService, detectScript };
