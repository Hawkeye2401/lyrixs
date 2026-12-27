(function (global) {
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
        case g: h = ((b - r) / d + 2) / 6; break;
        case b: h = ((r - g) / d + 4) / 6; break;
      }
    }
    return [h * 360, s, l];
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(1, s));
    l = Math.max(0, Math.min(1, l));
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function hexToRgb(hex) {
    const clean = (hex || '#e4e6ed').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [228, 230, 237];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function relativeLuminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const cache = new Map();

  // Neutral obsidian & silver default (no hardcoded pink)
  const DEFAULT_PALETTE = {
    highlight: '#e6e8f0',
    accent2: '#9aa0b4',
    accent3: '#686e82',
    text: '#ffffff',
    secondary: '#9ea3b2',
    accentText: '#0a0a0e',
    bgDark: '#050507',
    surface: '#0e0e12',
    surface2: '#15151b',
    surface3: '#1e1e26',
    border: 'rgba(255, 255, 255, 0.09)',
    borderStrong: 'rgba(255, 255, 255, 0.16)',
    isMonochrome: true,
    isDarkCover: true,
  };

  function buildThemeFromStats({ primaryH, primaryS, secH, secS, avgL, avgS, bgH, bgS, isMono }) {
    // True black / monochrome album cover -> pure black OLED theme with crisp silver/white accents
    if (isMono) {
      const isPitchBlack = avgL < 0.18;
      const bgL = isPitchBlack ? 0.0 : Math.min(0.05, avgL * 0.12);
      const hl = '#f0f2f7';
      return {
        highlight: hl,
        accent2: '#a8adb9',
        accent3: '#6b707d',
        text: '#ffffff',
        secondary: '#9ea2ad',
        accentText: '#050507',
        bgDark: hslToHex(0, 0, bgL),
        surface: hslToHex(0, 0, bgL + 0.045),
        surface2: hslToHex(0, 0, bgL + 0.075),
        surface3: hslToHex(0, 0, bgL + 0.115),
        border: 'rgba(255, 255, 255, 0.09)',
        borderStrong: 'rgba(255, 255, 255, 0.17)',
        isMonochrome: true,
        isDarkCover: avgL < 0.35,
      };
    }

    // Colorful album cover -> match app background mood, surfaces & accent to the cover
    const bgHue = bgS > 0.08 ? bgH : primaryH;
    const bgSat = Math.min(0.46, Math.max(0.14, avgS * 0.65));
    const bgBaseL = avgL < 0.12 ? 0.02 : avgL > 0.65 ? 0.07 : 0.042;

    const highlight = hslToHex(primaryH, Math.max(0.58, Math.min(0.95, primaryS * 1.1)), 0.66);
    const accent2 = hslToHex(secH, Math.max(0.5, Math.min(0.9, secS * 1.05)), 0.62);
    const accent3 = hslToHex((primaryH + 155) % 360, 0.55, 0.6);
    const lum = relativeLuminance(highlight);

    return {
      highlight,
      accent2,
      accent3,
      text: '#ffffff',
      secondary: hslToHex(bgHue, 0.16, 0.72),
      accentText: lum > 0.42 ? '#08080c' : '#ffffff',
      bgDark: hslToHex(bgHue, bgSat, bgBaseL),
      surface: hslToHex(bgHue, bgSat * 0.9, bgBaseL + 0.04),
      surface2: hslToHex(bgHue, bgSat * 0.85, bgBaseL + 0.07),
      surface3: hslToHex(bgHue, bgSat * 0.8, bgBaseL + 0.11),
      border: rgba(highlight, 0.14),
      borderStrong: rgba(highlight, 0.28),
      isMonochrome: false,
      isDarkCover: avgL < 0.32,
    };
  }

  function extractPalette(dataUri) {
    if (!dataUri) return Promise.resolve(DEFAULT_PALETTE);
    if (cache.has(dataUri)) return Promise.resolve(cache.get(dataUri));

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const size = 48;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, size, size);
          const pixels = ctx.getImageData(0, 0, size, size).data;

          const accentBuckets = new Array(24).fill(null).map(() => ({ w: 0, hSum: 0, sSum: 0 }));
          const bgBuckets = new Array(24).fill(null).map(() => ({ w: 0, hSum: 0, sSum: 0 }));

          let avgL = 0;
          let avgS = 0;
          let chromaPixels = 0;
          let totalPixels = 0;

          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] < 180) continue;
            const x = (i / 4) % size;
            const y = Math.floor(i / 4 / size);
            const [h, s, l] = rgbToHsl(pixels[i], pixels[i + 1], pixels[i + 2]);
            avgL += l;
            avgS += s;
            totalPixels++;

            // Edge pixels weigh heavily for album background detection
            const isEdge = x < 6 || x >= size - 6 || y < 6 || y >= size - 6;
            if (isEdge && s > 0.08) {
              const bi = Math.floor(h / 15) % 24;
              bgBuckets[bi].w += 1 + s;
              bgBuckets[bi].hSum += h * (1 + s);
              bgBuckets[bi].sSum += s * (1 + s);
            }

            if (s > 0.16 && l > 0.08 && l < 0.92) {
              chromaPixels++;
              const bi = Math.floor(h / 15) % 24;
              const w = (s * s) * (1 - Math.abs(l - 0.5) * 1.25);
              if (w > 0) {
                accentBuckets[bi].w += w;
                accentBuckets[bi].hSum += h * w;
                accentBuckets[bi].sSum += s * w;
              }
            }
          }

          avgL = totalPixels ? avgL / totalPixels : 0.1;
          avgS = totalPixels ? avgS / totalPixels : 0;
          const chromaRatio = totalPixels ? chromaPixels / totalPixels : 0;

          // If almost no saturated color exists in the cover, treat as monochrome/black-and-white!
          const isMono = chromaRatio < 0.065 || avgS < 0.085;

          accentBuckets.sort((a, b) => b.w - a.w);
          bgBuckets.sort((a, b) => b.w - a.w);

          const top = accentBuckets[0];
          const primaryH = top && top.w > 0 ? top.hSum / top.w : 220;
          const primaryS = top && top.w > 0 ? top.sSum / top.w : 0;

          const second = accentBuckets.find(
            (b, idx) => idx > 0 && b.w > 0 && Math.abs((b.hSum / b.w) - primaryH) > 34
          );
          const secH = second ? second.hSum / second.w : (primaryH + 58) % 360;
          const secS = second ? second.sSum / second.w : Math.max(0.45, primaryS * 0.85);

          const bgTop = bgBuckets[0];
          const bgH = bgTop && bgTop.w > 0 ? bgTop.hSum / bgTop.w : primaryH;
          const bgS = bgTop && bgTop.w > 0 ? bgTop.sSum / bgTop.w : avgS;

          const theme = buildThemeFromStats({
            primaryH,
            primaryS,
            secH,
            secS,
            avgL,
            avgS,
            bgH,
            bgS,
            isMono,
          });
          cache.set(dataUri, theme);
          resolve(theme);
        } catch {
          resolve(DEFAULT_PALETTE);
        }
      };
      img.onerror = () => resolve(DEFAULT_PALETTE);
      img.src = dataUri;
    });
  }

  function applyCssTheme(theme) {
    if (!theme || !document.documentElement) return;
    const root = document.documentElement.style;
    root.setProperty('--bg', theme.bgDark || '#050507');
    root.setProperty('--surface', theme.surface || '#0e0e12');
    root.setProperty('--surface-2', theme.surface2 || '#15151b');
    root.setProperty('--surface-3', theme.surface3 || '#1e1e26');
    root.setProperty('--border', theme.border || 'rgba(255,255,255,0.09)');
    root.setProperty('--border-strong', theme.borderStrong || 'rgba(255,255,255,0.16)');
    root.setProperty('--accent', theme.highlight || '#e6e8f0');
    root.setProperty('--accent-2', theme.accent2 || '#9aa0b4');
    root.setProperty('--accent-soft', rgba(theme.highlight || '#e6e8f0', theme.isMonochrome ? 0.14 : 0.18));
    root.setProperty('--accent-border', rgba(theme.highlight || '#e6e8f0', theme.isMonochrome ? 0.34 : 0.48));
    root.setProperty('--accent-text', theme.accentText || '#050507');
    root.setProperty('--accent-glow', rgba(theme.highlight || '#e6e8f0', theme.isMonochrome ? 0.12 : 0.22));
    root.setProperty('--accent2-glow', rgba(theme.accent2 || '#9aa0b4', theme.isMonochrome ? 0.08 : 0.16));
  }

  global.LyrixsPalette = {
    DEFAULT_PALETTE,
    extractPalette,
    applyCssTheme,
    hexToRgb,
    rgba,
  };
})(window);
