(function () {
  const root = document.getElementById('overlay-root');
  const canvas = document.getElementById('lyric-canvas');
  const badge = document.getElementById('track-badge');
  const coverEl = document.getElementById('track-cover');
  const titleEl = document.getElementById('track-title');
  const artistEl = document.getElementById('track-artist');
  const clockWrap = document.getElementById('night-clock');
  const clockDateEl = document.getElementById('clock-date');
  const clockTimeEl = document.getElementById('clock-time');
  const badgeEqEl = document.getElementById('badge-eq');
  const subLineEl = document.getElementById('sub-line');
  const subRomajiEl = document.getElementById('sub-romaji');
  const subTransEl = document.getElementById('sub-translation');
  const petCanvas = document.getElementById('pet-canvas');
  const colistenStarsEl = document.getElementById('colisten-stars');

  const bgEngine = new window.LyrixsBackground(root);
  const edgeLight = new window.LyrixsEdgeLight(root, { isPreview: false });
  const pet = new window.LyrixsPet(petCanvas, { isPreview: false });
  const stage = new window.LyrixsStyles.LyricStage(canvas, { isPreview: false });

  let audioPulse = { bass: 0, mid: 0, treble: 0, energy: 0 };
  let colistenInfo = null;
  let lastOverlayFrame = 0;

  function updateClock() {
    const now = new Date();
    clockDateEl.textContent = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const h = now.getHours() % 12 || 12;
    const m = String(now.getMinutes()).padStart(2, '0');
    clockTimeEl.textContent = `${h}:${m}`;
  }
  updateClock();
  setInterval(updateClock, 10000);

  let settings = null;
  let appState = null;
  let palette = window.LyrixsPalette.DEFAULT_PALETTE;
  let lastThumb = '';
  let cursor = { x: 0, y: 0, inside: false };
  let clockBase = performance.now();

  function computePositionMs() {
    if (!appState) return 0;
    const offset = Number(settings?.syncOffsetMs || 0);
    if (appState.usingDemo) {
      const dur = appState.lyrics?.durationMs || 36000;
      return ((performance.now() - clockBase) + offset + dur * 100) % dur;
    }
    const sp = appState.spotify;
    if (!sp || !sp.hasSession) return 0;
    let pos = Number(sp.positionMs || 0);
    if (sp.status === 'Playing') {
      const elapsed = Math.max(0, Date.now() - Number(sp.lastUpdatedMs || sp.sampledAtMs || Date.now()));
      pos += elapsed;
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
  }

  function updateDomMeta() {
    if (!settings || !appState) return;
    root.classList.toggle('floating-band', settings.overlayLayout === 'floating-band' && !settings.cinemaMode);
    root.classList.toggle('subtitle-bar', settings.overlayLayout === 'subtitle-bar' && !settings.cinemaMode);
    root.classList.toggle('spotify-window', settings.overlayLayout === 'spotify-window' && !settings.cinemaMode);
    root.classList.toggle('bg-transparent', settings.backgroundMode === 'transparent');

    const sp = appState.spotify;
    const isPlaying = appState.usingDemo || (sp && sp.status === 'Playing');
    badgeEqEl.classList.toggle('playing', isPlaying);
    const shouldHide = settings.hideWhenPaused && !isPlaying;
    root.classList.toggle('hidden-paused', shouldHide);

    const isSubBar = settings.overlayLayout === 'subtitle-bar' && !settings.cinemaMode;
    const hasTrack = appState.usingDemo || (sp && sp.title);
    const showBadge = settings.showTrackBadge && hasTrack && !shouldHide && !isSubBar;
    badge.classList.toggle('hidden', !showBadge);

    const showPet = Boolean(settings.petCompanion?.enabled) && !shouldHide && !isSubBar;
    petCanvas.classList.toggle('hidden', !showPet);

    const showStars = Boolean(settings.showCoListenStars) && !shouldHide && !isSubBar && colistenInfo && colistenInfo.peers?.length > 0;
    colistenStarsEl.classList.toggle('hidden', !showStars);
    if (showStars) {
      colistenStarsEl.innerHTML = colistenInfo.peers.slice(0, 4).map((p) =>
        `<div class="star-pill"><span class="star-dot"></span><span>${p.name}</span></div>`
      ).join('');
    }

    const showClock = Boolean(settings.showClock) && (settings.overlayLayout === 'fullscreen' || settings.cinemaMode) && !shouldHide;
    clockWrap.classList.toggle('hidden', !showClock);
    if (showBadge) {
      if (appState.usingDemo) {
        titleEl.textContent = appState.lyrics?.title || 'Midnight Signal';
        artistEl.textContent = 'Lyrixs Demo Track';
        coverEl.removeAttribute('src');
        coverEl.style.background = `linear-gradient(135deg, ${palette.highlight}, ${palette.accent2})`;
      } else {
        titleEl.textContent = sp.title || '';
        artistEl.textContent = sp.artist || '';
        const coverSrc = getArtworkUrl();
        if (coverSrc) {
          coverEl.src = coverSrc;
        } else {
          coverEl.removeAttribute('src');
          coverEl.style.background = `linear-gradient(135deg, ${palette.highlight}, ${palette.accent2})`;
        }
      }
    }
  }

  function frame(now) {
    // Cap overlay smoothly to ~30fps (cuts GPU & DWM compositing load in half!)
    if (now - lastOverlayFrame < 32) {
      requestAnimationFrame(frame);
      return;
    }
    lastOverlayFrame = now;
    if (settings && appState) {
      const timeSec = now * 0.001;
      const thumb = getArtworkUrl();
      const effectivePalette = settings.matchAlbumCover
        ? palette
        : {
            ...palette,
            highlight: settings.colors?.highlight || '#e6e8f0',
            secondary: settings.colors?.secondary || '#9ea3b2',
          };

      bgEngine.render(
        settings.backgroundMode,
        settings.backdropOpacity,
        thumb,
        effectivePalette,
        timeSec,
        settings.overlayLayout,
        {
          filmGrain: settings.filmGrain !== false,
          coverDim: settings.coverDim ?? 38,
          pulse: settings.audioReactive ? audioPulse : null,
        }
      );

      const posMs = computePositionMs();
      const tl = window.LyrixsStyles.findTimeline(appState.lyrics, posMs);

      // Update Translation & Romaji subtitle lines
      const ann = appState.annotations;
      const annItem = ann && tl.lineIdx >= 0 ? ann.items?.[tl.lineIdx] : null;
      const showR = Boolean(settings.showRomaji && annItem?.romaji);
      const showT = Boolean(settings.showTranslation && annItem?.translation);
      subLineEl.classList.toggle('hidden', !(showR || showT));
      subRomajiEl.textContent = showR ? annItem.romaji : '';
      subTransEl.textContent = showT ? annItem.translation : '';

      let emptyMsg = 'Play a song on Spotify or any player';
      if (appState.spotify?.isRunning && !appState.spotify?.title) {
        emptyMsg = 'Press play to see lyrics';
      } else if (appState.lyricsStatus === 'loading') {
        emptyMsg = `Finding lyrics for "${appState.spotify?.title}"…`;
      } else if (appState.lyricsStatus === 'not-found') {
        emptyMsg = `No synced lyrics found for "${appState.spotify?.title}"`;
      }

      stage.render({
        styleId: settings.overlayLayout === 'subtitle-bar' && !settings.cinemaMode ? 'butter' : settings.style,
        lyrics: appState.lyrics,
        posMs,
        settings,
        palette: effectivePalette,
        cursor,
        timeSec,
        statusLabel: emptyMsg,
      });

      const isPlaying = appState.usingDemo || (appState.spotify && appState.spotify.status === 'Playing');
      pet.render({
        cfg: settings.petCompanion,
        isPlaying,
        palette: effectivePalette,
        pulse: settings.audioReactive ? audioPulse : null,
        timeSec,
        trackKey: `${appState.spotify?.artist}|${appState.spotify?.title}`,
      });

      edgeLight.render(settings.edgeLighting, effectivePalette, timeSec, settings.overlayLayout, settings.audioReactive ? audioPulse : null);
    }
    requestAnimationFrame(frame);
  }

  window.lyrixs.getInitialState().then(async ({ settings: s, state }) => {
    settings = s;
    appState = state;
    await refreshPaletteIfNeeded();
    updateDomMeta();
    requestAnimationFrame(frame);
  });

  window.lyrixs.onSettingsUpdate((s) => {
    const wasDemo = settings?.previewDemo;
    settings = s;
    if (!wasDemo && s.previewDemo) clockBase = performance.now();
    updateDomMeta();
  });

  window.lyrixs.onStateUpdate(async (state) => {
    appState = state;
    await refreshPaletteIfNeeded();
    updateDomMeta();
  });

  window.lyrixs.onCursorMove((pt) => {
    cursor = pt;
  });

  window.lyrixs.onAudioPulse((p) => {
    audioPulse = p;
  });

  window.lyrixs.colistenInfo().then((info) => {
    colistenInfo = info;
    updateDomMeta();
  });

  window.lyrixs.onCoListenUpdate((info) => {
    colistenInfo = info;
    updateDomMeta();
  });
})();
