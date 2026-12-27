(function (global) {
  const { rgba } = global.LyrixsPalette;

  class BackgroundEngine {
    constructor(containerEl) {
      this.container = containerEl;
      this.root = document.createElement('div');
      this.root.className = 'lyrixs-bg';
      this.root.style.cssText =
        'position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;transition:opacity 0.45s ease;';

      // Fast CSS-blurred base layer for heavy Apple-like cover bleeding
      this.coverImg = document.createElement('div');
      this.coverImg.className = 'lyrixs-bg-cover';
      this.coverImg.style.cssText =
        'position:absolute;inset:-28%;background-size:cover;background-position:center;filter:blur(72px) saturate(1.6) brightness(0.68);transform:scale(1.18);transition:background-image 0.9s ease,opacity 0.6s ease;';

      // Canvas layer for liquid mesh, cover spotlight, vinyl sleeve, reeded glass, aurora & stars
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
      this.ctx = this.canvas.getContext('2d');

      // GPU-accelerated WebGL fluid shader canvas (for 'fluid-shader' mode)
      this.glCanvas = document.createElement('canvas');
      this.glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;';
      this.gl = null;
      this.glProg = null;
      this.glUniforms = null;
      this._initWebGL();

      // Subtle reeded/fluted glass vertical ribs overlay (shown in reeded-cover mode)
      this.reeded = document.createElement('div');
      this.reeded.style.cssText =
        'position:absolute;inset:0;opacity:0;transition:opacity 0.45s ease;pointer-events:none;' +
        'background-image:repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.015) 6px, rgba(0,0,0,0.28) 12px, rgba(255,255,255,0.025) 18px);' +
        'backdrop-filter:blur(6px) saturate(1.2);';

      // Film grain pattern overlay (eliminates dark gradient banding)
      this.grain = document.createElement('div');
      this.grain.style.cssText =
        'position:absolute;inset:0;opacity:0.055;mix-blend-mode:overlay;pointer-events:none;';
      this._initGrain();

      // Dark legibility scrim
      this.scrim = document.createElement('div');
      this.scrim.style.cssText =
        'position:absolute;inset:0;transition:background 0.55s ease,opacity 0.45s ease;';

      this.root.appendChild(this.coverImg);
      this.root.appendChild(this.glCanvas);
      this.root.appendChild(this.canvas);
      this.root.appendChild(this.reeded);
      this.root.appendChild(this.scrim);
      this.root.appendChild(this.grain);
      this.container.insertBefore(this.root, this.container.firstChild);

      this.stars = [];
      this.lastW = 0;
      this.lastH = 0;

      // Crossfade image state
      this.curSrc = '';
      this.curImg = null;
      this.prevImg = null;
      this.fadeStart = 0;
      this.blurCache = null; // tiny offscreen blurred version of curImg for silky 60fps Apple mesh
      this.prevBlurCache = null;
    }

    _initWebGL() {
      try {
        const gl = this.glCanvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
        if (!gl) return;
        const vsSrc = 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }';
        const fsSrc = `
          precision mediump float;
          uniform vec2 u_res;
          uniform float u_time;
          uniform float u_bass;
          uniform vec3 u_c1;
          uniform vec3 u_c2;
          uniform vec3 u_c3;
          uniform vec3 u_bg;

          float wave(vec2 uv, float t, float freq) {
            return sin(uv.x * freq + t) * cos(uv.y * freq * 0.85 - t * 0.7);
          }

          void main() {
            vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
            float t = u_time * 0.42;
            float b = u_bass * 0.55;
            // Domain-warped organic liquid flow
            vec2 q = uv;
            q.x += 0.28 * sin(uv.y * 2.4 + t * 1.1) + 0.14 * cos(uv.x * 3.1 - t * 0.8);
            q.y += 0.28 * cos(uv.x * 2.2 - t * 0.9) + 0.14 * sin(uv.y * 2.9 + t * 1.2);
            float f1 = 0.5 + 0.5 * wave(q, t, 2.3 + b * 0.4);
            float f2 = 0.5 + 0.5 * wave(q.yx * 1.2 + vec2(1.4, -0.9), -t * 1.15, 2.8);
            float f3 = smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(length(q) * (3.2 - b * 0.7) - t * 1.5));

            vec3 col = mix(u_bg, u_c1 * (0.55 + b * 0.45), smoothstep(0.18, 0.92, f1) * 0.78);
            col = mix(col, u_c2 * (0.52 + b * 0.4), smoothstep(0.22, 0.95, f2) * 0.68);
            col += u_c3 * pow(f3, 3.0) * (0.22 + b * 0.35);

            // Soft vignette
            float vig = 1.0 - smoothstep(0.45, 1.45, length(uv));
            col *= (0.48 + 0.52 * vig);
            gl_FragColor = vec4(col, 1.0);
          }
        `;
        const compile = (type, src) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        };
        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return;
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        this.gl = gl;
        this.glProg = prog;
        this.glUniforms = {
          res: gl.getUniformLocation(prog, 'u_res'),
          time: gl.getUniformLocation(prog, 'u_time'),
          bass: gl.getUniformLocation(prog, 'u_bass'),
          c1: gl.getUniformLocation(prog, 'u_c1'),
          c2: gl.getUniformLocation(prog, 'u_c2'),
          c3: gl.getUniformLocation(prog, 'u_c3'),
          bg: gl.getUniformLocation(prog, 'u_bg'),
        };
      } catch {
        this.gl = null;
      }
    }

    _hexToVec3(hex) {
      const [r, g, b] = global.LyrixsPalette.hexToRgb(hex);
      return [r / 255, g / 255, b / 255];
    }

    _initGrain() {
      try {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const g = c.getContext('2d');
        const img = g.createImageData(128, 128);
        for (let i = 0; i < img.data.length; i += 4) {
          const v = Math.random() * 255;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        this.grain.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
        this.grain.style.backgroundSize = '128px 128px';
      } catch {
        // ignore
      }
    }

    _loadCover(src, timeSec) {
      if (src === this.curSrc) return;
      this.curSrc = src;

      if (!src) {
        this.prevImg = this.curImg;
        this.prevBlurCache = this.blurCache;
        this.curImg = null;
        this.blurCache = null;
        this.fadeStart = timeSec;
        this.coverImg.style.backgroundImage = 'none';
        return;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.curSrc !== src) return;
        this.prevImg = this.curImg;
        this.prevBlurCache = this.blurCache;
        this.curImg = img;
        this.blurCache = this._makeBlurSprite(img);
        this.fadeStart = timeSec;
        this.coverImg.style.backgroundImage = `url("${src}")`;
      };
      img.onerror = () => {
        // Retry without crossOrigin for local/unusual hosts
        if (this.curSrc !== src) return;
        this.coverImg.style.backgroundImage = `url("${src}")`;
      };
      img.src = src;
    }

    // Pre-blur album artwork onto a small offscreen canvas so 4 counter-rotating layers run at buttery 60fps
    _makeBlurSprite(img) {
      try {
        const size = 160;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        ctx.filter = 'blur(18px) saturate(1.85) contrast(1.08)';
        ctx.drawImage(img, 14, 14, size - 28, size - 28);
        return c;
      } catch {
        return null;
      }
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
        this._initStars(w, h);
      }
      return { w, h };
    }

    _initStars(w, h) {
      const count = Math.min(140, Math.max(36, Math.round((w * h) / 9000)));
      this.stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.45 + 0.35,
        speed: Math.random() * 10 + 3,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random() > 0.7 ? 'accent' : 'white',
      }));
    }

    render(mode, opacityPct, thumbnail, palette, timeSec, layout, opts = {}) {
      const opacity = Math.max(0, Math.min(1, (opacityPct ?? 78) / 100));
      const dim = Math.max(0, Math.min(0.85, (opts.coverDim ?? 38) / 100));
      const grainOn = opts.filmGrain !== false;
      const bass = Math.max(0, Math.min(1, opts.pulse?.bass || 0));
      const { w, h } = this._ensureSize();
      const ctx = this.ctx;
      ctx.clearRect(0, 0, w, h);

      this.glCanvas.style.display = mode === 'fluid-shader' && this.gl ? 'block' : 'none';

      this._loadCover(thumbnail || '', timeSec);
      const fadeT = Math.max(0, Math.min(1, (timeSec - this.fadeStart) / 0.85));

      this.grain.style.opacity = mode !== 'transparent' && grainOn ? '0.06' : '0';
      this.reeded.style.opacity = mode === 'reeded-cover' ? '1' : '0';

      if (mode === 'transparent') {
        this.root.style.opacity = '1';
        this.coverImg.style.opacity = '0';
        this.scrim.style.background =
          layout === 'floating-band'
            ? `radial-gradient(ellipse at center, rgba(6,6,10,${opacity * 0.44}) 0%, rgba(6,6,10,0) 76%)`
            : 'none';
        return;
      }

      this.root.style.opacity = String(Math.max(0.1, opacity));
      const hl = palette?.highlight || '#e6e8f0';
      const a2 = palette?.accent2 || '#9aa0b4';
      const a3 = palette?.accent3 || '#686e82';
      const bg = palette?.bgDark || '#050507';

      // 0. GPU WebGL FLUID SHADER — domain-warped liquid ink reacting to album colors & live bass!
      if (mode === 'fluid-shader' && this.gl && this.glProg) {
        this.coverImg.style.opacity = '0';
        const gl = this.gl;
        const gw = Math.max(1, Math.round(w * 0.42));
        const gh = Math.max(1, Math.round(h * 0.42));
        if (this.glCanvas.width !== gw || this.glCanvas.height !== gh) {
          this.glCanvas.width = gw;
          this.glCanvas.height = gh;
        }
        gl.viewport(0, 0, gw, gh);
        gl.useProgram(this.glProg);
        const c1 = this._hexToVec3(hl);
        const c2 = this._hexToVec3(a2);
        const c3 = this._hexToVec3(a3);
        const bgv = this._hexToVec3(bg);
        gl.uniform2f(this.glUniforms.res, gw, gh);
        gl.uniform1f(this.glUniforms.time, timeSec);
        gl.uniform1f(this.glUniforms.bass, bass);
        gl.uniform3f(this.glUniforms.c1, c1[0], c1[1], c1[2]);
        gl.uniform3f(this.glUniforms.c2, c2[0], c2[1], c2[2]);
        gl.uniform3f(this.glUniforms.c3, c3[0], c3[1], c3[2]);
        gl.uniform3f(this.glUniforms.bg, bgv[0], bgv[1], bgv[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        this.scrim.style.background =
          `radial-gradient(circle at 50% 48%, rgba(4,4,8,${dim * 0.35}) 0%, rgba(4,4,8,${Math.min(0.92, dim + 0.34)}) 100%)`;
        return;
      }

      // 1. APPLE LIQUID MESH — 4 counter-rotating blurred copies of album art
      if (mode === 'liquid-cover') {
        this.coverImg.style.opacity = '0';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const drawLiquidSet = (sprite, alphaMul) => {
          if (!sprite || alphaMul <= 0.01) return;
          const big = Math.max(w, h) * 1.15;
          const layers = [
            { x: 0.25 + Math.sin(timeSec * 0.19) * 0.16, y: 0.3 + Math.cos(timeSec * 0.14) * 0.16, s: 1.05, r: timeSec * 0.09, op: 0.85, comp: 'source-over' },
            { x: 0.78 + Math.cos(timeSec * 0.17) * 0.15, y: 0.72 + Math.sin(timeSec * 0.15) * 0.15, s: 0.98, r: -timeSec * 0.11 + 1.4, op: 0.68, comp: 'screen' },
            { x: 0.74 + Math.sin(timeSec * 0.13) * 0.17, y: 0.24 + Math.cos(timeSec * 0.21) * 0.13, s: 0.86, r: timeSec * 0.13 + 2.8, op: 0.56, comp: 'lighten' },
            { x: 0.32 + Math.cos(timeSec * 0.22) * 0.15, y: 0.76 + Math.sin(timeSec * 0.16) * 0.14, s: 0.92, r: -timeSec * 0.08 + 4.1, op: 0.58, comp: 'screen' },
          ];
          layers.forEach((L) => {
            ctx.save();
            ctx.globalCompositeOperation = L.comp;
            ctx.globalAlpha = L.op * alphaMul;
            ctx.translate(w * L.x, h * L.y);
            ctx.rotate(L.r);
            const sz = big * L.s;
            ctx.drawImage(sprite, -sz / 2, -sz / 2, sz, sz);
            ctx.restore();
          });
        };

        if (this.blurCache || this.prevBlurCache) {
          if (fadeT < 1 && this.prevBlurCache) drawLiquidSet(this.prevBlurCache, 1 - fadeT);
          if (this.blurCache) drawLiquidSet(this.blurCache, fadeT);
        } else {
          // Demo track fallback — organic multi-blob mesh
          this._drawOrb(ctx, w * (0.25 + Math.sin(timeSec * 0.26) * 0.18), h * (0.3 + Math.cos(timeSec * 0.2) * 0.16), Math.max(w, h) * 0.62, rgba(hl, 0.56));
          this._drawOrb(ctx, w * (0.78 + Math.cos(timeSec * 0.21) * 0.15), h * (0.68 + Math.sin(timeSec * 0.19) * 0.15), Math.max(w, h) * 0.58, rgba(a2, 0.48));
          this._drawOrb(ctx, w * (0.52 + Math.sin(timeSec * 0.14) * 0.14), h * (0.52 + Math.cos(timeSec * 0.24) * 0.12), Math.max(w, h) * 0.48, rgba(a3, 0.22));
        }

        this.scrim.style.background =
          `radial-gradient(circle at 50% 48%, rgba(4,4,8,${dim * 0.48}) 0%, rgba(4,4,8,${Math.min(0.92, dim + 0.34)}) 100%)`;
        return;
      }

      // 2. REEDED GLASS COVER — blurred album cover behind vertical fluted glass ribs
      if (mode === 'reeded-cover') {
        this.coverImg.style.opacity = this.curSrc ? '0.96' : '0';
        const dx = Math.sin(timeSec * 0.14) * 20;
        const dy = Math.cos(timeSec * 0.11) * 12;
        this.coverImg.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.22)`;

        if (!this.curSrc) {
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);
          this._drawOrb(ctx, w * (0.3 + Math.sin(timeSec * 0.2) * 0.15), h * 0.45, Math.max(w, h) * 0.62, rgba(hl, 0.55));
          this._drawOrb(ctx, w * (0.72 + Math.cos(timeSec * 0.18) * 0.14), h * 0.55, Math.max(w, h) * 0.58, rgba(a2, 0.5));
        }
        this.scrim.style.background =
          `radial-gradient(circle at 50% 48%, rgba(4,4,8,${dim * 0.45}) 0%, rgba(4,4,8,${Math.min(0.92, dim + 0.36)}) 100%)`;
        return;
      }

      // 3. COVER SPOTLIGHT — crisp Spotify album cover softly framed right behind the lyrics
      if (mode === 'album-spotlight') {
        this.coverImg.style.opacity = this.curSrc ? '0.7' : '0';
        this.coverImg.style.transform = 'scale(1.24)';
        ctx.fillStyle = `rgba(5,5,9,${this.curSrc ? 0.55 : 0.96})`;
        ctx.fillRect(0, 0, w, h);

        this._drawOrb(ctx, w * 0.5, h * 0.5, Math.max(w, h) * 0.58, rgba(hl, 0.28));

        const artSize = Math.min(w * 0.62, h * 0.78);
        const ax = (w - artSize) / 2;
        const ay = (h - artSize) / 2 + Math.sin(timeSec * 0.45) * 4;

        if (this.curImg) {
          ctx.save();
          ctx.globalAlpha = (1 - dim * 0.55) * 0.58 * fadeT;
          ctx.shadowColor = rgba(hl, 0.55);
          ctx.shadowBlur = 72;
          this._roundRect(ctx, ax, ay, artSize, artSize, Math.max(18, artSize * 0.06));
          ctx.fillStyle = '#000';
          ctx.fill();
          ctx.clip();
          ctx.drawImage(this.curImg, ax, ay, artSize, artSize);
          ctx.restore();

          // Soft glass bevel stroke
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 1.5;
          this._roundRect(ctx, ax, ay, artSize, artSize, Math.max(18, artSize * 0.06));
          ctx.stroke();
          ctx.restore();
        } else {
          // Graceful placeholder sleeve when in Demo mode
          ctx.save();
          ctx.globalAlpha = 0.28;
          const g = ctx.createLinearGradient(ax, ay, ax + artSize, ay + artSize);
          g.addColorStop(0, hl);
          g.addColorStop(1, a2);
          this._roundRect(ctx, ax, ay, artSize, artSize, Math.max(18, artSize * 0.06));
          ctx.fillStyle = g;
          ctx.fill();
          ctx.restore();
        }

        this.scrim.style.background =
          `radial-gradient(circle at 50% 50%, rgba(4,4,8,${dim * 0.85}) 0%, rgba(4,4,8,${Math.min(0.95, dim + 0.42)}) 100%)`;
        return;
      }

      // 4. VINYL SLEEVE STAGE — album sleeve peeking out with a spinning translucent vinyl disc
      if (mode === 'album-vinyl') {
        this.coverImg.style.opacity = this.curSrc ? '0.62' : '0';
        this.coverImg.style.transform = 'scale(1.22)';
        ctx.fillStyle = 'rgba(4,4,8,0.68)';
        ctx.fillRect(0, 0, w, h);

        this._drawOrb(ctx, w * 0.28, h * 0.5, Math.max(w, h) * 0.52, rgba(hl, 0.24));
        this._drawOrb(ctx, w * 0.78, h * 0.5, Math.max(w, h) * 0.48, rgba(a2, 0.2));

        const sz = Math.min(w * 0.34, h * 0.62);
        const sleeveX = w * 0.5 - sz * 0.68;
        const sleeveY = (h - sz) / 2;
        const discX = sleeveX + sz * 0.96;
        const discY = h / 2;
        const discR = sz * 0.47;

        // Spinning vinyl disc
        ctx.save();
        ctx.translate(discX, discY);
        ctx.rotate(timeSec * 0.52);
        ctx.globalAlpha = 0.72 * (1 - dim * 0.35);

        const discGrad = ctx.createRadialGradient(0, 0, discR * 0.15, 0, 0, discR);
        discGrad.addColorStop(0, '#18181f');
        discGrad.addColorStop(0.36, '#0c0c12');
        discGrad.addColorStop(0.75, '#191922');
        discGrad.addColorStop(1, '#08080c');
        ctx.fillStyle = discGrad;
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.fill();

        // Grooves
        ctx.strokeStyle = 'rgba(255,255,255,0.065)';
        ctx.lineWidth = 1;
        for (let r = discR * 0.42; r < discR * 0.95; r += Math.max(4, discR * 0.045)) {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Specular light sheen wedge
        const sheen = ctx.createConicGradient(0, 0, 0);
        sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
        sheen.addColorStop(0.14, 'rgba(255,255,255,0)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.12)');
        sheen.addColorStop(0.64, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.96, 0, Math.PI * 2);
        ctx.fill();

        // Center album label
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.34, 0, Math.PI * 2);
        ctx.clip();
        if (this.curImg) {
          ctx.drawImage(this.curImg, -discR * 0.34, -discR * 0.34, discR * 0.68, discR * 0.68);
        } else {
          ctx.fillStyle = hl;
          ctx.fillRect(-discR * 0.34, -discR * 0.34, discR * 0.68, discR * 0.68);
        }
        ctx.restore();

        // Spindle hole
        ctx.fillStyle = '#07070c';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(4, discR * 0.045), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Album sleeve on top
        ctx.save();
        ctx.globalAlpha = 0.64 * (1 - dim * 0.45);
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 48;
        this._roundRect(ctx, sleeveX, sleeveY, sz, sz, 14);
        ctx.fillStyle = '#111118';
        ctx.fill();
        ctx.clip();
        if (this.curImg) {
          ctx.drawImage(this.curImg, sleeveX, sleeveY, sz, sz);
        } else {
          const g = ctx.createLinearGradient(sleeveX, sleeveY, sleeveX + sz, sleeveY + sz);
          g.addColorStop(0, hl);
          g.addColorStop(1, a2);
          ctx.fillStyle = g;
          ctx.fillRect(sleeveX, sleeveY, sz, sz);
        }
        ctx.restore();

        this.scrim.style.background =
          `radial-gradient(circle at 50% 50%, rgba(4,4,8,${dim * 0.68}) 0%, rgba(4,4,8,${Math.min(0.95, dim + 0.44)}) 100%)`;
        return;
      }

      // 5. CLASSIC AMBIENT GLOW
      if (mode === 'ambient-cover') {
        const driftX = Math.sin(timeSec * 0.16) * 18;
        const driftY = Math.cos(timeSec * 0.13) * 12;
        const scale = 1.18 + Math.sin(timeSec * 0.22) * 0.04;
        this.coverImg.style.opacity = this.curSrc ? '0.92' : '0';
        this.coverImg.style.transform = `translate3d(${driftX}px, ${driftY}px, 0) scale(${scale})`;

        ctx.fillStyle = bg;
        ctx.globalAlpha = this.curSrc ? 0.3 : 0.96;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;

        this._drawOrb(ctx, w * (0.28 + Math.sin(timeSec * 0.23) * 0.12), h * (0.35 + Math.cos(timeSec * 0.19) * 0.12), Math.max(w, h) * 0.56, rgba(hl, this.curSrc ? 0.36 : 0.44));
        this._drawOrb(ctx, w * (0.74 + Math.cos(timeSec * 0.21) * 0.11), h * (0.64 + Math.sin(timeSec * 0.17) * 0.13), Math.max(w, h) * 0.54, rgba(a2, this.curSrc ? 0.3 : 0.36));

        this.scrim.style.background =
          `radial-gradient(circle at 50% 48%, rgba(4,4,8,${dim * 0.42}) 0%, rgba(4,4,8,${Math.min(0.92, dim + 0.36)}) 100%)`;
        return;
      }

      this.coverImg.style.opacity = '0';

      // 6. OBSIDIAN AURORA
      if (mode === 'obsidian-aurora') {
        ctx.fillStyle = '#030306';
        ctx.fillRect(0, 0, w, h);

        this._drawOrb(ctx, w * (0.18 + Math.sin(timeSec * 0.25) * 0.18), h * (0.72 + Math.cos(timeSec * 0.18) * 0.14), Math.max(w, h) * 0.55, rgba(hl, 0.34));
        this._drawOrb(ctx, w * (0.82 + Math.cos(timeSec * 0.22) * 0.16), h * (0.28 + Math.sin(timeSec * 0.21) * 0.15), Math.max(w, h) * 0.52, rgba(a2, 0.28));
        this._drawOrb(ctx, w * (0.5 + Math.sin(timeSec * 0.31) * 0.22), h * (0.52 + Math.cos(timeSec * 0.27) * 0.1), Math.max(w, h) * 0.38, rgba(a3, 0.14));

        this.scrim.style.background =
          `linear-gradient(180deg, rgba(0,0,0,${Math.min(0.85, dim + 0.18)}) 0%, rgba(0,0,0,${dim * 0.25}) 46%, rgba(0,0,0,${Math.min(0.9, dim + 0.28)}) 100%)`;
        return;
      }

      // 7. STARFIELD GLASS
      if (mode === 'starfield') {
        const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
        bgGrad.addColorStop(0, rgba(bg, 0.96));
        bgGrad.addColorStop(0.55, '#05050b');
        bgGrad.addColorStop(1, '#020205');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        this._drawOrb(ctx, w * 0.26, h * 0.3, Math.max(w, h) * 0.48, rgba(hl, 0.18));
        this._drawOrb(ctx, w * 0.76, h * 0.72, Math.max(w, h) * 0.48, rgba(a2, 0.18));

        for (const s of this.stars) {
          const sx = (s.x + timeSec * s.speed * 0.45) % w;
          const sy = (s.y - timeSec * s.speed * 0.22 + h * 100) % h;
          const twinkle = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * 1.8 + s.phase), 2);
          ctx.beginPath();
          ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
          ctx.fillStyle = s.hue === 'accent' ? rgba(hl, twinkle * 0.85) : `rgba(255,255,255,${twinkle * 0.82})`;
          ctx.fill();
        }
        this.scrim.style.background =
          `radial-gradient(circle at center, rgba(0,0,0,${dim * 0.25}) 42%, rgba(0,0,0,${Math.min(0.92, dim + 0.28)}) 100%)`;
      }
    }

    _drawOrb(ctx, x, y, radius, color) {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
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

  global.LyrixsBackground = BackgroundEngine;
})(window);
