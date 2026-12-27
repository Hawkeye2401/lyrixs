(function (global) {
  const { rgba } = global.LyrixsPalette;

  const STYLE_CATALOG = [
    { id: 'silk', name: 'Silk', category: 'Kinetic type', description: 'Words softly snap into focus right where they stand like a cinema lens.' },
    { id: 'fisheye', name: 'Fisheye', category: 'Kinetic type', description: 'A centered stack of three words bulging forward through an optical lens.' },
    { id: 'wall', name: 'Wall', category: 'Kinetic type', description: 'Full-song rising wall where each word pops bold letter by letter.' },
    { id: 'ship', name: 'Ship', category: 'Kinetic type', description: 'Words land one by one on a luminous 3D wall drifting in space.' },
    { id: 'butter', name: 'Butter', category: 'Kinetic type', description: 'Short phrases gliding effortlessly past a sweeping ribbon of light.' },
    { id: 'slot-machine', name: 'Slot Machine', category: 'Kinetic type', description: 'Three words drop in like glowing reels beside a changing music glyph.' },
    { id: 'codestyle', name: 'Codestyle', category: 'Motion scenes', description: 'Lyrics typed out line by line as live code under a blinking cursor.' },
    { id: 'constellation', name: 'Constellation', category: 'Motion scenes', description: 'Each line traced across the night sky star by star.' },
    { id: 'branches', name: 'Branches', category: 'Motion scenes', description: 'A glowing line draws itself while each word lights a node along it.' },
    { id: 'magnetic-rose', name: 'Magnetic Rose', category: 'Magnetic', description: 'Hundreds of swaying dot petals that part gently around your cursor.' },
    { id: 'vinyl-record', name: 'Vinyl Record', category: 'Magnetic', description: 'Spinning dot-matrix record whose particles ripple near your mouse.' },
    { id: 'imessage', name: 'Native Messages', category: 'Native design', description: 'Clean floating chat bubbles arriving one lyric line at a time.' },
    { id: 'cyber-glitch', name: 'Cyber Glitch', category: 'Flashy FX', description: 'RGB chromatic split, VHS scanline slices, and jittering electric words.' },
    { id: 'neon-tube', name: 'Neon Sign', category: 'Flashy FX', description: 'Glowing wet-street neon tubes that buzz and ignite word by word.' },
    { id: 'chrome-slam', name: 'Chrome Slam', category: 'Flashy FX', description: 'Liquid-metallic giant words slamming toward the lens with shockwave rings.' },
    { id: 'highlighter', name: 'Marker Swipe', category: 'Flashy FX', description: 'Bold viral caption style with an animated neon marker wipe per word.' },
    { id: 'tunnel-3d', name: 'Letter Tunnel', category: 'Flashy FX', description: 'Endless 3D depth corridor flying straight through glowing lyric lines.' },
    { id: 'spotlight-sweep', name: 'Stage Beam', category: 'Flashy FX', description: 'Concert spotlight beam sweeping across bold stadium-lit lyrics.' },
    { id: 'matrix-rain', name: 'Matrix Pulse', category: 'Flashy FX', description: 'Falling digital glyph rain resolving into each crisp sung word.' },
    { id: 'wave-ribbon', name: 'Wave Ribbon', category: 'Flashy FX', description: 'Every character rides a flowing musical sine wave crest.' },
  ];

  const MOTIF_GLYPHS = ['✦', '◈', '♪', '◉', '✧', '♫', '⟡', '✶'];

  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - clamp01(t), 3); }
  function easeOutBack(t) {
    t = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function findTimeline(lyrics, posMs) {
    if (!lyrics || !Array.isArray(lyrics.lines) || lyrics.lines.length === 0) {
      return { lineIdx: -1, line: null, prevLine: null, nextLine: null, wordIdx: -1, wordProgress: 0, lineProgress: 0 };
    }
    const lines = lyrics.lines;
    let lineIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (posMs >= lines[i].startMs - 140) lineIdx = i;
      else break;
    }
    const line = lines[lineIdx];
    const prevLine = lineIdx > 0 ? lines[lineIdx - 1] : null;
    const nextLine = lineIdx < lines.length - 1 ? lines[lineIdx + 1] : null;

    let wordIdx = 0;
    let wordProgress = 0;
    if (line && line.words && line.words.length > 0) {
      for (let w = 0; w < line.words.length; w++) {
        if (posMs >= line.words[w].startMs - 40) wordIdx = w;
        else break;
      }
      const curW = line.words[wordIdx];
      wordProgress = clamp01((posMs - curW.startMs) / Math.max(80, curW.endMs - curW.startMs));
    }
    const lineProgress = line ? clamp01((posMs - line.startMs) / Math.max(200, line.endMs - line.startMs)) : 0;
    return { lineIdx, line, prevLine, nextLine, wordIdx, wordProgress, lineProgress };
  }

  function resolveColors(settings, palette) {
    const match = Boolean(settings.matchAlbumCover);
    return {
      text: settings.colors?.text || '#ffffff',
      highlight: match ? (palette?.highlight || settings.colors?.highlight || '#e6e8f0') : (settings.colors?.highlight || '#e6e8f0'),
      accent2: match ? (palette?.accent2 || '#9aa0b4') : '#9aa0b4',
      secondary: match ? (palette?.secondary || settings.colors?.secondary || '#9ea3b2') : (settings.colors?.secondary || '#9ea3b2'),
      font: `"${settings.fontFamily || 'Segoe UI Variable Display'}", "Segoe UI", system-ui, sans-serif`,
      scale: Math.max(0.5, Math.min(2.0, Number(settings.fontSizeScale || 1.0))),
    };
  }

  class LyricStage {
    constructor(canvasEl, options = {}) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d');
      this.isPreview = Boolean(options.isPreview);
      this.w = 0;
      this.h = 0;
      this.roseDots = this._buildRoseDots(options.isPreview ? 240 : 640);
      this.vinylDots = this._buildVinylDots(options.isPreview ? 240 : 680);
    }

    _buildRoseDots(count) {
      const dots = [];
      for (let i = 0; i < count; i++) {
        // Polar rose curve r = cos(k * theta) layered with concentric fill
        const layer = Math.random();
        const theta = Math.random() * Math.PI * 2;
        const k = 5;
        const petal = 0.42 + 0.58 * Math.abs(Math.cos((k * theta) / 2));
        const r = Math.sqrt(layer) * petal;
        dots.push({
          theta,
          r,
          ox: Math.cos(theta) * r,
          oy: Math.sin(theta) * r,
          dx: 0,
          dy: 0,
          size: Math.random() * 1.9 + 1.1,
          phase: Math.random() * Math.PI * 2,
          tone: r > 0.62 ? 'hl' : r > 0.35 ? 'mix' : 'core',
        });
      }
      return dots;
    }

    _buildVinylDots(count) {
      const dots = [];
      for (let i = 0; i < count; i++) {
        const ring = Math.floor(Math.random() * 14);
        const r = 0.24 + (ring / 14) * 0.72;
        const theta = Math.random() * Math.PI * 2;
        dots.push({
          theta,
          r,
          ring,
          dx: 0,
          dy: 0,
          size: r < 0.36 ? 1.8 : 1.15 + Math.random() * 0.85,
          phase: Math.random() * Math.PI * 2,
        });
      }
      return dots;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w !== this.w || h !== this.h) {
        this.w = w;
        this.h = h;
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return { w: this.w, h: this.h };
    }

    render({ styleId, lyrics, posMs, settings, palette, cursor, timeSec, statusLabel }) {
      const { w, h } = this.resize();
      const ctx = this.ctx;
      ctx.clearRect(0, 0, w, h);

      const c = resolveColors(settings || {}, palette);
      const tl = findTimeline(lyrics, posMs);

      if (!tl.line) {
        this._renderEmpty(ctx, w, h, c, statusLabel || 'Play a song on Spotify');
        return;
      }

      const baseSize = this.isPreview
        ? Math.max(13, Math.min(26, Math.min(w * 0.085, h * 0.19)))
        : Math.max(24, Math.min(82, Math.min(w * 0.052, h * 0.11))) * c.scale;

      ctx.save();
      switch (styleId) {
        case 'silk': this._drawSilk(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'fisheye': this._drawFisheye(ctx, w, h, baseSize, c, tl, posMs); break;
        case 'wall': this._drawWall(ctx, w, h, baseSize, c, lyrics, tl, posMs); break;
        case 'ship': this._drawShip(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'butter': this._drawButter(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'slot-machine': this._drawSlotMachine(ctx, w, h, baseSize, c, tl, posMs); break;
        case 'codestyle': this._drawCodestyle(ctx, w, h, baseSize, c, lyrics, tl, posMs, timeSec); break;
        case 'constellation': this._drawConstellation(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'branches': this._drawBranches(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'magnetic-rose': this._drawMagneticRose(ctx, w, h, baseSize, c, tl, posMs, timeSec, cursor); break;
        case 'vinyl-record': this._drawVinylRecord(ctx, w, h, baseSize, c, tl, posMs, timeSec, cursor); break;
        case 'imessage': this._drawMessages(ctx, w, h, baseSize, c, lyrics, tl, posMs); break;
        case 'cyber-glitch': this._drawCyberGlitch(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'neon-tube': this._drawNeonTube(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'chrome-slam': this._drawChromeSlam(ctx, w, h, baseSize, c, tl, posMs); break;
        case 'highlighter': this._drawHighlighter(ctx, w, h, baseSize, c, tl, posMs); break;
        case 'tunnel-3d': this._drawTunnel3D(ctx, w, h, baseSize, c, lyrics, tl, posMs, timeSec); break;
        case 'spotlight-sweep': this._drawSpotlightSweep(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'matrix-rain': this._drawMatrixRain(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        case 'wave-ribbon': this._drawWaveRibbon(ctx, w, h, baseSize, c, tl, posMs, timeSec); break;
        default: this._drawSilk(ctx, w, h, baseSize, c, tl, posMs, timeSec);
      }
      ctx.restore();
    }

    _renderEmpty(ctx, w, h, c, label) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `500 ${this.isPreview ? 13 : 24}px ${c.font}`;
      ctx.fillStyle = rgba(c.secondary, 0.72);
      ctx.fillText(label, w / 2, h / 2);
      ctx.restore();
    }

    _wrapWords(ctx, words, maxWidth, fontSize) {
      const lines = [];
      let cur = [];
      let curW = 0;
      const space = fontSize * 0.3;
      for (let i = 0; i < words.length; i++) {
        const wWidth = ctx.measureText(words[i].text).width;
        if (cur.length > 0 && curW + space + wWidth > maxWidth) {
          lines.push(cur);
          cur = [{ word: words[i], idx: i, w: wWidth }];
          curW = wWidth;
        } else {
          cur.push({ word: words[i], idx: i, w: wWidth });
          curW += (cur.length > 1 ? space : 0) + wWidth;
        }
      }
      if (cur.length) lines.push(cur);
      return lines;
    }

    // 1. SILK — optical lens focus word-by-word
    _drawSilk(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const fontSize = baseSize * 1.04;
      const maxW = w * 0.84;
      ctx.font = `700 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      // Faint previous / next context lines
      if (!this.isPreview && tl.prevLine) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = `500 ${fontSize * 0.42}px ${c.font}`;
        ctx.fillStyle = rgba(c.secondary, 0.24);
        ctx.fillText(tl.prevLine.text, w / 2, h * 0.28 + Math.sin(timeSec * 0.4) * 2);
        ctx.restore();
      }
      if (!this.isPreview && tl.nextLine) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = `500 ${fontSize * 0.42}px ${c.font}`;
        ctx.fillStyle = rgba(c.secondary, 0.18);
        ctx.fillText(tl.nextLine.text, w / 2, h * 0.76);
        ctx.restore();
      }

      const wrapped = this._wrapWords(ctx, tl.line.words, maxW, fontSize);
      const lineH = fontSize * 1.24;
      const totalH = wrapped.length * lineH;
      const startY = h / 2 - totalH / 2 + lineH / 2;
      const space = fontSize * 0.3;

      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;

        row.forEach(({ word, idx, w: wordW }) => {
          const isPast = posMs > word.endMs;
          const isActive = idx === tl.wordIdx && posMs >= word.startMs - 80;
          const enter = easeOutCubic((posMs - (word.startMs - 160)) / 360);
          const lift = isActive ? -fontSize * 0.08 * Math.sin(tl.wordProgress * Math.PI) : 0;

          ctx.save();
          if (isActive) {
            ctx.shadowColor = rgba(c.highlight, 0.72);
            ctx.shadowBlur = this.isPreview ? 14 : 36;
            ctx.fillStyle = c.highlight;
            ctx.globalAlpha = 0.85 + 0.15 * enter;
            ctx.translate(x + wordW / 2, y + lift);
            const s = 1 + 0.06 * Math.sin(tl.wordProgress * Math.PI);
            ctx.scale(s, s);
            ctx.fillText(word.text, -wordW / 2, 0);
          } else if (isPast) {
            ctx.shadowColor = rgba(c.text, 0.18);
            ctx.shadowBlur = this.isPreview ? 6 : 16;
            ctx.fillStyle = c.text;
            ctx.globalAlpha = 0.94;
            ctx.fillText(word.text, x, y);
          } else {
            ctx.filter = `blur(${this.isPreview ? 1.5 : 4.2}px)`;
            ctx.fillStyle = c.secondary;
            ctx.globalAlpha = 0.36;
            ctx.fillText(word.text, x, y + fontSize * 0.08);
          }
          ctx.restore();
          x += wordW + space;
        });
      });
    }

    // 2. FISHEYE — bulging optical 3-word stack
    _drawFisheye(ctx, w, h, baseSize, c, tl) {
      const words = tl.line.words;
      const centerIdx = Math.max(0, tl.wordIdx);
      const slots = [
        { idx: centerIdx - 1, dy: -1, scale: 0.66, alpha: 0.34, blur: 2.2 },
        { idx: centerIdx, dy: 0, scale: 1.48, alpha: 1.0, blur: 0 },
        { idx: centerIdx + 1, dy: 1, scale: 0.66, alpha: 0.3, blur: 2.6 },
      ];
      const gap = baseSize * (this.isPreview ? 1.05 : 1.32);

      // Subtle lens ring
      ctx.save();
      const rad = Math.min(w, h) * 0.4;
      const grad = ctx.createRadialGradient(w / 2, h / 2, rad * 0.2, w / 2, h / 2, rad);
      grad.addColorStop(0, rgba(c.highlight, 0.12));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      slots.forEach((slot) => {
        const word = words[slot.idx];
        if (!word) return;
        const pop = slot.dy === 0 ? 0.9 + 0.1 * easeOutBack(tl.wordProgress * 1.4) : 1;
        const fs = baseSize * slot.scale * pop;
        const y = h / 2 + slot.dy * gap;
        ctx.save();
        if (slot.blur > 0) ctx.filter = `blur(${this.isPreview ? slot.blur * 0.5 : slot.blur}px)`;
        ctx.font = `${slot.dy === 0 ? 900 : 600} ${fs}px ${c.font}`;
        if (slot.dy === 0) {
          ctx.shadowColor = rgba(c.highlight, 0.65);
          ctx.shadowBlur = this.isPreview ? 16 : 42;
          ctx.fillStyle = c.text;
          ctx.fillText(word.text.toUpperCase(), w / 2, y);
          // Accent underline bar
          const uw = Math.min(w * 0.55, ctx.measureText(word.text.toUpperCase()).width) * Math.max(0.15, tl.wordProgress);
          ctx.fillStyle = c.highlight;
          ctx.fillRect(w / 2 - uw / 2, y + fs * 0.56, uw, this.isPreview ? 2 : 4);
        } else {
          ctx.fillStyle = rgba(c.secondary, slot.alpha);
          ctx.fillText(word.text, w / 2, y);
        }
        ctx.restore();
      });
    }

    // 3. WALL — rising full-song lyric wall with letter-by-letter pop
    _drawWall(ctx, w, h, baseSize, c, lyrics, tl, posMs) {
      const fontSize = baseSize * (this.isPreview ? 0.72 : 0.76);
      const rowH = fontSize * 1.48;
      const lines = lyrics.lines;
      const smoothIdx = tl.lineIdx + easeOutCubic(Math.max(0, tl.lineProgress - 0.7) / 0.3) * 0.15;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const padX = this.isPreview ? 14 : Math.max(44, w * 0.08);
      const maxRange = this.isPreview ? 3 : 6;

      for (let i = Math.max(0, tl.lineIdx - maxRange); i <= Math.min(lines.length - 1, tl.lineIdx + maxRange); i++) {
        const line = lines[i];
        const y = h * 0.48 + (i - smoothIdx) * rowH;
        if (y < -rowH || y > h + rowH) continue;
        const dist = Math.abs(i - tl.lineIdx);
        const alpha = i === tl.lineIdx ? 1 : clamp01(0.55 - dist * 0.12);

        ctx.save();
        if (i !== tl.lineIdx) {
          ctx.font = `600 ${fontSize * (1 - Math.min(0.18, dist * 0.04))}px ${c.font}`;
          ctx.fillStyle = i < tl.lineIdx ? rgba(c.text, alpha * 0.5) : rgba(c.secondary, alpha * 0.55);
          ctx.fillText(line.text, padX, y, w - padX * 2);
        } else {
          ctx.font = `800 ${fontSize * 1.12}px ${c.font}`;
          let x = padX;
          const space = fontSize * 0.3;
          line.words.forEach((word, wIdx) => {
            const isPast = posMs > word.endMs;
            const isActive = wIdx === tl.wordIdx;
            const wordW = ctx.measureText(word.text).width;
            if (x + wordW > w - padX) return;
            if (isActive) {
              // Letter-by-letter sweep
              const chars = word.text.split('');
              let cx = x;
              chars.forEach((ch, ci) => {
                const charProg = clamp01((tl.wordProgress * chars.length - ci) * 1.4);
                ctx.save();
                ctx.fillStyle = charProg > 0.35 ? c.highlight : rgba(c.text, 0.72);
                ctx.shadowColor = rgba(c.highlight, charProg * 0.7);
                ctx.shadowBlur = charProg * (this.isPreview ? 10 : 28);
                const lift = -charProg * (this.isPreview ? 2 : 5);
                ctx.fillText(ch, cx, y + lift);
                ctx.restore();
                cx += ctx.measureText(ch).width;
              });
            } else {
              ctx.fillStyle = isPast ? c.text : rgba(c.secondary, 0.45);
              ctx.fillText(word.text, x, y);
            }
            x += wordW + space;
          });
        }
        ctx.restore();
      }
    }

    // 4. SHIP — drifting 3D perspective wall
    _drawShip(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const words = tl.line.words;
      const fontSize = baseSize * 1.1;
      const driftX = Math.sin(timeSec * 0.45) * (this.isPreview ? 8 : 26);
      const driftY = Math.cos(timeSec * 0.35) * (this.isPreview ? 5 : 16);

      // Subtle perspective grid lines
      ctx.save();
      ctx.strokeStyle = rgba(c.highlight, this.isPreview ? 0.08 : 0.06);
      ctx.lineWidth = 1;
      const horizonY = h * 0.62;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * (w * 0.08) + driftX * 0.4, horizonY);
        ctx.lineTo(w / 2 + i * (w * 0.28) - driftX, h);
        ctx.stroke();
      }
      ctx.restore();

      const visible = words.slice(Math.max(0, tl.wordIdx - 2), tl.wordIdx + 3);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      visible.forEach((word) => {
        const idx = words.indexOf(word);
        const rel = idx - tl.wordIdx;
        const enter = easeOutCubic((posMs - (word.startMs - 140)) / 340);
        const zScale = rel === 0 ? 1.05 + 0.12 * (1 - enter) : rel < 0 ? 0.72 + rel * 0.1 : 0.8 - rel * 0.12;
        const yOff = rel * (baseSize * (this.isPreview ? 0.9 : 1.05)) - (rel === 0 ? 0 : 0);
        const xOff = (rel % 2 === 0 ? -1 : 1) * rel * (this.isPreview ? 18 : 68) + driftX * (1 - Math.abs(rel) * 0.2);

        ctx.save();
        ctx.translate(w / 2 + xOff, h / 2 + yOff + driftY * 0.4);
        ctx.transform(1, -0.05, -0.11, 1, 0, 0); // subtle 3D slant
        ctx.scale(Math.max(0.3, zScale), Math.max(0.3, zScale));
        ctx.font = `${rel === 0 ? 800 : 600} ${fontSize}px ${c.font}`;
        if (rel === 0) {
          ctx.shadowColor = rgba(c.highlight, 0.75);
          ctx.shadowBlur = this.isPreview ? 16 : 42;
          ctx.fillStyle = c.highlight;
          ctx.globalAlpha = 0.85 + 0.15 * enter;
        } else if (rel < 0) {
          ctx.fillStyle = c.text;
          ctx.globalAlpha = clamp01(0.55 + rel * 0.18);
        } else {
          ctx.fillStyle = c.secondary;
          ctx.globalAlpha = clamp01(0.28 - rel * 0.08);
        }
        ctx.fillText(word.text, 0, 0);
        ctx.restore();
      });
    }

    // 5. BUTTER — silky gliding phrases with a sweeping light streak
    _drawButter(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const fontSize = baseSize * 1.12;
      const chunkStart = Math.floor(tl.wordIdx / 3) * 3;
      const chunk = tl.line.words.slice(chunkStart, chunkStart + 3);
      const phraseText = chunk.map((x) => x.text).join(' ');
      const slideX = (1 - easeOutCubic(tl.lineProgress * 3.5)) * (this.isPreview ? 28 : 90) - tl.lineProgress * (this.isPreview ? 10 : 32);

      // Sweeping ambient light beam
      const beamX = ((timeSec * 0.35) % 1.4 - 0.2) * w;
      const beam = ctx.createLinearGradient(beamX - w * 0.25, 0, beamX + w * 0.25, 0);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, rgba(c.highlight, 0.14));
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, h * 0.28, w, h * 0.44);

      ctx.save();
      ctx.font = `600 italic ${fontSize}px ${c.font}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const totalW = ctx.measureText(phraseText).width;
      let x = w / 2 - totalW / 2 + slideX;
      const space = ctx.measureText(' ').width;

      chunk.forEach((word) => {
        const isActive = tl.line.words.indexOf(word) === tl.wordIdx;
        const isPast = posMs > word.endMs;
        ctx.save();
        if (isActive) {
          ctx.fillStyle = c.highlight;
          ctx.shadowColor = rgba(c.highlight, 0.65);
          ctx.shadowBlur = this.isPreview ? 12 : 34;
        } else {
          ctx.fillStyle = isPast ? c.text : rgba(c.secondary, 0.42);
        }
        ctx.fillText(word.text, x, h / 2);
        ctx.restore();
        x += ctx.measureText(word.text).width + space;
      });
      ctx.restore();
    }

    // 6. SLOT MACHINE — three word reels beside a changing icon glyph
    _drawSlotMachine(ctx, w, h, baseSize, c, tl) {
      const fontSize = baseSize * (this.isPreview ? 0.92 : 0.95);
      const reelH = fontSize * 1.48;
      const boxW = Math.min(w * 0.78, this.isPreview ? w * 0.88 : 880);
      const boxH = reelH * 2.5;
      const bx = w / 2 - boxW / 2;
      const by = h / 2 - boxH / 2;

      // Frosted reel frame
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.strokeStyle = rgba(c.highlight, 0.28);
      ctx.lineWidth = this.isPreview ? 1 : 1.5;
      this._roundRect(ctx, bx, by, boxW, boxH, this.isPreview ? 12 : 24);
      ctx.fill();
      ctx.stroke();

      // Active slot highlight strip
      ctx.fillStyle = rgba(c.highlight, 0.14);
      ctx.fillRect(bx + 1, h / 2 - reelH * 0.46, boxW - 2, reelH * 0.92);

      // Left icon glyph
      const glyph = MOTIF_GLYPHS[(tl.lineIdx + tl.wordIdx) % MOTIF_GLYPHS.length];
      ctx.font = `700 ${fontSize * 1.05}px ${c.font}`;
      ctx.fillStyle = c.highlight;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, bx + boxW * 0.14, h / 2);

      // Vertical divider
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(bx + boxW * 0.25, by + 10);
      ctx.lineTo(bx + boxW * 0.25, by + boxH - 10);
      ctx.stroke();

      // Clip to reel box
      ctx.beginPath();
      this._roundRect(ctx, bx + boxW * 0.27, by, boxW * 0.7, boxH, 8);
      ctx.clip();

      const spinEase = easeOutBack(Math.min(1, tl.wordProgress * 2.2));
      const dropY = (1 - spinEase) * (-reelH * 0.55);
      const words = tl.line.words;
      const centerX = bx + boxW * 0.6;
      ctx.textAlign = 'center';

      [-1, 0, 1].forEach((offset) => {
        const wObj = words[tl.wordIdx + offset];
        if (!wObj) return;
        const y = h / 2 + offset * reelH * 0.85 + dropY;
        ctx.font = `${offset === 0 ? 800 : 500} ${offset === 0 ? fontSize * 1.05 : fontSize * 0.68}px ${c.font}`;
        ctx.fillStyle = offset === 0 ? c.text : rgba(c.secondary, 0.35);
        ctx.fillText(wObj.text, centerX, y);
      });
      ctx.restore();
    }

    // 7. CODESTYLE — typed code with syntax colors & blinking coral cursor
    _drawCodestyle(ctx, w, h, baseSize, c, lyrics, tl, posMs, timeSec) {
      const mono = '"Cascadia Code", "Consolas", "Courier New", monospace';
      const fontSize = Math.max(this.isPreview ? 9 : 18, baseSize * (this.isPreview ? 0.52 : 0.44));
      const lineH = fontSize * 1.72;
      const padX = this.isPreview ? 12 : Math.max(36, w * 0.08);
      const cardW = Math.min(w - padX * 2, this.isPreview ? w - 16 : 960);
      const cardH = Math.min(h - 24, lineH * (this.isPreview ? 4.4 : 7.2));
      const cx = (w - cardW) / 2;
      const cy = (h - cardH) / 2;

      ctx.save();
      ctx.fillStyle = 'rgba(12, 12, 18, 0.86)';
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      this._roundRect(ctx, cx, cy, cardW, cardH, this.isPreview ? 8 : 16);
      ctx.fill();
      ctx.stroke();

      // Window traffic dots
      const dotY = cy + (this.isPreview ? 9 : 18);
      const dotR = this.isPreview ? 2.2 : 4.6;
      ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
        ctx.beginPath();
        ctx.arc(cx + (this.isPreview ? 10 : 22) + i * (this.isPreview ? 8 : 15), dotY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      });

      // Header filename
      if (!this.isPreview) {
        ctx.font = `500 ${Math.max(11, fontSize * 0.6)}px ${mono}`;
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('live_lyrics.lyrixs', w / 2, dotY);
      }

      const startY = cy + (this.isPreview ? 24 : 52);
      const visibleCount = this.isPreview ? 2 : 5;
      const firstIdx = Math.max(0, tl.lineIdx - (visibleCount - 1));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `500 ${fontSize}px ${mono}`;

      for (let i = firstIdx; i <= tl.lineIdx; i++) {
        const line = lyrics.lines[i];
        const row = i - firstIdx;
        const y = startY + row * lineH;
        if (y > cy + cardH - fontSize * 0.8) break;

        // Line number
        const numX = cx + (this.isPreview ? 8 : 24);
        ctx.fillStyle = i === tl.lineIdx ? c.highlight : 'rgba(255,255,255,0.25)';
        ctx.fillText(String(i + 1).padStart(2, '0'), numX, y);

        let tx = numX + (this.isPreview ? 20 : 48);
        const maxTx = cx + cardW - (this.isPreview ? 10 : 28);

        if (i < tl.lineIdx) {
          ctx.fillStyle = 'rgba(220,224,235,0.52)';
          ctx.fillText(`"${line.text}"`, tx, y, maxTx - tx);
        } else {
          // Typing effect synced word-by-word
          let built = '';
          for (const word of line.words) {
            if (posMs < word.startMs) break;
            const wp = clamp01((posMs - word.startMs) / Math.max(80, word.endMs - word.startMs));
            const count = Math.max(1, Math.ceil(word.text.length * wp));
            built += (built ? ' ' : '') + word.text.slice(0, count);
          }

          ctx.fillStyle = c.accent2;
          const kw = 'say ';
          ctx.fillText(kw, tx, y);
          tx += ctx.measureText(kw).width;

          ctx.fillStyle = c.text;
          const quote = `"${built}"`;
          ctx.fillText(quote, tx, y, maxTx - tx - 14);
          const curX = Math.min(maxTx - 8, tx + ctx.measureText(quote).width + 3);

          // Blinking coral cursor
          if (Math.sin(timeSec * 8) > -0.25) {
            ctx.fillStyle = c.highlight;
            ctx.fillRect(curX, y - fontSize * 0.55, this.isPreview ? 2.5 : 8, fontSize * 1.15);
          }
        }
      }
      ctx.restore();
    }

    // 8. CONSTELLATION — star-by-star connected lyric sky
    _drawConstellation(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const words = tl.line.words;
      const n = Math.max(1, words.length);
      const padX = w * 0.12;
      const spanX = w - padX * 2;
      const nodes = words.map((word, i) => {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const seed = Math.sin((tl.lineIdx + 1) * 13.7 + i * 2.91);
        return {
          word,
          idx: i,
          x: padX + t * spanX,
          y: h * 0.5 + seed * (h * (this.isPreview ? 0.18 : 0.2)),
        };
      });

      // Connecting constellation lines
      ctx.save();
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        const lit = posMs >= a.word.startMs;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = lit ? rgba(c.highlight, 0.72) : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = lit ? (this.isPreview ? 1.2 : 2) : 1;
        ctx.stroke();
      }

      const fontSize = Math.max(this.isPreview ? 9 : 20, baseSize * (this.isPreview ? 0.52 : 0.44));
      nodes.forEach((nd) => {
        const active = nd.idx === tl.wordIdx;
        const past = posMs > nd.word.endMs;
        const pulse = active ? 1 + Math.sin(timeSec * 10) * 0.25 : 1;
        const r = (active ? (this.isPreview ? 4 : 8) : (past ? (this.isPreview ? 2.6 : 5) : (this.isPreview ? 1.8 : 3.5))) * pulse;

        if (active || past) {
          ctx.shadowColor = active ? c.highlight : c.text;
          ctx.shadowBlur = active ? 22 : 10;
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.beginPath();
        ctx.arc(nd.x, nd.y, r, 0, Math.PI * 2);
        ctx.fillStyle = active ? c.highlight : past ? c.text : 'rgba(255,255,255,0.28)';
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.font = `${active ? 800 : 500} ${active ? fontSize * 1.18 : fontSize}px ${c.font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = nd.idx % 2 === 0 ? 'bottom' : 'top';
        const ly = nd.y + (nd.idx % 2 === 0 ? -(this.isPreview ? 7 : 16) : (this.isPreview ? 7 : 16));
        ctx.fillStyle = active ? c.highlight : past ? c.text : rgba(c.secondary, 0.36);
        ctx.fillText(nd.word.text, nd.x, ly);
      });
      ctx.restore();
    }

    // 9. BRANCHES — glowing organic timeline branch lighting nodes
    _drawBranches(ctx, w, h, baseSize, c, tl, posMs) {
      const words = tl.line.words;
      const n = Math.max(1, words.length);
      const startX = w * 0.09;
      const endX = w * 0.91;
      const midY = h * 0.52;
      const progressX = startX + (endX - startX) * easeOutCubic(tl.lineProgress);

      ctx.save();
      // Base track
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = this.isPreview ? 1.5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(startX, midY);
      ctx.lineTo(endX, midY);
      ctx.stroke();

      // Active glowing stem
      ctx.strokeStyle = c.highlight;
      ctx.shadowColor = c.highlight;
      ctx.shadowBlur = this.isPreview ? 8 : 18;
      ctx.beginPath();
      ctx.moveTo(startX, midY);
      ctx.lineTo(progressX, midY);
      ctx.stroke();
      ctx.shadowBlur = 0;

      const fontSize = Math.max(this.isPreview ? 8.5 : 19, baseSize * (this.isPreview ? 0.5 : 0.42));
      words.forEach((word, i) => {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const nx = startX + (endX - startX) * t;
        const up = i % 2 === 0 ? -1 : 1;
        const stemLen = this.isPreview ? 16 : 56;
        const ny = midY + up * stemLen;
        const active = i === tl.wordIdx;
        const lit = posMs >= word.startMs;

        ctx.strokeStyle = lit ? c.highlight : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = active ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(nx, midY);
        ctx.quadraticCurveTo(nx, midY + up * stemLen * 0.45, nx, ny);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(nx, midY, active ? (this.isPreview ? 3.5 : 6.5) : 3, 0, Math.PI * 2);
        ctx.fillStyle = active ? c.highlight : lit ? c.text : 'rgba(255,255,255,0.28)';
        ctx.fill();

        ctx.font = `${active ? 800 : 500} ${active ? fontSize * 1.15 : fontSize}px ${c.font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = up < 0 ? 'bottom' : 'top';
        ctx.fillStyle = active ? c.highlight : lit ? c.text : rgba(c.secondary, 0.36);
        ctx.fillText(word.text, nx, ny + up * (this.isPreview ? 4 : 10));
      });
      ctx.restore();
    }

    // 10. MAGNETIC ROSE — swaying dot-matrix rose that parts around cursor
    _drawMagneticRose(ctx, w, h, baseSize, c, tl, posMs, timeSec, cursor) {
      const cx = w / 2;
      const cy = h * 0.48;
      const radius = Math.min(w, h) * (this.isPreview ? 0.38 : 0.36);
      const sway = Math.sin(timeSec * 0.7) * 0.08;
      const cosS = Math.cos(sway);
      const sinS = Math.sin(sway);
      const repulseR = this.isPreview ? 34 : 115;

      // Stem
      ctx.save();
      ctx.strokeStyle = rgba('#34d399', 0.35);
      ctx.lineWidth = this.isPreview ? 1.4 : 2.8;
      ctx.beginPath();
      ctx.moveTo(cx, cy + radius * 0.4);
      ctx.quadraticCurveTo(cx + Math.sin(timeSec * 0.9) * 14, h * 0.8, cx, h + 10);
      ctx.stroke();

      // Particle dots
      for (const d of this.roseDots) {
        const bx = (d.ox * cosS - d.oy * sinS) * radius;
        const by = (d.ox * sinS + d.oy * cosS) * radius;
        const px = cx + bx + d.dx;
        const py = cy + by + d.dy;

        let tx = 0, ty = 0;
        if (cursor && cursor.inside) {
          const distX = px - cursor.x;
          const distY = py - cursor.y;
          const dist = Math.hypot(distX, distY);
          if (dist < repulseR && dist > 0.1) {
            const force = (1 - dist / repulseR) * (this.isPreview ? 16 : 48);
            tx = (distX / dist) * force;
            ty = (distY / dist) * force;
          }
        }
        d.dx += (tx - d.dx) * 0.14;
        d.dy += (ty - d.dy) * 0.14;

        const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 2 + d.phase);
        ctx.fillStyle = d.tone === 'hl'
          ? rgba(c.highlight, 0.52 * twinkle + 0.25)
          : d.tone === 'mix'
            ? rgba(c.accent2, 0.36 * twinkle + 0.15)
            : rgba('#ffd6e0', 0.6 * twinkle);
        ctx.beginPath();
        ctx.arc(cx + bx + d.dx, cy + by + d.dy, this.isPreview ? d.size * 0.65 : d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Crisp floating lyric overlay right across the rose
      this._drawCrispCenterLine(ctx, w, h, baseSize * 0.88, c, tl, posMs);
    }

    // 11. VINYL RECORD — spinning particle vinyl reacting to cursor
    _drawVinylRecord(ctx, w, h, baseSize, c, tl, posMs, timeSec, cursor) {
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * (this.isPreview ? 0.42 : 0.4);
      const angle = timeSec * 0.55;
      const repulseR = this.isPreview ? 32 : 110;

      ctx.save();
      for (const d of this.vinylDots) {
        const a = d.theta + angle;
        const bx = Math.cos(a) * d.r * radius;
        const by = Math.sin(a) * d.r * radius;
        const px = cx + bx + d.dx;
        const py = cy + by + d.dy;

        let tx = 0, ty = 0;
        if (cursor && cursor.inside) {
          const distX = px - cursor.x;
          const distY = py - cursor.y;
          const dist = Math.hypot(distX, distY);
          if (dist < repulseR && dist > 0.1) {
            const force = (1 - dist / repulseR) * (this.isPreview ? 14 : 42);
            tx = (distX / dist) * force;
            ty = (distY / dist) * force;
          }
        }
        d.dx += (tx - d.dx) * 0.14;
        d.dy += (ty - d.dy) * 0.14;

        const isLabel = d.r < 0.36;
        ctx.fillStyle = isLabel
          ? rgba(c.highlight, 0.82)
          : rgba(d.ring % 3 === 0 ? c.text : c.secondary, 0.3 + (Math.sin(a * 2) * 0.15 + 0.15));
        ctx.beginPath();
        ctx.arc(cx + bx + d.dx, cy + by + d.dy, this.isPreview ? d.size * 0.65 : d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      this._drawCrispCenterLine(ctx, w, h, baseSize * 0.88, c, tl, posMs);
    }

    _drawCrispCenterLine(ctx, w, h, fontSize, c, tl, posMs) {
      ctx.save();
      ctx.font = `800 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const wrapped = this._wrapWords(ctx, tl.line.words, w * 0.82, fontSize);
      const lineH = fontSize * 1.22;
      const startY = h / 2 - (wrapped.length * lineH) / 2 + lineH / 2;
      const space = fontSize * 0.28;

      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;
        row.forEach(({ word, idx, w: wordW }) => {
          const isActive = idx === tl.wordIdx;
          const isPast = posMs > word.endMs;
          ctx.shadowColor = isActive ? rgba(c.highlight, 0.85) : 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = isActive ? 26 : 16;
          ctx.fillStyle = isActive ? c.highlight : isPast ? '#ffffff' : 'rgba(255,255,255,0.48)';
          ctx.fillText(word.text, x, y);
          x += wordW + space;
        });
      });
      ctx.restore();
    }

    // 12. NATIVE MESSAGES — iMessage-style floating bubbles
    _drawMessages(ctx, w, h, baseSize, c, lyrics, tl, posMs) {
      const fontSize = Math.max(this.isPreview ? 9 : 19, baseSize * (this.isPreview ? 0.56 : 0.45));
      const bubblePadX = this.isPreview ? 10 : 22;
      const bubblePadY = this.isPreview ? 6 : 14;
      const maxBubbleW = Math.min(w * 0.72, this.isPreview ? w * 0.84 : 620);
      const boxX = this.isPreview ? 10 : Math.max(36, w * 0.14);
      const rightEdge = w - boxX;
      const count = this.isPreview ? 2 : 4;
      const firstIdx = Math.max(0, tl.lineIdx - (count - 1));

      ctx.save();
      ctx.font = `500 ${fontSize}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';

      let yBottom = h * (this.isPreview ? 0.84 : 0.76);
      for (let i = tl.lineIdx; i >= firstIdx; i--) {
        const line = lyrics.lines[i];
        const isCurrent = i === tl.lineIdx;
        const isSent = i % 2 === 0;
        const revealText = isCurrent
          ? line.words.filter((wd) => posMs >= wd.startMs - 80).map((wd) => wd.text).join(' ') || line.words[0]?.text || ''
          : line.text;

        const textW = Math.min(maxBubbleW - bubblePadX * 2, ctx.measureText(revealText).width);
        const bw = Math.max(fontSize * 2.2, textW + bubblePadX * 2);
        const bh = fontSize + bubblePadY * 2;
        const bx = isSent ? rightEdge - bw : boxX;
        const pop = isCurrent ? easeOutBack(Math.min(1, (posMs - line.startMs + 120) / 360)) : 1;
        const by = yBottom - bh;

        ctx.save();
        ctx.globalAlpha = isCurrent ? 1 : clamp01(0.76 - (tl.lineIdx - i) * 0.2);
        ctx.translate(isSent ? bx + bw : bx, by + bh);
        ctx.scale(0.88 + 0.12 * pop, 0.88 + 0.12 * pop);
        ctx.translate(isSent ? -(bx + bw) : -bx, -(by + bh));

        ctx.fillStyle = isSent ? '#0A84FF' : '#262629';
        ctx.shadowColor = isCurrent && isSent ? 'rgba(10,132,255,0.38)' : 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = isCurrent ? 22 : 10;
        this._roundRect(ctx, bx, by, bw, bh, bh * 0.48);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(revealText, bx + bubblePadX, by + bh / 2, maxBubbleW - bubblePadX * 2);
        ctx.restore();

        yBottom = by - (this.isPreview ? 6 : 14);
        if (yBottom < 12) break;
      }
      ctx.restore();
    }

    // 13. CYBER GLITCH — RGB chromatic aberration split + VHS scanlines + active jitter
    _drawCyberGlitch(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const word = tl.line.words[tl.wordIdx] || { text: tl.line.text };
      const label = word.text.toUpperCase();
      const fs = baseSize * (this.isPreview ? 1.35 : 1.48);
      const jitter = Math.sin(timeSec * 42) > 0.45 ? Math.sin(timeSec * 97) * (this.isPreview ? 4 : 11) : 0;
      const split = (this.isPreview ? 3 : 8) * (0.4 + 0.6 * (1 - tl.wordProgress));

      // Subtle VHS scanlines
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      const step = this.isPreview ? 5 : 8;
      for (let y = (Math.floor(timeSec * 40) % step); y < h; y += step) {
        ctx.fillRect(0, y, w, 1);
      }

      // Glitch slice bar
      if (Math.sin(timeSec * 19) > 0.25) {
        const sy = h * (0.3 + (Math.sin(timeSec * 31) * 0.5 + 0.5) * 0.4);
        ctx.fillStyle = rgba(c.highlight, 0.16);
        ctx.fillRect(0, sy, w, this.isPreview ? 3 : 7);
      }

      ctx.font = `900 ${fs}px ${c.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Context line above
      if (!this.isPreview && tl.line.text) {
        ctx.save();
        ctx.font = `600 ${baseSize * 0.34}px "Cascadia Code", monospace`;
        ctx.fillStyle = rgba(c.secondary, 0.48);
        ctx.fillText(`// ${tl.line.text}`, w / 2, h * 0.31);
        ctx.restore();
      }

      // Cyan / Red RGB ghost layers
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = 'rgba(0, 240, 255, 0.78)';
      ctx.fillText(label, w / 2 - split + jitter, h / 2 - 1);
      ctx.fillStyle = 'rgba(255, 42, 120, 0.82)';
      ctx.fillText(label, w / 2 + split - jitter * 0.6, h / 2 + 1);

      // Sharp white foreground
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, w / 2 + jitter * 0.3, h / 2);
      ctx.restore();
    }

    // 14. NEON SIGN — glowing wet-street flickering neon tube outlines
    _drawNeonTube(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const fontSize = baseSize * 1.05;
      ctx.font = `800 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const wrapped = this._wrapWords(ctx, tl.line.words, w * 0.84, fontSize);
      const lineH = fontSize * 1.24;
      const startY = h / 2 - (wrapped.length * lineH) / 2 + lineH / 2;
      const space = fontSize * 0.3;
      const flicker = Math.sin(timeSec * 37) > -0.78 ? 1 : 0.42;

      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;

        row.forEach(({ word, idx, w: wordW }) => {
          const isActive = idx === tl.wordIdx;
          const isPast = posMs > word.endMs;
          ctx.save();
          if (isActive) {
            ctx.lineWidth = this.isPreview ? 4 : 9;
            ctx.strokeStyle = rgba(c.highlight, 0.28 * flicker);
            ctx.strokeText(word.text, x, y);
            ctx.lineWidth = this.isPreview ? 2 : 4;
            ctx.strokeStyle = rgba(c.highlight, 0.85 * flicker);
            ctx.strokeText(word.text, x, y);
            ctx.fillStyle = flicker > 0.7 ? '#ffffff' : rgba(c.highlight, 0.7);
            ctx.fillText(word.text, x, y);
          } else if (isPast) {
            ctx.lineWidth = this.isPreview ? 1.4 : 2.5;
            ctx.strokeStyle = rgba(c.highlight, 0.65);
            ctx.strokeText(word.text, x, y);
            ctx.fillStyle = rgba('#ffffff', 0.92);
            ctx.fillText(word.text, x, y);
          } else {
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = rgba(c.secondary, 0.34);
            ctx.strokeText(word.text, x, y);
          }
          ctx.restore();
          x += wordW + space;
        });
      });
    }

    // 15. CHROME SLAM — metallic gradient giant words slamming in with shockwave rings
    _drawChromeSlam(ctx, w, h, baseSize, c, tl) {
      const word = tl.line.words[tl.wordIdx] || { text: tl.line.text };
      const p = easeOutCubic(Math.min(1, tl.wordProgress * 2.2));
      const scale = 1.55 - 0.55 * p;
      const fs = baseSize * (this.isPreview ? 1.25 : 1.42);

      // Expanding shockwave ring
      ctx.save();
      const ringR = (this.isPreview ? 22 : 68) + tl.wordProgress * (this.isPreview ? 75 : 270);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(c.highlight, (1 - tl.wordProgress) * 0.58);
      ctx.lineWidth = (this.isPreview ? 2 : 5) * (1 - tl.wordProgress * 0.7);
      ctx.stroke();

      // Secondary inner ring
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, ringR * 0.68, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(c.accent2, (1 - tl.wordProgress) * 0.36);
      ctx.lineWidth = this.isPreview ? 1 : 2.5;
      ctx.stroke();

      ctx.translate(w / 2, h / 2);
      ctx.scale(scale, scale);
      ctx.font = `900 ${fs}px ${c.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Liquid chrome metallic gradient
      const met = ctx.createLinearGradient(0, -fs * 0.55, 0, fs * 0.55);
      met.addColorStop(0.0, '#ffffff');
      met.addColorStop(0.32, c.highlight);
      met.addColorStop(0.52, '#ffffff');
      met.addColorStop(0.75, c.accent2);
      met.addColorStop(1.0, '#d4d8e8');

      ctx.fillStyle = met;
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = this.isPreview ? 1.5 : 4;
      ctx.strokeText(word.text.toUpperCase(), 0, 0);
      ctx.fillText(word.text.toUpperCase(), 0, 0);
      ctx.restore();
    }

    // 16. MARKER SWIPE — viral TikTok/Reels bold caption with animated highlighter pill wipe
    _drawHighlighter(ctx, w, h, baseSize, c, tl, posMs) {
      const fontSize = baseSize * 0.98;
      ctx.font = `800 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const wrapped = this._wrapWords(ctx, tl.line.words, w * 0.82, fontSize);
      const lineH = fontSize * 1.38;
      const startY = h / 2 - (wrapped.length * lineH) / 2 + lineH / 2;
      const space = fontSize * 0.32;

      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;

        row.forEach(({ word, idx, w: wordW }) => {
          const isActive = idx === tl.wordIdx;
          const isPast = posMs > word.endMs;
          ctx.save();
          if (isActive) {
            const wipe = easeOutCubic(Math.min(1, tl.wordProgress * 2.4));
            const padX = this.isPreview ? 4 : 12;
            const padY = this.isPreview ? 3 : 9;
            ctx.translate(x + wordW / 2, y);
            ctx.rotate(-0.025);
            ctx.fillStyle = c.highlight;
            this._roundRect(ctx, -wordW / 2 - padX, -fontSize * 0.5 - padY * 0.3, (wordW + padX * 2) * wipe, fontSize + padY * 0.6, this.isPreview ? 5 : 12);
            ctx.fill();
            ctx.fillStyle = '#07070c';
            ctx.fillText(word.text, -wordW / 2, 0);
          } else {
            ctx.fillStyle = isPast ? '#ffffff' : rgba(c.secondary, 0.42);
            ctx.fillText(word.text, x, y);
          }
          ctx.restore();
          x += wordW + space;
        });
      });
    }

    // 17. LETTER TUNNEL — infinite 3D perspective zoom corridor
    _drawTunnel3D(ctx, w, h, baseSize, c, lyrics, tl) {
      const cx = w / 2, cy = h / 2;
      const lines = lyrics.lines;
      const layers = this.isPreview ? 4 : 6;

      // Radial speedlines
      ctx.save();
      ctx.strokeStyle = rgba(c.highlight, 0.14);
      ctx.lineWidth = 1;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
        ctx.lineTo(cx + Math.cos(a) * w * 0.7, cy + Math.sin(a) * h * 0.7);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let k = layers - 1; k >= 0; k--) {
        const idx = tl.lineIdx + k;
        if (idx >= lines.length) continue;
        const depth = Math.max(0.05, k - tl.lineProgress * 0.85);
        const scale = 1 / (1 + depth * 0.62);
        const alpha = k === 0 ? 1 : clamp01(0.72 / (1 + depth * 0.95));
        const fs = baseSize * 1.12 * scale;
        const y = cy + (k === 0 ? 0 : Math.sin(depth * 1.1) * (this.isPreview ? 18 : 54) * scale);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `${k === 0 ? 900 : 600} ${fs}px ${c.font}`;
        ctx.fillStyle = k === 0 ? c.highlight : rgba('#ffffff', 0.85);
        ctx.fillText(lines[idx].text, cx, y, w * 0.9);
        ctx.restore();
      }
      ctx.restore();
    }

    // 18. STAGE BEAM — volumetric concert spotlight sweeping across bold typography
    _drawSpotlightSweep(ctx, w, h, baseSize, c, tl, posMs) {
      const fontSize = baseSize * 1.04;
      ctx.font = `800 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const wrapped = this._wrapWords(ctx, tl.line.words, w * 0.84, fontSize);
      const lineH = fontSize * 1.24;
      const startY = h / 2 - (wrapped.length * lineH) / 2 + lineH / 2;
      const space = fontSize * 0.3;

      // Compute active word center X for the beam target
      let targetX = w / 2;
      let targetY = h / 2;
      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;
        row.forEach(({ idx, w: wordW }) => {
          if (idx === tl.wordIdx) { targetX = x + wordW / 2; targetY = y; }
          x += wordW + space;
        });
      });

      // Volumetric spotlight cone from ceiling
      ctx.save();
      const spread = this.isPreview ? 60 : 190;
      const beam = ctx.createLinearGradient(targetX, 0, targetX, targetY + 120);
      beam.addColorStop(0, rgba(c.highlight, 0.36));
      beam.addColorStop(0.7, rgba(c.highlight, 0.14));
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(w / 2 - (this.isPreview ? 8 : 26), 0);
      ctx.lineTo(w / 2 + (this.isPreview ? 8 : 26), 0);
      ctx.lineTo(targetX + spread, h);
      ctx.lineTo(targetX - spread, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      wrapped.forEach((row, rIdx) => {
        const rowW = row.reduce((s, it) => s + it.w, 0) + space * (row.length - 1);
        let x = w / 2 - rowW / 2;
        const y = startY + rIdx * lineH;
        row.forEach(({ word, idx, w: wordW }) => {
          const isActive = idx === tl.wordIdx;
          const isPast = posMs > word.endMs;
          ctx.fillStyle = isActive ? '#ffffff' : isPast ? rgba(c.highlight, 0.65) : 'rgba(255,255,255,0.16)';
          ctx.fillText(word.text, x, y);
          x += wordW + space;
        });
      });
    }

    // 19. MATRIX PULSE — falling digital glyph rain decoding into sung lyrics
    _drawMatrixRain(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const mono = '"Cascadia Code", "Consolas", monospace';
      const cols = this.isPreview ? 18 : 34;
      const colW = w / cols;
      const glyphs = '01アイウエオカキクケコ★◆♪♫';

      ctx.save();
      ctx.font = `600 ${this.isPreview ? 9 : 14}px ${mono}`;
      ctx.textAlign = 'center';
      for (let i = 0; i < cols; i++) {
        const speed = 26 + ((i * 17) % 34);
        const yHead = (timeSec * speed + i * 47) % (h + 90);
        for (let r = 0; r < 5; r++) {
          const ch = glyphs[(Math.floor(timeSec * 8) + i * 3 + r) % glyphs.length];
          ctx.fillStyle = r === 0 ? rgba('#ffffff', 0.42) : rgba(c.highlight, Math.max(0.05, 0.28 - r * 0.05));
          ctx.fillText(ch, i * colW + colW / 2, yHead - r * (this.isPreview ? 12 : 18));
        }
      }

      // Decoded foreground lyric line
      const fs = baseSize * 0.92;
      ctx.font = `800 ${fs}px ${mono}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const built = tl.line.words.map((wd, idx) => {
        if (posMs > wd.endMs) return wd.text;
        if (idx === tl.wordIdx) {
          const keep = Math.ceil(wd.text.length * tl.wordProgress);
          let scrambled = '';
          for (let j = keep; j < wd.text.length; j++) {
            scrambled += glyphs[(Math.floor(timeSec * 18) + j * 5) % 10];
          }
          return wd.text.slice(0, keep) + scrambled;
        }
        return wd.text.replace(/\S/g, '·');
      }).join(' ');

      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.fillText(built, w / 2 + 2, h / 2 + 2, w * 0.9);
      ctx.fillStyle = c.highlight;
      ctx.fillText(built, w / 2, h / 2, w * 0.9);
      ctx.restore();
    }

    // 20. WAVE RIBBON — every letter rides a flowing musical sine wave crest
    _drawWaveRibbon(ctx, w, h, baseSize, c, tl, posMs, timeSec) {
      const fontSize = baseSize * 0.96;
      ctx.save();
      ctx.font = `800 ${fontSize}px ${c.font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      const text = tl.line.text;
      const chars = text.split('');
      const charWidths = chars.map((ch) => ctx.measureText(ch).width);
      const totalW = Math.min(w * 0.9, charWidths.reduce((a, b) => a + b, 0));
      const scaleX = totalW / Math.max(1, charWidths.reduce((a, b) => a + b, 0));

      let x = w / 2 - totalW / 2;
      const activePos = tl.lineProgress * chars.length;

      // Underlying flowing ribbon line
      ctx.strokeStyle = rgba(c.highlight, 0.25);
      ctx.lineWidth = this.isPreview ? 2 : 3.5;
      ctx.beginPath();
      for (let px = 0; px <= w; px += 12) {
        const wy = h / 2 + Math.sin(px * 0.012 - timeSec * 3.4) * (this.isPreview ? 14 : 38);
        if (px === 0) ctx.moveTo(px, wy);
        else ctx.lineTo(px, wy);
      }
      ctx.stroke();

      chars.forEach((ch, idx) => {
        const cw = charWidths[idx] * scaleX;
        const dist = Math.abs(idx - activePos);
        const lit = dist < 4.5;
        const wy = h / 2 + Math.sin((x + cw / 2) * 0.012 - timeSec * 3.4) * (this.isPreview ? 14 : 38);
        const lift = lit ? -(1 - dist / 4.5) * (this.isPreview ? 8 : 22) : 0;

        ctx.fillStyle = idx < activePos
          ? (lit ? c.highlight : '#ffffff')
          : rgba(c.secondary, 0.34);
        ctx.fillText(ch, x + cw / 2, wy + lift);
        x += cw;
      });
      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }
  }

  global.LyrixsStyles = {
    STYLE_CATALOG,
    LyricStage,
    findTimeline,
  };
})(window);
