(function () {
  const { STYLE_CATALOG, LyricStage } = window.LyrixsStyles;

  const FONTS = [
    'Segoe UI Variable Display',
    'Segoe UI',
    'Bahnschrift',
    'Georgia',
    'Palatino Linotype',
    'Trebuchet MS',
    'Cascadia Code',
  ];

  const BACKGROUNDS = [
    { id: 'fluid-shader', name: 'Fluid Shader', desc: 'GPU WebGL liquid ink + bass' },
    { id: 'liquid-cover', name: 'Liquid Mesh', desc: 'Apple Music fluid album art' },
    { id: 'reeded-cover', name: 'Reeded Glass', desc: 'Fluted glass over album art' },
    { id: 'album-spotlight', name: 'Cover Spotlight', desc: 'Crisp album sleeve behind lyrics' },
    { id: 'album-vinyl', name: 'Vinyl Stage', desc: 'Spinning disc + album sleeve' },
    { id: 'ambient-cover', name: 'Ambient Glow', desc: 'Soft blurred cover aura' },
    { id: 'obsidian-aurora', name: 'Obsidian Aurora', desc: 'Dark velvet neon waves' },
    { id: 'starfield', name: 'Starfield Glass', desc: 'Drifting midnight cosmos' },
    { id: 'transparent', name: 'Transparent', desc: 'Pure click-through overlay' },
  ];

  // Fallback mini-demo lyrics so every card animates even when Spotify is idle
  const MINI_DEMO = {
    durationMs: 24000,
    lines: [
      {
        startMs: 0,
        endMs: 4200,
        text: 'City lights are melting through the glass',
        words: [
          { text: 'City', startMs: 0, endMs: 520 },
          { text: 'lights', startMs: 520, endMs: 1100 },
          { text: 'are', startMs: 1100, endMs: 1500 },
          { text: 'melting', startMs: 1500, endMs: 2250 },
          { text: 'through', startMs: 2250, endMs: 2800 },
          { text: 'the', startMs: 2800, endMs: 3200 },
          { text: 'glass', startMs: 3200, endMs: 4200 },
        ],
      },
      {
        startMs: 4400,
        endMs: 8800,
        text: 'Draw a constellation out of neon rain',
        words: [
          { text: 'Draw', startMs: 4400, endMs: 4950 },
          { text: 'a', startMs: 4950, endMs: 5250 },
          { text: 'constellation', startMs: 5250, endMs: 6500 },
          { text: 'out', startMs: 6500, endMs: 6950 },
          { text: 'of', startMs: 6950, endMs: 7300 },
          { text: 'neon', startMs: 7300, endMs: 8000 },
          { text: 'rain', startMs: 8000, endMs: 8800 },
        ],
      },
      {
        startMs: 9000,
        endMs: 13500,
        text: 'Keep the needle spinning till the dawn',
        words: [
          { text: 'Keep', startMs: 9000, endMs: 9500 },
          { text: 'the', startMs: 9500, endMs: 9850 },
          { text: 'needle', startMs: 9850, endMs: 10600 },
          { text: 'spinning', startMs: 10600, endMs: 11500 },
          { text: 'till', startMs: 11500, endMs: 12000 },
          { text: 'the', startMs: 12000, endMs: 12450 },
          { text: 'dawn', startMs: 12450, endMs: 13500 },
        ],
      },
    ],
  };

  let settings = null;
  let appState = null;
  let displays = [];
  let palette = window.LyrixsPalette.DEFAULT_PALETTE;
  let lastThumb = '';
  let activeCategory = 'all';
  let openPopover = null;
  let tileStages = []; // { id, stage, tileEl }
  let heroCursor = { x: 0, y: 0, inside: false };
  let clockBase = performance.now();

  const heroStageEl = document.getElementById('hero-stage');
  const heroBg = new window.LyrixsBackground(heroStageEl);
  const heroEdge = new window.LyrixsEdgeLight(heroStageEl, { isPreview: true });
  const heroPetCanvas = document.getElementById('hero-pet-canvas');
  const heroPet = new window.LyrixsPet(heroPetCanvas, { isPreview: true });
  const audioEngine = new window.LyrixsAudioReactive();
  const heroStage = new LyricStage(document.getElementById('hero-canvas'), { isPreview: false });

  let colistenInfo = null;
  let lastColistenPush = 0;
  let lastAudioSend = 0;
  let lastFrameAt = 0;
  let lastMiniAt = 0;
  let toastTimer = null;

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  heroStageEl.addEventListener('mousemove', (e) => {
    const r = heroStageEl.getBoundingClientRect();
    heroCursor = { x: e.clientX - r.left, y: e.clientY - r.top, inside: true };
  });
  heroStageEl.addEventListener('mouseleave', () => { heroCursor.inside = false; });

  function fmtTime(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function updateSetting(patch) {
    return window.lyrixs.updateSettings(patch);
  }

  function computePositionMs() {
    if (!appState) return 0;
    const offset = Number(settings?.syncOffsetMs || 0);
    if (appState.usingDemo) {
      const dur = appState.lyrics?.durationMs || 36000;
      return ((performance.now() - clockBase) + offset + dur * 100) % dur;
    }
    const sp = appState.spotify;
    if (!sp || !sp.hasSession || !sp.title) return (performance.now() - clockBase) % 13500;
    let pos = Number(sp.positionMs || 0);
    if (sp.status === 'Playing') {
      pos += Math.max(0, Date.now() - Number(sp.lastUpdatedMs || sp.sampledAtMs || Date.now()));
    }
    if (sp.durationMs > 0) pos = Math.min(sp.durationMs, pos);
    return Math.max(0, pos + offset);
  }

  function getArtworkUrl() {
    if (!appState || appState.usingDemo) return '';
    return appState.artworkUrl || appState.spotify?.thumbnail || '';
  }

  async function refreshPaletteIfNeeded() {
    const thumb = appState?.usingDemo ? '' : (appState?.spotify?.thumbnail || appState?.artworkUrl || '');
    if (thumb === lastThumb) return;
    lastThumb = thumb;
    palette = thumb
      ? await window.LyrixsPalette.extractPalette(thumb)
      : window.LyrixsPalette.DEFAULT_PALETTE;
    applyDynamicAppTheme();
  }

  function applyDynamicAppTheme() {
    if (!window.LyrixsPalette.applyCssTheme) return;
    const match = settings ? Boolean(settings.matchAlbumCover) : true;
    if (match) {
      window.LyrixsPalette.applyCssTheme(palette);
    } else {
      window.LyrixsPalette.applyCssTheme({
        ...window.LyrixsPalette.DEFAULT_PALETTE,
        highlight: settings?.colors?.highlight || '#e6e8f0',
        secondary: settings?.colors?.secondary || '#9ea3b2',
      });
    }
  }

  function effectivePalette() {
    if (!settings) return palette;
    return settings.matchAlbumCover
      ? palette
      : {
          ...palette,
          highlight: settings.colors?.highlight || '#e6e8f0',
          secondary: settings.colors?.secondary || '#9ea3b2',
        };
  }

  function renderFontList() {
    const el = document.getElementById('font-list');
    el.innerHTML = '';
    FONTS.forEach((f) => {
      const btn = document.createElement('button');
      btn.className = `option-item ${settings?.fontFamily === f ? 'active' : ''}`;
      btn.style.fontFamily = `"${f}", sans-serif`;
      btn.innerHTML = `<span>${f}</span>${settings?.fontFamily === f ? '<span>✓</span>' : ''}`;
      btn.onclick = () => updateSetting({ fontFamily: f });
      el.appendChild(btn);
    });
  }

  function renderBgGrid() {
    const el = document.getElementById('bg-grid');
    el.innerHTML = '';
    BACKGROUNDS.forEach((b) => {
      const card = document.createElement('button');
      card.className = `bg-card ${settings?.backgroundMode === b.id ? 'active' : ''}`;
      card.innerHTML = `<div class="bg-swatch ${b.id}"></div><strong>${b.name}</strong><small>${b.desc}</small>`;
      card.onclick = () => updateSetting({ backgroundMode: b.id });
      el.appendChild(card);
    });
  }

  function renderDisplayList() {
    const el = document.getElementById('display-list');
    el.innerHTML = '';
    const opts = [
      { id: 'primary', label: 'Primary Display' },
      { id: 'all', label: 'All Connected Displays' },
      ...displays.map((d) => ({ id: d.id, label: `${d.label}${d.primary ? ' (Primary)' : ''}` })),
    ];
    opts.forEach((o) => {
      const btn = document.createElement('button');
      btn.className = `option-item ${settings?.displayId === o.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${o.label}</span>${settings?.displayId === o.id ? '<span>✓</span>' : ''}`;
      btn.onclick = () => updateSetting({ displayId: o.id });
      el.appendChild(btn);
    });
  }

  function renderStylesGrid() {
    const grid = document.getElementById('styles-grid');
    grid.innerHTML = '';
    tileStages = [];

    const filtered = STYLE_CATALOG.filter((s) => {
      if (activeCategory === 'all') return true;
      if (activeCategory === 'pinned') return settings?.pinnedStyles?.includes(s.id);
      return s.category === activeCategory;
    });

    filtered.forEach((style) => {
      const isPinned = settings?.pinnedStyles?.includes(style.id);
      const isActive = settings?.style === style.id;
      const tile = document.createElement('div');
      tile.className = `style-tile ${isActive ? 'active' : ''}`;
      tile.innerHTML = `
        <div class="tile-canvas-wrap">
          <canvas></canvas>
          <button class="pin-btn ${isPinned ? 'pinned' : ''}" title="${isPinned ? 'Unpin from tray' : 'Pin to tray'}">★</button>
        </div>
        <div class="tile-info">
          <div class="tile-top">
            <span class="tile-name">${style.name}</span>
            <span class="tile-cat">${style.category.split(' ')[0]}</span>
          </div>
          <div class="tile-desc">${style.description}</div>
        </div>
      `;

      tile.querySelector('.pin-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = new Set(settings.pinnedStyles || []);
        if (cur.has(style.id)) cur.delete(style.id);
        else cur.add(style.id);
        updateSetting({ pinnedStyles: Array.from(cur) });
      });

      tile.addEventListener('click', () => {
        updateSetting({ style: style.id });
      });

      grid.appendChild(tile);
      const canvas = tile.querySelector('canvas');
      tileStages.push({
        id: style.id,
        stage: new LyricStage(canvas, { isPreview: true }),
        tileEl: tile,
      });
    });
  }

  function syncUiToState() {
    if (!settings) return;

    const pct = Math.round((settings.fontSizeScale || 1) * 100);
    document.getElementById('label-size').textContent = `${pct}%`;
    document.getElementById('size-readout').textContent = `${pct}%`;
    document.getElementById('input-size').value = pct;

    document.getElementById('bg-opacity-readout').textContent = `${settings.backdropOpacity}%`;
    document.getElementById('input-bg-opacity').value = settings.backdropOpacity;
    document.getElementById('bg-dim-readout').textContent = `${settings.coverDim ?? 38}%`;
    document.getElementById('input-bg-dim').value = settings.coverDim ?? 38;
    document.getElementById('chk-film-grain').checked = settings.filmGrain !== false;

    document.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.layout === settings.overlayLayout);
    });

    document.getElementById('chk-show-lyrics').checked = Boolean(settings.showLyrics);
    document.getElementById('chk-click-through').checked = Boolean(settings.clickThrough);
    document.getElementById('chk-hide-paused').checked = Boolean(settings.hideWhenPaused);
    document.getElementById('chk-keep-awake').checked = Boolean(settings.keepAwake);
    document.getElementById('chk-track-badge').checked = Boolean(settings.showTrackBadge);
    document.getElementById('chk-match-cover').checked = Boolean(settings.matchAlbumCover);
    document.getElementById('chk-custom-sync').checked = Boolean(settings.customSyncEnabled);

    document.getElementById('col-text').value = settings.colors?.text || '#ffffff';
    document.getElementById('col-highlight').value = settings.colors?.highlight || '#e6e8f0';
    document.getElementById('col-secondary').value = settings.colors?.secondary || '#9ea3b2';

    const edge = settings.edgeLighting || {};
    document.getElementById('chk-edge-enabled').checked = Boolean(edge.enabled);
    document.getElementById('col-edge-custom').value = edge.color || '#d946ef';
    document.getElementById('edge-custom-color-row').style.display = edge.mode === 'custom' ? 'flex' : 'none';
    document.getElementById('edge-thick-readout').textContent = `${edge.thickness ?? 5} px`;
    document.getElementById('input-edge-thick').value = edge.thickness ?? 5;
    document.getElementById('edge-int-readout').textContent = `${edge.intensity ?? 82}%`;
    document.getElementById('input-edge-int').value = edge.intensity ?? 82;
    document.getElementById('edge-speed-readout').textContent = `${edge.speed ?? 45}%`;
    document.getElementById('input-edge-speed').value = edge.speed ?? 45;
    document.querySelectorAll('.edge-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.edgeMode === (edge.mode || 'album'));
    });
    document.getElementById('chk-show-clock').checked = Boolean(settings.showClock);

    // Extras controls
    document.querySelectorAll('.player-src-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.playerSource === (settings.playerSource || 'auto'));
    });
    document.getElementById('chk-audio-reactive').checked = Boolean(settings.audioReactive);
    document.getElementById('chk-show-romaji').checked = Boolean(settings.showRomaji);
    document.getElementById('chk-show-translation').checked = Boolean(settings.showTranslation);
    document.getElementById('sel-target-lang').value = settings.targetLang || 'en';
    document.getElementById('chk-pet-enabled').checked = Boolean(settings.petCompanion?.enabled);
    heroPetCanvas.classList.toggle('hidden', !settings.petCompanion?.enabled);
    document.querySelectorAll('.pet-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.pet === (settings.petCompanion?.species || 'cat'));
    });
    document.getElementById('chk-colisten-stars').checked = Boolean(settings.showCoListenStars);

    if (settings.audioReactive && !audioEngine.active) {
      audioEngine.start();
    } else if (!settings.audioReactive && audioEngine.active) {
      audioEngine.stop();
    }

    applyDynamicAppTheme();

    const offsetSec = (Number(settings.syncOffsetMs || 0) / 1000).toFixed(1);
    document.getElementById('sync-readout').textContent = `${offsetSec > 0 ? '+' : ''}${offsetSec} s`;

    const demoBtn = document.getElementById('btn-demo');
    demoBtn.classList.toggle('active', Boolean(settings.previewDemo));

    const cinemaBtn = document.getElementById('btn-cinema');
    cinemaBtn.classList.toggle('active', Boolean(settings.cinemaMode));

    const ovBtn = document.getElementById('btn-toggle-overlay');
    ovBtn.classList.toggle('active', Boolean(settings.showLyrics));
    document.getElementById('label-overlay').textContent = settings.showLyrics ? 'Live' : 'Hidden';

    const styleObj = STYLE_CATALOG.find((s) => s.id === settings.style);
    const bgObj = BACKGROUNDS.find((b) => b.id === settings.backgroundMode);
    document.getElementById('hero-style-name').textContent = styleObj?.name || settings.style;
    document.getElementById('hero-bg-name').textContent = bgObj?.name || settings.backgroundMode;

    renderFontList();
    renderBgGrid();
    renderDisplayList();

    // Sync active/pin states on existing tiles without flickering canvases
    tileStages.forEach((t) => {
      t.tileEl.classList.toggle('active', t.id === settings.style);
      const pb = t.tileEl.querySelector('.pin-btn');
      const pinned = settings.pinnedStyles?.includes(t.id);
      pb.classList.toggle('pinned', pinned);
    });

    if (appState) {
      const sp = appState.spotify || {};
      const dot = document.getElementById('spotify-dot');
      dot.className = 'status-dot ' + (sp.status === 'Playing' ? 'online' : sp.isRunning ? 'paused' : 'offline');

      document.getElementById('diag-running').className = 'diag-dot ' + (sp.isRunning ? 'ok' : 'err');
      document.getElementById('diag-session').className = 'diag-dot ' + (sp.hasSession ? 'ok' : sp.isRunning ? 'warn' : '');
      document.getElementById('diag-track').className = 'diag-dot ' + (sp.title ? 'ok' : '');
      document.getElementById('diag-track-text').textContent = sp.title
        ? `${sp.title} — ${sp.artist}`
        : 'Waiting for a track in Spotify…';

      const lDot = document.getElementById('diag-lyrics');
      const lTxt = document.getElementById('diag-lyrics-text');
      if (appState.usingDemo) {
        lDot.className = 'diag-dot ok';
        lTxt.textContent = 'Demo track loaded (word-by-word)';
      } else if (appState.lyricsStatus === 'loading') {
        lDot.className = 'diag-dot warn';
        lTxt.textContent = 'Searching LRCLIB for synced lyrics…';
      } else if (appState.lyricsStatus === 'found') {
        lDot.className = 'diag-dot ok';
        const kind = appState.lyrics?.syncType === 'word'
          ? 'Word-by-word synced'
          : appState.lyrics?.syncType === 'line'
            ? 'Line synced (word animated)'
            : 'Plain lyrics';
        lTxt.textContent = `${kind} · LRCLIB`;
      } else if (appState.lyricsStatus === 'not-found') {
        lDot.className = 'diag-dot err';
        lTxt.textContent = 'No lyrics found automatically';
      } else {
        lDot.className = 'diag-dot';
        lTxt.textContent = 'Lyrics idle';
      }

      const isPlaying = appState.usingDemo || sp.status === 'Playing';
      const ppBtn = document.getElementById('btn-play-pause');
      ppBtn.textContent = isPlaying ? '❚❚' : '▶';
      document.getElementById('hero-eq').classList.toggle('playing', isPlaying);

      const heroTitle = document.getElementById('hero-title');
      const heroArtist = document.getElementById('hero-artist');
      const heroCover = document.getElementById('hero-cover');
      const syncChip = document.getElementById('hero-sync-chip');

      if (appState.usingDemo) {
        heroTitle.textContent = 'Midnight Signal';
        heroArtist.textContent = 'Lyrixs Demo · Built-in Preview';
        heroCover.removeAttribute('src');
        heroCover.style.background = `linear-gradient(135deg, ${palette.highlight}, ${palette.accent2})`;
        syncChip.textContent = 'Demo Mode';
      } else if (sp.title) {
        heroTitle.textContent = sp.title;
        heroArtist.textContent = `${sp.artist}${sp.status === 'Paused' ? ' · Paused' : ''}`;
        const coverSrc = getArtworkUrl();
        if (coverSrc) {
          heroCover.src = coverSrc;
        } else {
          heroCover.removeAttribute('src');
          heroCover.style.background = `linear-gradient(135deg, ${palette.highlight}, ${palette.accent2})`;
        }
        syncChip.textContent = appState.lyrics?.syncType === 'word'
          ? 'Word-Synced'
          : appState.lyrics?.syncType === 'line'
            ? 'Line-Synced'
            : appState.lyricsStatus === 'loading' ? 'Finding lyrics…' : 'Spotify Connected';
      } else {
        heroTitle.textContent = sp.isRunning ? 'Spotify is open' : 'Waiting for Spotify';
        heroArtist.textContent = 'Press play in Spotify, or hit Demo above';
        heroCover.removeAttribute('src');
        heroCover.style.background = `linear-gradient(135deg, ${palette.highlight}, ${palette.accent2})`;
        syncChip.textContent = 'Live Preview';
      }
    }
  }

  function animate(now) {
    // Pause rendering entirely when the Studio window is hidden/minimized!
    if (document.hidden) {
      requestAnimationFrame(animate);
      return;
    }
    // Cap Studio window to ~30fps to stay feather-light on laptop CPU/GPU
    if (now - lastFrameAt < 32) {
      requestAnimationFrame(animate);
      return;
    }
    lastFrameAt = now;
    const timeSec = now * 0.001;
    const effPal = effectivePalette();

    if (settings && appState) {
      const sp = appState.spotify;
      const thumb = getArtworkUrl();
      const hasLiveLyrics = Boolean(appState.lyrics && appState.lyrics.lines?.length);
      const previewLyrics = hasLiveLyrics ? appState.lyrics : MINI_DEMO;
      const posMs = hasLiveLyrics ? computePositionMs() : (now % MINI_DEMO.durationMs);
      const pulse = settings.audioReactive ? audioEngine.sample() : { bass: 0, mid: 0, treble: 0, energy: 0 };

      if (settings.audioReactive && now - lastAudioSend > 32) {
        lastAudioSend = now;
        window.lyrixs.sendAudioPulse(pulse);
      }

      heroBg.render(
        settings.backgroundMode,
        settings.backdropOpacity,
        thumb,
        effPal,
        timeSec,
        settings.overlayLayout,
        {
          filmGrain: settings.filmGrain !== false,
          coverDim: settings.coverDim ?? 38,
          pulse,
        }
      );

      heroStage.render({
        styleId: settings.style,
        lyrics: previewLyrics,
        posMs,
        settings,
        palette: effPal,
        cursor: heroCursor,
        timeSec,
        statusLabel: 'Play a song on Spotify',
      });

      const tl = window.LyrixsStyles.findTimeline(previewLyrics, posMs);
      const annItem = !appState.usingDemo && appState.annotations && tl.lineIdx >= 0
        ? appState.annotations.items?.[tl.lineIdx]
        : null;
      const showR = Boolean(settings.showRomaji && annItem?.romaji);
      const showT = Boolean(settings.showTranslation && annItem?.translation);
      document.getElementById('hero-sub-line').classList.toggle('hidden', !(showR || showT));
      document.getElementById('hero-sub-romaji').textContent = showR ? annItem.romaji : '';
      document.getElementById('hero-sub-trans').textContent = showT ? annItem.translation : '';

      const isPlayingNow = appState.usingDemo || sp?.status === 'Playing';
      heroPet.render({
        cfg: settings.petCompanion,
        isPlaying: isPlayingNow,
        palette: effPal,
        pulse,
        timeSec,
        trackKey: `${sp?.artist}|${sp?.title}`,
      });

      heroEdge.render(settings.edgeLighting, effPal, timeSec, 'floating-band', pulse);

      // Push live snapshot to Co-Listening room every 800ms
      if (now - lastColistenPush > 800) {
        lastColistenPush = now;
        window.lyrixs.colistenPush({
          title: appState.usingDemo ? 'Midnight Signal' : (sp?.title || ''),
          artist: appState.usingDemo ? 'Lyrixs Demo' : (sp?.artist || ''),
          artwork: thumb,
          lyric: tl.line?.text || '',
          accent: effPal.highlight,
        });
      }

      // Animate Co-Listening Constellation if modal is open
      if (!document.getElementById('colisten-modal').classList.contains('hidden')) {
        drawColistenConstellation(timeSec, effPal);
      }

      const dur = appState.usingDemo
        ? (appState.lyrics?.durationMs || 36000)
        : (sp?.durationMs || MINI_DEMO.durationMs);
      document.getElementById('hero-time-cur').textContent = fmtTime(posMs);
      document.getElementById('hero-time-dur').textContent = fmtTime(dur);
      document.getElementById('hero-time-fill').style.width = `${Math.min(100, (posMs / Math.max(1, dur)) * 100)}%`;

      // Throttle the 12 miniature gallery cards to ~10fps (huge CPU/GPU savings!)
      if (now - lastMiniAt > 95) {
        lastMiniAt = now;
        const miniPos = (now * 0.92) % MINI_DEMO.durationMs;
        for (let i = 0; i < tileStages.length; i++) {
          const ts = tileStages[i];
          ts.stage.render({
            styleId: ts.id,
            lyrics: MINI_DEMO,
            posMs: (miniPos + i * 700) % MINI_DEMO.durationMs,
            settings: { ...settings, fontSizeScale: 1.0 },
            palette: effPal,
            cursor: { x: 0, y: 0, inside: false },
            timeSec: timeSec + i * 0.35,
          });
        }
      }
    }

    requestAnimationFrame(animate);
  }

  // Popover management
  const popLayer = document.getElementById('popover-layer');
  function setPopover(name) {
    if (openPopover === name) name = null;
    openPopover = name;
    document.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('open', b.dataset.popover === name));
    document.querySelectorAll('.popover-card').forEach((c) => c.classList.toggle('hidden', c.dataset.panel !== name));
    popLayer.classList.toggle('hidden', !name);
  }

  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setPopover(btn.dataset.popover);
    });
  });
  popLayer.addEventListener('click', (e) => {
    if (e.target === popLayer) setPopover(null);
  });

  // Wire controls
  document.getElementById('btn-cinema').onclick = () => window.lyrixs.toggleCinemaMode();
  document.getElementById('btn-demo').onclick = () => updateSetting({ previewDemo: !settings.previewDemo });
  document.getElementById('btn-toggle-overlay').onclick = () => updateSetting({ showLyrics: !settings.showLyrics });

  // Two-way Spotify transport controls
  document.getElementById('btn-prev-track').onclick = () => window.lyrixs.spotifyControl('prev');
  document.getElementById('btn-play-pause').onclick = () => window.lyrixs.spotifyControl('playPause');
  document.getElementById('btn-next-track').onclick = () => window.lyrixs.spotifyControl('next');
  document.getElementById('btn-launch-spotify').onclick = () => window.lyrixs.launchSpotify();

  document.getElementById('hero-seek-bar').addEventListener('click', (e) => {
    const sp = appState?.spotify;
    if (!sp || !sp.durationMs || appState?.usingDemo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    window.lyrixs.spotifyControl('seek', Math.round(ratio * sp.durationMs));
  });

  document.getElementById('win-min').onclick = () => window.lyrixs.windowControl('minimize');
  document.getElementById('win-max').onclick = () => window.lyrixs.windowControl('maximize');
  document.getElementById('win-close').onclick = () => window.lyrixs.windowControl('close');

  document.getElementById('input-size').addEventListener('input', (e) => {
    updateSetting({ fontSizeScale: Number(e.target.value) / 100 });
  });
  document.getElementById('btn-reset-size').onclick = () => updateSetting({ fontSizeScale: 1.0 });

  document.getElementById('input-bg-opacity').addEventListener('input', (e) => {
    updateSetting({ backdropOpacity: Number(e.target.value) });
  });
  document.getElementById('input-bg-dim').addEventListener('input', (e) => {
    updateSetting({ coverDim: Number(e.target.value) });
  });
  document.getElementById('chk-film-grain').onchange = (e) => updateSetting({ filmGrain: e.target.checked });
  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.onclick = () => updateSetting({ overlayLayout: b.dataset.layout });
  });

  document.getElementById('chk-show-lyrics').onchange = (e) => updateSetting({ showLyrics: e.target.checked });
  document.getElementById('chk-click-through').onchange = (e) => updateSetting({ clickThrough: e.target.checked });
  document.getElementById('chk-hide-paused').onchange = (e) => updateSetting({ hideWhenPaused: e.target.checked });
  document.getElementById('chk-keep-awake').onchange = (e) => updateSetting({ keepAwake: e.target.checked });
  document.getElementById('chk-track-badge').onchange = (e) => updateSetting({ showTrackBadge: e.target.checked });
  document.getElementById('chk-match-cover').onchange = (e) => updateSetting({ matchAlbumCover: e.target.checked });
  document.getElementById('chk-custom-sync').onchange = (e) => updateSetting({ customSyncEnabled: e.target.checked });

  document.getElementById('col-text').oninput = (e) => updateSetting({ colors: { text: e.target.value } });
  document.getElementById('col-highlight').oninput = (e) => updateSetting({ matchAlbumCover: false, colors: { highlight: e.target.value } });
  document.getElementById('col-secondary').oninput = (e) => updateSetting({ matchAlbumCover: false, colors: { secondary: e.target.value } });
  document.getElementById('btn-reset-colors').onclick = () => updateSetting({
    matchAlbumCover: true,
    colors: { text: '#ffffff', highlight: '#e6e8f0', secondary: '#9ea3b2' },
  });

  // Edge Lighting & Late-Night Clock controls
  document.getElementById('chk-edge-enabled').onchange = (e) => updateSetting({ edgeLighting: { enabled: e.target.checked } });
  document.querySelectorAll('.edge-mode-btn').forEach((b) => {
    b.onclick = () => updateSetting({ edgeLighting: { mode: b.dataset.edgeMode } });
  });
  document.getElementById('col-edge-custom').oninput = (e) => updateSetting({ edgeLighting: { mode: 'custom', color: e.target.value } });
  document.getElementById('input-edge-thick').addEventListener('input', (e) => updateSetting({ edgeLighting: { thickness: Number(e.target.value) } }));
  document.getElementById('input-edge-int').addEventListener('input', (e) => updateSetting({ edgeLighting: { intensity: Number(e.target.value) } }));
  document.getElementById('input-edge-speed').addEventListener('input', (e) => updateSetting({ edgeLighting: { speed: Number(e.target.value) } }));
  document.getElementById('chk-show-clock').onchange = (e) => updateSetting({ showClock: e.target.checked });

  // Extras controls
  document.querySelectorAll('.player-src-btn').forEach((b) => {
    b.onclick = () => updateSetting({ playerSource: b.dataset.playerSource });
  });
  document.getElementById('chk-audio-reactive').onchange = (e) => updateSetting({ audioReactive: e.target.checked });
  document.getElementById('chk-show-romaji').onchange = (e) => updateSetting({ showRomaji: e.target.checked });
  document.getElementById('chk-show-translation').onchange = (e) => updateSetting({ showTranslation: e.target.checked });
  document.getElementById('sel-target-lang').onchange = (e) => updateSetting({ targetLang: e.target.value });
  document.getElementById('chk-pet-enabled').onchange = (e) => updateSetting({ petCompanion: { enabled: e.target.checked } });
  document.querySelectorAll('.pet-btn').forEach((b) => {
    b.onclick = () => updateSetting({ petCompanion: { enabled: true, species: b.dataset.pet } });
  });
  document.getElementById('chk-colisten-stars').onchange = (e) => updateSetting({ showCoListenStars: e.target.checked });

  // Shareable 1080x1920 Lyric Card Export
  async function exportCurrentCard() {
    const sp = appState?.spotify || {};
    const lyrics = appState?.lyrics || MINI_DEMO;
    const posMs = computePositionMs();
    const tl = window.LyrixsStyles.findTimeline(lyrics, posMs);
    const annItem = !appState?.usingDemo && appState?.annotations && tl.lineIdx >= 0
      ? appState.annotations.items?.[tl.lineIdx]
      : null;
    const effPal = effectivePalette();
    showToast('Rendering 1080×1920 Lyric Card…');
    const dataUrl = await window.LyrixsCardExporter.generateLyricCard({
      title: appState?.usingDemo ? 'Midnight Signal' : (sp.title || 'Lyrixs'),
      artist: appState?.usingDemo ? 'Lyrixs Demo' : (sp.artist || ''),
      lyric: tl.line?.text || 'Feel every word',
      romaji: annItem?.romaji || '',
      translation: annItem?.translation || '',
      artwork: getArtworkUrl(),
      palette: effPal,
      mood: effPal.isMonochrome ? 'Velvet Noir' : 'Live Moment',
    });
    const safeName = ((sp.title || 'lyrixs-moment').replace(/[^a-z0-9-_ ]/gi, '').trim() || 'lyrixs-moment') + '.png';
    const res = await window.lyrixs.saveLyricCard(dataUrl, safeName);
    if (res?.ok) showToast('Lyric Card saved!');
    else if (!res?.canceled) showToast('Could not save card');
  }
  document.getElementById('btn-export-card').onclick = exportCurrentCard;

  // Click-to-Seek Lyrics Drawer
  const lyricsDrawer = document.getElementById('lyrics-drawer');
  function renderLyricsDrawer() {
    const listEl = document.getElementById('lyrics-lines-list');
    const lyrics = appState?.lyrics;
    if (!lyrics || !lyrics.lines?.length) {
      listEl.innerHTML = '<div class="empty-search">Play a song with synced lyrics to jump to any line.</div>';
      return;
    }
    const posMs = computePositionMs();
    const tl = window.LyrixsStyles.findTimeline(lyrics, posMs);
    listEl.innerHTML = '';
    lyrics.lines.forEach((line, i) => {
      const ann = !appState?.usingDemo && appState?.annotations?.items?.[i];
      const btn = document.createElement('button');
      btn.className = `lyric-row-btn ${i === tl.lineIdx ? 'active' : ''}`;
      btn.innerHTML = `
        <span class="lyric-ts">${fmtTime(line.startMs)}</span>
        <div class="lyric-row-text">
          <strong>${line.text}</strong>
          ${ann?.romaji ? `<small>${ann.romaji}</small>` : ''}
          ${ann?.translation ? `<em>${ann.translation}</em>` : ''}
        </div>
      `;
      btn.onclick = () => {
        if (!appState?.usingDemo) {
          window.lyrixs.spotifyControl('seek', line.startMs);
          showToast(`Jumped to ${fmtTime(line.startMs)}`);
        }
      };
      listEl.appendChild(btn);
    });
  }
  document.getElementById('btn-open-lyrics').onclick = () => {
    renderLyricsDrawer();
    lyricsDrawer.classList.remove('hidden');
  };
  document.getElementById('btn-close-lyrics').onclick = () => lyricsDrawer.classList.add('hidden');
  lyricsDrawer.onclick = (e) => { if (e.target === lyricsDrawer) lyricsDrawer.classList.add('hidden'); };

  // Auto-Mood Listening Journal
  const journalModal = document.getElementById('journal-modal');
  async function renderJournal() {
    const grid = document.getElementById('journal-grid');
    const entries = await window.lyrixs.journalList();
    if (!entries || !entries.length) {
      grid.innerHTML = '<div class="empty-search" style="grid-column:1/-1">No saved moments yet. Hit Save Moment (or Ctrl+Alt+M) while a song plays!</div>';
      return;
    }
    grid.innerHTML = '';
    entries.forEach((en) => {
      const card = document.createElement('div');
      card.className = 'journal-card';
      card.style.borderColor = en.accent ? `${en.accent}44` : undefined;
      card.innerHTML = `
        <div class="journal-head">
          ${en.artwork ? `<img src="${en.artwork}" alt="" />` : `<div class="journal-art-ph" style="background:linear-gradient(135deg,${en.accent},${en.accent2})"></div>`}
          <div style="min-width:0">
            <strong style="font-size:12.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${en.title}</strong>
            <small class="muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${en.artist}</small>
          </div>
        </div>
        <span class="journal-mood" style="color:${en.accent}">${en.mood}</span>
        ${en.lyric ? `<div class="journal-quote">“${en.lyric}”</div>` : ''}
        ${en.note ? `<div class="journal-note">${en.note}</div>` : ''}
        <div class="journal-foot">
          <span>${en.dateLabel} · ${en.timeLabel}</span>
          <button class="journal-del" title="Delete">✕</button>
        </div>
      `;
      card.querySelector('.journal-del').onclick = async () => {
        await window.lyrixs.journalDelete(en.id);
        renderJournal();
      };
      grid.appendChild(card);
    });
  }
  async function saveCurrentMoment(note = '') {
    const sp = appState?.spotify || {};
    const lyrics = appState?.lyrics || MINI_DEMO;
    const tl = window.LyrixsStyles.findTimeline(lyrics, computePositionMs());
    const ann = !appState?.usingDemo && appState?.annotations?.items?.[tl.lineIdx];
    const effPal = effectivePalette();
    await window.lyrixs.journalAdd({
      title: appState?.usingDemo ? 'Midnight Signal' : (sp.title || 'Unknown Track'),
      artist: appState?.usingDemo ? 'Lyrixs Demo' : (sp.artist || ''),
      album: sp.album || '',
      lyric: tl.line?.text || '',
      translation: ann?.translation || '',
      artwork: getArtworkUrl(),
      accent: effPal.highlight,
      accent2: effPal.accent2,
      bgDark: effPal.bgDark,
      isMonochrome: effPal.isMonochrome,
      isDarkCover: effPal.isDarkCover,
      source: sp.source || 'Spotify',
      note,
    });
    showToast('Saved moment to Mood Journal ✨');
    if (!journalModal.classList.contains('hidden')) renderJournal();
  }
  document.getElementById('btn-open-journal').onclick = () => {
    renderJournal();
    journalModal.classList.remove('hidden');
  };
  document.getElementById('btn-close-journal').onclick = () => journalModal.classList.add('hidden');
  journalModal.onclick = (e) => { if (e.target === journalModal) journalModal.classList.add('hidden'); };
  document.getElementById('btn-save-moment').onclick = () => {
    const inp = document.getElementById('journal-note-input');
    saveCurrentMoment(inp.value.trim());
    inp.value = '';
  };

  // Co-Listening Constellation Modal
  const colistenModal = document.getElementById('colisten-modal');
  const colistenCanvas = document.getElementById('colisten-canvas');
  function updateColistenUi() {
    if (!colistenInfo) return;
    document.getElementById('colisten-room-label').textContent = `Room ${colistenInfo.roomCode} · ${(colistenInfo.peers?.length || 0) + 1} listening`;
    document.getElementById('colisten-url-label').textContent = colistenInfo.url || 'Local server ready';
    const peersEl = document.getElementById('colisten-peers-list');
    if (colistenInfo.peers?.length) {
      peersEl.textContent = 'Connected stars: ' + colistenInfo.peers.map((p) => p.name).join(' · ');
    } else {
      peersEl.textContent = 'Share the link with someone on your Wi-Fi, or click + Test Star to preview.';
    }
  }
  function drawColistenConstellation(timeSec, effPal) {
    const ctx = colistenCanvas.getContext('2d');
    const w = colistenCanvas.width;
    const h = colistenCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const peers = colistenInfo?.peers || [];
    const hl = effPal?.highlight || '#e6e8f0';

    // Host star in center
    ctx.save();
    ctx.shadowColor = hl;
    ctx.shadowBlur = 24;
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.arc(cx, cy, 10 + Math.sin(timeSec * 3) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = '600 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('You', cx, cy + 24);

    // Connected friend stars
    peers.forEach((p, i) => {
      const ang = (i / Math.max(1, peers.length)) * Math.PI * 2 + timeSec * 0.28;
      const rx = 110 + (i % 2) * 65;
      const ry = 55 + (i % 2) * 16;
      const px = cx + Math.cos(ang) * rx;
      const py = cy + Math.sin(ang) * ry;

      ctx.strokeStyle = window.LyrixsPalette.rgba(hl, 0.42);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.shadowColor = effPal?.accent2 || '#fff';
      ctx.shadowBlur = 16;
      ctx.fillStyle = effPal?.accent2 || '#fff';
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e6e8f0';
      ctx.font = '500 11px "Segoe UI", sans-serif';
      ctx.fillText(p.name, px, py + 18);
    });
    ctx.restore();
  }
  document.getElementById('btn-open-colisten').onclick = async () => {
    colistenInfo = await window.lyrixs.colistenInfo();
    updateColistenUi();
    colistenModal.classList.remove('hidden');
  };
  document.getElementById('btn-close-colisten').onclick = () => colistenModal.classList.add('hidden');
  colistenModal.onclick = (e) => { if (e.target === colistenModal) colistenModal.classList.add('hidden'); };
  document.getElementById('btn-colisten-copy').onclick = () => {
    if (colistenInfo?.url) {
      navigator.clipboard?.writeText(colistenInfo.url);
      showToast('Co-Listen link copied!');
    }
  };
  document.getElementById('btn-colisten-open').onclick = () => {
    if (colistenInfo?.localUrl) window.lyrixs.openExternal(colistenInfo.localUrl);
  };
  document.getElementById('btn-colisten-sim').onclick = async () => {
    colistenInfo = await window.lyrixs.colistenAddFriend();
    updateColistenUi();
  };
  document.getElementById('btn-colisten-clear').onclick = async () => {
    colistenInfo = await window.lyrixs.colistenClear();
    updateColistenUi();
  };

  window.lyrixs.onQuickAction((action) => {
    if (action === 'save-moment') saveCurrentMoment('');
    else if (action === 'export-card') exportCurrentCard();
  });
  window.lyrixs.onCoListenUpdate((info) => {
    colistenInfo = info;
    updateColistenUi();
  });

  function nudge(deltaMs) {
    const next = Math.max(-10000, Math.min(10000, Number(settings.syncOffsetMs || 0) + deltaMs));
    updateSetting({ syncOffsetMs: next });
  }
  document.getElementById('btn-nudge-back').onclick = () => nudge(-500);
  document.getElementById('btn-nudge-minus').onclick = () => nudge(-100);
  document.getElementById('btn-nudge-reset').onclick = () => updateSetting({ syncOffsetMs: 0 });
  document.getElementById('btn-nudge-plus').onclick = () => nudge(100);
  document.getElementById('btn-nudge-fwd').onclick = () => nudge(500);
  document.getElementById('btn-refresh-lyrics').onclick = () => window.lyrixs.refreshLyrics();

  function stepStyle(dir) {
    const idx = STYLE_CATALOG.findIndex((s) => s.id === settings.style);
    const next = STYLE_CATALOG[(idx + dir + STYLE_CATALOG.length) % STYLE_CATALOG.length];
    updateSetting({ style: next.id });
  }
  document.getElementById('hero-prev').onclick = () => stepStyle(-1);
  document.getElementById('hero-next').onclick = () => stepStyle(1);

  document.querySelectorAll('.cat-tab').forEach((tab) => {
    tab.onclick = () => {
      activeCategory = tab.dataset.cat;
      document.querySelectorAll('.cat-tab').forEach((t) => t.classList.toggle('active', t === tab));
      renderStylesGrid();
    };
  });

  // Search Modal
  const searchModal = document.getElementById('search-modal');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');

  document.getElementById('btn-open-search').onclick = () => {
    setPopover(null);
    searchModal.classList.remove('hidden');
    const sp = appState?.spotify;
    if (sp?.title && !searchInput.value) {
      searchInput.value = `${sp.artist} ${sp.title}`.trim();
    }
    searchInput.focus();
  };
  document.getElementById('btn-close-search').onclick = () => searchModal.classList.add('hidden');
  searchModal.onclick = (e) => { if (e.target === searchModal) searchModal.classList.add('hidden'); };

  async function doSearch() {
    const q = searchInput.value.trim();
    if (!q) return;
    searchResults.innerHTML = '<div class="empty-search">Searching LRCLIB…</div>';
    const items = await window.lyrixs.searchLyrics(q);
    if (!items || items.length === 0) {
      searchResults.innerHTML = '<div class="empty-search">No results found. Try a shorter query.</div>';
      return;
    }
    searchResults.innerHTML = '';
    items.forEach((it) => {
      const btn = document.createElement('button');
      btn.className = 'search-item';
      btn.innerHTML = `
        <div>
          <strong>${it.title}</strong>
          <small>${it.artist}${it.album ? ` · ${it.album}` : ''} · ${fmtTime(it.durationMs)}</small>
        </div>
        <span class="sync-badge ${it.hasSynced ? '' : 'plain'}">${it.hasSynced ? 'Synced' : 'Plain'}</span>
      `;
      btn.onclick = async () => {
        await window.lyrixs.selectLyricsResult({ rawItem: it.raw });
        searchModal.classList.add('hidden');
      };
      searchResults.appendChild(btn);
    });
  }
  document.getElementById('btn-run-search').onclick = doSearch;
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });

  // Bootstrap
  window.lyrixs.getInitialState().then(async ({ settings: s, state, displays: d }) => {
    settings = s;
    appState = state;
    displays = d || [];
    await refreshPaletteIfNeeded();
    renderStylesGrid();
    syncUiToState();
    requestAnimationFrame(animate);
  });

  window.lyrixs.onSettingsUpdate((s) => {
    const wasDemo = settings?.previewDemo;
    settings = s;
    if (!wasDemo && s.previewDemo) clockBase = performance.now();
    syncUiToState();
    if (activeCategory === 'pinned') renderStylesGrid();
  });

  window.lyrixs.onStateUpdate(async (state) => {
    appState = state;
    await refreshPaletteIfNeeded();
    syncUiToState();
  });

  window.lyrixs.onDisplaysUpdate((d) => {
    displays = d || [];
    renderDisplayList();
  });
})();
