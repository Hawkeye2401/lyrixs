(function (global) {
  const { rgba } = global.LyrixsPalette;

  // Cute minimal desktop music pet companion reacting to playback & bass energy
  class PetCompanion {
    constructor(canvasEl, options = {}) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d');
      this.isPreview = Boolean(options.isPreview);
      this.hopTimer = 0;
      this.notes = [];
      this.lastNoteAt = 0;
      this.lastTrack = '';
    }

    triggerHop() {
      this.hopTimer = 1.0;
    }

    render({ cfg, isPlaying, palette, pulse, timeSec, trackKey }) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (!cfg || !cfg.enabled) return;

      if (trackKey && trackKey !== this.lastTrack) {
        this.lastTrack = trackKey;
        this.hopTimer = 1.0;
      }
      if (this.hopTimer > 0) this.hopTimer = Math.max(0, this.hopTimer - 0.032);

      const species = cfg.species || 'cat';
      const hl = palette?.highlight || '#e6e8f0';
      const a2 = palette?.accent2 || '#9aa0b4';
      const bass = isPlaying ? Math.max(0, pulse?.bass || 0) : 0;

      // Natural rhythmic bounce even if loopback is silent
      const idleBeat = isPlaying ? Math.abs(Math.sin(timeSec * 3.8)) * 0.25 : 0;
      const beat = Math.max(bass, idleBeat);
      const hopY = Math.sin(this.hopTimer * Math.PI) * 18;
      const bobY = isPlaying ? -beat * 9 : Math.sin(timeSec * 1.4) * 2.2;
      const tilt = isPlaying ? Math.sin(timeSec * 3.8) * (0.06 + beat * 0.09) : 0;
      const scaleX = 1 + beat * 0.07;
      const scaleY = 1 - beat * 0.05;

      const cx = w * 0.5;
      const cy = h * 0.62 + bobY - hopY;

      // Spawn floating music notes while playing
      if (isPlaying && timeSec - this.lastNoteAt > (0.95 - beat * 0.45)) {
        this.lastNoteAt = timeSec;
        this.notes.push({
          x: cx + (Math.random() - 0.5) * 28,
          y: cy - 26,
          vy: 18 + Math.random() * 14,
          vx: (Math.random() - 0.5) * 12,
          life: 1.0,
          glyph: Math.random() > 0.5 ? '♪' : '♫',
        });
      }

      // Draw soft ground shadow
      ctx.save();
      ctx.fillStyle = rgba(hl, 0.22);
      ctx.beginPath();
      ctx.ellipse(cx, h * 0.85, 22 - hopY * 0.4 + beat * 4, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.scale(scaleX, scaleY);

      if (species === 'cat') this._drawCat(ctx, hl, a2, isPlaying, timeSec, beat);
      else if (species === 'ghost') this._drawGhost(ctx, hl, a2, isPlaying, timeSec);
      else if (species === 'bot') this._drawBot(ctx, hl, a2, isPlaying, timeSec, beat);
      else this._drawOrb(ctx, hl, a2, isPlaying, timeSec, beat);

      ctx.restore();

      // Floating music notes (playing) or Zzz (paused)
      if (isPlaying) {
        ctx.save();
        ctx.font = '700 13px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        this.notes = this.notes.filter((n) => {
          n.y -= n.vy * 0.016;
          n.x += n.vx * 0.016;
          n.life -= 0.014;
          if (n.life <= 0) return false;
          ctx.fillStyle = rgba(hl, n.life * 0.9);
          ctx.fillText(n.glyph, n.x, n.y);
          return true;
        });
        ctx.restore();
      } else {
        this.notes = [];
        ctx.save();
        const zPhase = (timeSec * 0.7) % 1;
        ctx.font = '700 11px "Segoe UI", sans-serif';
        ctx.fillStyle = rgba('#ffffff', (1 - zPhase) * 0.55);
        ctx.fillText('z', cx + 18 + zPhase * 10, cy - 20 - zPhase * 18);
        ctx.font = '700 14px "Segoe UI", sans-serif';
        ctx.fillStyle = rgba('#ffffff', ((1 - ((zPhase + 0.4) % 1)) * 0.48));
        ctx.fillText('Z', cx + 26 + ((zPhase + 0.4) % 1) * 10, cy - 28 - ((zPhase + 0.4) % 1) * 20);
        ctx.restore();
      }
    }

    _drawHeadphones(ctx, hl, radius, beat) {
      ctx.save();
      ctx.strokeStyle = hl;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -4, radius + 3, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.fillStyle = hl;
      ctx.shadowColor = hl;
      ctx.shadowBlur = 8 + beat * 12;
      ctx.beginPath();
      ctx.roundRect(-radius - 7, -6, 8, 16, 4);
      ctx.roundRect(radius - 1, -6, 8, 16, 4);
      ctx.fill();
      ctx.restore();
    }

    _drawCat(ctx, hl, a2, isPlaying, timeSec, beat) {
      // Ears
      ctx.fillStyle = '#14141c';
      ctx.strokeStyle = rgba(hl, 0.7);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -10); ctx.lineTo(-22, -28); ctx.lineTo(-6, -18); ctx.closePath();
      ctx.moveTo(18, -10); ctx.lineTo(22, -28); ctx.lineTo(6, -18); ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner ears
      ctx.fillStyle = rgba(hl, 0.65);
      ctx.beginPath();
      ctx.moveTo(-16, -13); ctx.lineTo(-19, -23); ctx.lineTo(-9, -17); ctx.closePath();
      ctx.moveTo(16, -13); ctx.lineTo(19, -23); ctx.lineTo(9, -17); ctx.closePath();
      ctx.fill();

      // Body
      const grad = ctx.createRadialGradient(-6, -8, 4, 0, 2, 26);
      grad.addColorStop(0, '#22222e');
      grad.addColorStop(1, '#101017');
      ctx.fillStyle = grad;
      ctx.strokeStyle = rgba(hl, 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-21, -18, 42, 36, 18);
      ctx.fill();
      ctx.stroke();

      // Eyes
      ctx.fillStyle = hl;
      const blink = Math.sin(timeSec * 0.9) > 0.97;
      if (!isPlaying || blink) {
        ctx.strokeStyle = rgba(hl, 0.9);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-12, -2); ctx.lineTo(-5, -2);
        ctx.moveTo(5, -2); ctx.lineTo(12, -2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(-8, -3, 3.2, 0, Math.PI * 2);
        ctx.arc(8, -3, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-9, -4, 1, 0, Math.PI * 2);
        ctx.arc(7, -4, 1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute tiny mouth
      ctx.strokeStyle = rgba('#ffffff', 0.65);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-2.5, 4, 2.5, 0, Math.PI);
      ctx.arc(2.5, 4, 2.5, 0, Math.PI);
      ctx.stroke();

      if (isPlaying) this._drawHeadphones(ctx, hl, 20, beat);
    }

    _drawGhost(ctx, hl, a2, isPlaying, timeSec) {
      const grad = ctx.createLinearGradient(0, -24, 0, 20);
      grad.addColorStop(0, rgba(hl, 0.92));
      grad.addColorStop(1, rgba(a2, 0.55));
      ctx.fillStyle = grad;
      ctx.shadowColor = hl;
      ctx.shadowBlur = isPlaying ? 18 : 6;
      ctx.beginPath();
      ctx.arc(0, -6, 19, Math.PI, 0, false);
      const w = Math.sin(timeSec * 6) * 2;
      ctx.lineTo(19, 14);
      ctx.quadraticCurveTo(12, 20 + w, 6, 14);
      ctx.quadraticCurveTo(0, 8 - w, -6, 14);
      ctx.quadraticCurveTo(-12, 20 + w, -19, 14);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      // Eyes
      ctx.fillStyle = '#07070c';
      if (!isPlaying) {
        ctx.fillRect(-10, -6, 6, 2);
        ctx.fillRect(4, -6, 6, 2);
      } else {
        ctx.beginPath();
        ctx.ellipse(-7, -5, 3, 4.2, 0, 0, Math.PI * 2);
        ctx.ellipse(7, -5, 3, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawBot(ctx, hl, a2, isPlaying, timeSec, beat) {
      // Antenna
      ctx.strokeStyle = hl;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(0, -28);
      ctx.stroke();
      ctx.fillStyle = hl;
      ctx.shadowColor = hl;
      ctx.shadowBlur = isPlaying ? 12 + beat * 12 : 2;
      ctx.beginPath();
      ctx.arc(0, -30, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Head box
      ctx.fillStyle = '#15151f';
      ctx.strokeStyle = rgba(hl, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-21, -18, 42, 34, 10);
      ctx.fill();
      ctx.stroke();

      // LED equalizer face
      ctx.fillStyle = '#08080e';
      ctx.beginPath();
      ctx.roundRect(-15, -11, 30, 18, 5);
      ctx.fill();

      ctx.fillStyle = hl;
      for (let i = 0; i < 4; i++) {
        const bx = -11 + i * 7;
        const bh = isPlaying ? 4 + Math.abs(Math.sin(timeSec * 6 + i * 1.1)) * (8 + beat * 6) : 2;
        ctx.fillRect(bx, 3 - bh, 4, bh);
      }
      if (isPlaying) this._drawHeadphones(ctx, hl, 21, beat);
    }

    _drawOrb(ctx, hl, a2, isPlaying, timeSec, beat) {
      const r = 18 + beat * 5;
      const g = ctx.createRadialGradient(-5, -5, 2, 0, 0, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, hl);
      g.addColorStop(1, rgba(a2, 0.25));
      ctx.fillStyle = g;
      ctx.shadowColor = hl;
      ctx.shadowBlur = isPlaying ? 22 + beat * 18 : 8;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Orbit ring
      ctx.save();
      ctx.rotate(timeSec * (isPlaying ? 1.8 : 0.4));
      ctx.strokeStyle = rgba('#ffffff', 0.55);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r + 9, (r + 9) * 0.32, 0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  global.LyrixsPet = PetCompanion;
})(window);
