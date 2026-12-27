(function (global) {
  const { rgba } = global.LyrixsPalette;

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function wrapText(ctx, text, maxW) {
    const words = (text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (cur && ctx.measureText(test).width > maxW) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Generates a crisp 1080x1920 Instagram Story shareable lyric card PNG
  async function generateLyricCard({ title, artist, lyric, translation, romaji, artwork, palette, mood }) {
    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const bgDark = palette?.bgDark || '#050507';
    const hl = palette?.highlight || '#e6e8f0';
    const a2 = palette?.accent2 || '#9aa0b4';

    ctx.fillStyle = bgDark;
    ctx.fillRect(0, 0, W, H);

    const img = await loadImage(artwork);
    if (img) {
      ctx.save();
      ctx.filter = 'blur(90px) saturate(1.6) brightness(0.55)';
      ctx.drawImage(img, -160, -160, W + 320, H + 320);
      ctx.restore();
    }

    // Lush atmospheric gradient orbs
    const g1 = ctx.createRadialGradient(W * 0.25, H * 0.22, 0, W * 0.25, H * 0.22, 720);
    g1.addColorStop(0, rgba(hl, 0.42));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(W * 0.78, H * 0.78, 0, W * 0.78, H * 0.78, 760);
    g2.addColorStop(0, rgba(a2, 0.36));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // Subtle edge glow frame
    ctx.save();
    ctx.strokeStyle = rgba(hl, 0.55);
    ctx.lineWidth = 6;
    ctx.shadowColor = hl;
    ctx.shadowBlur = 40;
    roundRect(ctx, 42, 42, W - 84, H - 84, 56);
    ctx.stroke();
    ctx.restore();

    // Inner glass card
    ctx.save();
    ctx.fillStyle = 'rgba(10, 10, 16, 0.42)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    roundRect(ctx, 84, 150, W - 168, H - 300, 48);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Album cover sleeve
    const artSz = 420;
    const ax = (W - artSz) / 2;
    const ay = 260;
    ctx.save();
    ctx.shadowColor = rgba(hl, 0.48);
    ctx.shadowBlur = 64;
    roundRect(ctx, ax, ay, artSz, artSz, 34);
    ctx.fillStyle = '#15151d';
    ctx.fill();
    ctx.clip();
    if (img) {
      ctx.drawImage(img, ax, ay, artSz, artSz);
    } else {
      const ph = ctx.createLinearGradient(ax, ay, ax + artSz, ay + artSz);
      ph.addColorStop(0, hl);
      ph.addColorStop(1, a2);
      ctx.fillStyle = ph;
      ctx.fillRect(ax, ay, artSz, artSz);
    }
    ctx.restore();

    // Mood pill
    if (mood) {
      ctx.save();
      ctx.font = '600 24px "Segoe UI", sans-serif';
      const tw = ctx.measureText(mood.toUpperCase()).width;
      const pw = tw + 52;
      const px = (W - pw) / 2;
      const py = 740;
      ctx.fillStyle = rgba(hl, 0.18);
      ctx.strokeStyle = rgba(hl, 0.5);
      ctx.lineWidth = 2;
      roundRect(ctx, px, py, pw, 52, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mood.toUpperCase(), W / 2, py + 27);
      ctx.restore();
    }

    // Hero lyric quote
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 68px "Segoe UI Variable Display", "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24;
    const lyricLines = wrapText(ctx, lyric || title || 'Feel the music', W - 260).slice(0, 5);
    let ly = 870;
    lyricLines.forEach((line) => {
      ctx.fillText(line, W / 2, ly);
      ly += 86;
    });
    ctx.shadowBlur = 0;

    if (romaji) {
      ctx.font = '500 30px "Segoe UI", sans-serif';
      ctx.fillStyle = rgba(hl, 0.88);
      ctx.fillText(romaji.slice(0, 62), W / 2, ly + 22, W - 250);
      ly += 52;
    }
    if (translation) {
      ctx.font = '500 32px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      wrapText(ctx, translation, W - 260).slice(0, 2).forEach((tLine) => {
        ctx.fillText(tLine, W / 2, ly + 24);
        ly += 44;
      });
    }
    ctx.restore();

    // Track metadata footer
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 42px "Segoe UI", sans-serif';
    ctx.fillText(title || 'Unknown Track', W / 2, 1510, W - 240);
    ctx.fillStyle = 'rgba(255,255,255,0.64)';
    ctx.font = '500 32px "Segoe UI", sans-serif';
    ctx.fillText(artist || 'Unknown Artist', W / 2, 1568, W - 240);

    // Lyrixs brand mark
    ctx.fillStyle = rgba(hl, 0.78);
    ctx.font = '700 24px "Segoe UI", sans-serif';
    ctx.fillText('LYRIXS · LIVE DESKTOP LYRICS', W / 2, 1690);
    ctx.restore();

    return canvas.toDataURL('image/png');
  }

  global.LyrixsCardExporter = { generateLyricCard };
})(window);
