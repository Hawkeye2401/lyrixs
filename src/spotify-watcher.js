const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const path = require('path');

class SpotifyWatcher extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.stopped = false;
    this.buffer = '';
    this.restartTimer = null;
    this.lastState = {
      isRunning: false,
      hasSession: false,
      source: '',
      status: 'Stopped',
      title: '',
      artist: '',
      album: '',
      positionMs: 0,
      durationMs: 0,
      lastUpdatedMs: Date.now(),
      sampledAtMs: Date.now(),
      windowTitle: '',
      windowRect: null,
      isForeground: false,
      isMinimized: false,
      thumbnail: '',
    };
  }

  start() {
    this.stopped = false;
    this._spawn();
  }

  _spawn() {
    if (this.stopped || this.proc) return;
    let scriptPath = path.join(__dirname, 'spotify-bridge.ps1');
    if (scriptPath.includes('app.asar')) {
      scriptPath = scriptPath.replace('app.asar', 'app.asar.unpacked');
    }

    this.proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      }
    );

    this.buffer = '';

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (line.startsWith('STATE:')) {
          try {
            const parsed = JSON.parse(line.slice(6));
            this.lastState = this._normalize(parsed);
            this.emit('update', this.lastState);
          } catch {
            // ignore malformed JSON chunk
          }
        }
      }
    });

    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', () => {
      // suppress noisy PowerShell warnings
    });

    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopped) {
        this.restartTimer = setTimeout(() => this._spawn(), 2000);
      }
    });

    this.proc.on('error', () => {
      this.proc = null;
      if (!this.stopped) {
        this.restartTimer = setTimeout(() => this._spawn(), 3000);
      }
    });
  }

  _normalize(raw) {
    const now = Date.now();
    let title = raw.title || '';
    let artist = raw.artist || '';
    const windowTitle = raw.windowTitle || '';

    // Fallback parsing from Spotify window title ("Artist - Title")
    if ((!title || !artist) && windowTitle && windowTitle !== 'Spotify' && windowTitle !== 'Spotify Free' && windowTitle !== 'Spotify Premium') {
      const sep = windowTitle.indexOf(' - ');
      if (sep > 0) {
        if (!artist) artist = windowTitle.slice(0, sep).trim();
        if (!title) title = windowTitle.slice(sep + 3).trim();
      }
    }

    return {
      isRunning: Boolean(raw.isRunning),
      hasSession: Boolean(raw.hasSession),
      source: raw.source || '',
      status: raw.status || 'Stopped',
      title,
      artist,
      album: raw.album || '',
      positionMs: Number.isFinite(raw.positionMs) ? raw.positionMs : 0,
      durationMs: Number.isFinite(raw.durationMs) ? raw.durationMs : 0,
      lastUpdatedMs: Number.isFinite(raw.lastUpdatedMs) ? raw.lastUpdatedMs : now,
      sampledAtMs: Number.isFinite(raw.sampledAtMs) ? raw.sampledAtMs : now,
      windowTitle,
      windowRect: raw.windowRect || null,
      isForeground: Boolean(raw.isForeground),
      isMinimized: Boolean(raw.isMinimized),
      thumbnail: raw.thumbnail || '',
      error: raw.error || null,
    };
  }

  sendCommand(cmd) {
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) return false;
    try {
      this.proc.stdin.write(`${cmd}\n`);
      return true;
    } catch {
      return false;
    }
  }

  getState() {
    return this.lastState;
  }

  stop() {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }
}

module.exports = { SpotifyWatcher };
