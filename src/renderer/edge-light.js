(function (global) {
  const { rgba } = global.LyrixsPalette;

  // Lumn-inspired continuous perimeter ambient edge lighting renderer
  class EdgeLight {
    constructor(containerEl, options = {}) {
      this.container = containerEl;
      this.isPreview = Boolean(options.isPreview);

      this.root = document.createElement('div');
      this.root.className = 'lyrixs-edge-light';
      this.root.style.cssText =
        'position:absolute;inset:0;pointer-events:none;z-index:10;overflow:hidden;border-radius:inherit;transition:opacity 0.45s ease;';

      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
      this.ctx = this.canvas.getContext('2d');

      this.root.appendChild(this.canvas);
      this.container.appendChild(this.root);

      this.lastW = 0;
      this.lastH = 0;
    }

    _ensureSize() {
      const rect = this.root.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w !== this.lastW || h !== this.lastH) {
        this.lastW = w;
        this.lastH = h;
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return { w, h };
    }

    render(edgeConfig, palette, timeSec, layout, pulse) {
      const cfg = edgeConfig || {};
      if (!cfg.enabled) {
        this.root.style.opacity = '0';
        return;
      }

      const bass = Math.max(0, Math.min(1, pulse?.bass || 0));
      const intensity = Math.max(0.05, Math.min(1, Number(cfg.intensity ?? 82) / 100 + bass * 0.25));
      const speed = Math.max(0, Math.min(100, Number(cfg.speed ?? 45))) / 100;
      const baseThickness = Math.max(2, Math.min(18, Number(cfg.thickness ?? 5))) + bass * 4.5;
      const thickness = this.isPreview ? Math.max(1.8, baseThickness * 0.55) : baseThickness;

      const { w, h } = this._ensureSize();
      const ctx = this.ctx;
      ctx.clearRect(0, 0, w, h);

      this.root.style.opacity = String(intensity);

      const angle = timeSec * (0.25 + speed * 1.4);
      const breath = 0.88 + 0.12 * Math.sin(timeSec * (1.1 + speed * 1.5)) + bass * 0.38;
      const radius = this.isPreview ? 22 : layout === 'floating-band' ? 28 : layout === 'subtitle-bar' ? 24 : layout === 'spotify-window' ? 16 : 0;

      // Build rotating conic perimeter gradient
      const grad = ctx.createConicGradient(angle, w / 2, h / 2);
      if (cfg.mode === 'rainbow') {
        grad.addColorStop(0.0, '#ff2a9d');
        grad.addColorStop(0.18, '#d946ef');
        grad.addColorStop(0.35, '#6366f1');
        grad.addColorStop(0.52, '#22d3ee');
        grad.addColorStop(0.7, '#34d399');
        grad.addColorStop(0.86, '#fbbf24');
        grad.addColorStop(1.0, '#ff2a9d');
      } else if (cfg.mode === 'custom') {
        const col = cfg.color || '#d946ef';
        grad.addColorStop(0.0, col);
        grad.addColorStop(0.28, rgba(col, 0.38));
        grad.addColorStop(0.5, col);
        grad.addColorStop(0.78, rgba(col, 0.32));
        grad.addColorStop(1.0, col);
      } else {
        // Album cover mode (handles monochrome/black covers gracefully too!)
        const c1 = palette?.highlight || '#e6e8f0';
        const c2 = palette?.accent2 || '#9aa0b4';
        const c3 = palette?.isMonochrome ? '#6b707d' : (palette?.accent3 || c2);
        grad.addColorStop(0.0, c1);
        grad.addColorStop(0.28, c2);
        grad.addColorStop(0.5, c3);
        grad.addColorStop(0.76, c1);
        grad.addColorStop(1.0, c1);
      }

      const tracePerimeter = (inset) => {
        const x = inset;
        const y = inset;
        const rw = Math.max(2, w - inset * 2);
        const rh = Math.max(2, h - inset * 2);
        const r = Math.max(0, radius - inset);
        ctx.beginPath();
        if (r > 0) {
          ctx.moveTo(x + r, y);
          ctx.arcTo(x + rw, y, x + rw, y + rh, r);
          ctx.arcTo(x + rw, y + rh, x, y + rh, r);
          ctx.arcTo(x, y + rh, x, y, r);
          ctx.arcTo(x, y, x + rw, y, r);
        } else {
          ctx.rect(x, y, rw, rh);
        }
        ctx.closePath();
      };

      // Fast GPU-friendly layered neon glow (NO expensive ctx.filter Gaussian blur every frame!)
      ctx.save();
      tracePerimeter(0);
      ctx.strokeStyle = grad;
      ctx.lineWidth = (this.isPreview ? 18 : 42) * (0.65 + intensity * 0.35) * breath;
      ctx.globalAlpha = 0.08 * breath;
      ctx.stroke();

      ctx.lineWidth = (this.isPreview ? 10 : 22) * breath;
      ctx.globalAlpha = 0.14 * breath;
      ctx.stroke();

      ctx.lineWidth = thickness * (this.isPreview ? 3.2 : 4.2);
      ctx.globalAlpha = 0.24 * breath;
      ctx.stroke();

      tracePerimeter(thickness * 0.5);
      ctx.lineWidth = thickness;
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.restore();
    }
  }

  global.LyrixsEdgeLight = EdgeLight;
})(window);
