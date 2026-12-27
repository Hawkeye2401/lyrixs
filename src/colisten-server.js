const http = require('http');
const os = require('os');
const { EventEmitter } = require('events');

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

const CLIENT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Lyrixs Co-Listen</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;background:#050507;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;overflow:hidden;position:relative;transition:background 1s ease}
  .aura{position:fixed;inset:-25%;filter:blur(90px);opacity:0.45;pointer-events:none;transition:background 1s ease}
  .card{position:relative;z-index:2;width:min(420px,94vw);background:rgba(12,12,18,0.68);backdrop-filter:blur(24px);border:1px solid rgba(255,255,255,0.12);border-radius:26px;padding:24px;text-align:center;box-shadow:0 24px 64px rgba(0,0,0,0.6)}
  .badge{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.08);margin-bottom:16px;color:#e6e8f0}
  .dot{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 8px #34d399}
  img{width:180px;height:180px;border-radius:18px;object-fit:cover;margin-bottom:16px;box-shadow:0 16px 40px rgba(0,0,0,0.55);background:#15151e}
  h1{font-size:20px;font-weight:700;margin-bottom:4px}
  p.artist{font-size:13px;color:rgba(255,255,255,0.62);margin-bottom:16px}
  .lyric{min-height:54px;font-size:18px;font-weight:600;line-height:1.35;color:#fff;margin-bottom:18px;padding:0 6px}
  .reactions{display:flex;justify-content:center;gap:8px;margin-bottom:16px}
  .rx{border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#fff;font-size:18px;width:42px;height:42px;border-radius:50%;cursor:pointer}
  .rx:active{transform:scale(0.92)}
  .join-row{display:flex;gap:6px;margin-top:8px}
  input{flex:1;height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.45);color:#fff;font-size:13px}
  button.send{height:36px;padding:0 14px;border-radius:10px;border:none;background:#fff;color:#050507;font-weight:700;cursor:pointer}
  .peers{margin-top:14px;font-size:12px;color:rgba(255,255,255,0.58)}
</style>
</head>
<body>
  <div id="aura" class="aura"></div>
  <div class="card">
    <div class="badge"><span class="dot"></span><span id="room">Lyrixs Co-Listen</span></div>
    <div><img id="cover" alt="" /></div>
    <h1 id="title">Waiting for music…</h1>
    <p id="artist" class="artist">Open Lyrixs &amp; press play</p>
    <div id="lyric" class="lyric"></div>
    <div class="reactions">
      <button class="rx" data-e="🔥">🔥</button>
      <button class="rx" data-e="💜">💜</button>
      <button class="rx" data-e="✨">✨</button>
      <button class="rx" data-e="😭">😭</button>
      <button class="rx" data-e="🎧">🎧</button>
    </div>
    <div class="join-row">
      <input id="name" placeholder="Your name (to appear as a star)" maxlength="20" />
      <button id="join" class="send">Join</button>
    </div>
    <div id="peers" class="peers"></div>
  </div>
<script>
  let myName = localStorage.getItem('lyrixs_peer_name') || ('Star-' + Math.floor(Math.random()*90+10));
  document.getElementById('name').value = myName;
  const es = new EventSource('/events');
  es.onmessage = (ev) => {
    const d = JSON.parse(ev.data);
    document.getElementById('room').textContent = 'Room ' + d.roomCode + ' · ' + (d.peers.length + 1) + ' listening';
    document.getElementById('title').textContent = d.title || 'Waiting for music…';
    document.getElementById('artist').textContent = d.artist || 'Press play on host';
    document.getElementById('lyric').textContent = d.lyric || '';
    if (d.artwork) document.getElementById('cover').src = d.artwork;
    const c = d.accent || '#e6e8f0';
    document.getElementById('aura').style.background = 'radial-gradient(circle at 30% 30%,' + c + ',transparent 60%)';
    document.getElementById('peers').textContent = d.peers.length ? 'Stars: ' + d.peers.map(p => p.name).join(' · ') : 'You’re in the constellation ✨';
  };
  document.getElementById('join').onclick = () => {
    myName = document.getElementById('name').value.trim() || myName;
    localStorage.setItem('lyrixs_peer_name', myName);
    fetch('/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: myName }) });
  };
  document.querySelectorAll('.rx').forEach(b => b.onclick = () => {
    fetch('/react', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: myName, emoji: b.dataset.e }) });
  });
  fetch('/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: myName }) });
</script>
</body>
</html>`;

class CoListenServer extends EventEmitter {
  constructor() {
    super();
    this.server = null;
    this.port = 4789;
    this.roomCode = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.clients = new Set();
    this.peers = new Map(); // id -> { name, song, emoji, updatedAt }
    this.reactions = [];
    this.snapshot = {
      roomCode: this.roomCode,
      title: '',
      artist: '',
      artwork: '',
      lyric: '',
      accent: '#e6e8f0',
      peers: [],
      reactions: [],
    };
  }

  start() {
    if (this.server) return this.getInfo();
    this.server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.url === '/' || req.url.startsWith('/join?')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CLIENT_HTML);
        return;
      }

      if (req.url === '/state') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(this.getInfo()));
        return;
      }

      if (req.url === '/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify(this.snapshot)}\n\n`);
        this.clients.add(res);
        req.on('close', () => this.clients.delete(res));
        return;
      }

      if (req.method === 'POST' && (req.url === '/join' || req.url === '/react')) {
        let body = '';
        req.on('data', (chunk) => { body += chunk; if (body.length > 4096) req.destroy(); });
        req.on('end', () => {
          try {
            const data = JSON.parse(body || '{}');
            const name = String(data.name || 'Friend').slice(0, 20);
            if (req.url === '/join') {
              const id = `${req.socket.remoteAddress || 'lan'}-${name}`;
              this.peers.set(id, {
                id,
                name,
                song: data.song || this.snapshot.title || 'Listening together',
                emoji: '✦',
                updatedAt: Date.now(),
              });
              this._syncSnapshotAndBroadcast();
              this.emit('update', this.getInfo());
            } else if (req.url === '/react') {
              const rx = {
                id: `${Date.now()}-${Math.random()}`,
                name,
                emoji: String(data.emoji || '✨').slice(0, 4),
                at: Date.now(),
              };
              this.reactions.push(rx);
              this.reactions = this.reactions.slice(-12);
              this._syncSnapshotAndBroadcast();
              this.emit('reaction', rx);
              this.emit('update', this.getInfo());
            }
          } catch {
            // ignore bad json
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        });
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    this.server.on('error', () => {
      // Try random free port if 4789 is occupied
      this.server.listen(0, '0.0.0.0');
    });

    this.server.listen(this.port, '0.0.0.0', () => {
      const addr = this.server.address();
      if (addr && typeof addr === 'object') this.port = addr.port;
      this.emit('update', this.getInfo());
    });

    return this.getInfo();
  }

  addSimulatedFriend() {
    const names = ['Mira', 'Kaito', 'Nova', 'Zane', 'Sora', 'Elena'];
    const name = names[this.peers.size % names.length];
    const id = `sim-${name}-${Date.now()}`;
    this.peers.set(id, {
      id,
      name,
      song: this.snapshot.title || 'Same track',
      emoji: '🎧',
      simulated: true,
      updatedAt: Date.now(),
    });
    this._syncSnapshotAndBroadcast();
    this.emit('update', this.getInfo());
    return this.getInfo();
  }

  clearPeers() {
    this.peers.clear();
    this.reactions = [];
    this._syncSnapshotAndBroadcast();
    this.emit('update', this.getInfo());
    return this.getInfo();
  }

  updateHostState(partial) {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
      roomCode: this.roomCode,
    };
    this._syncSnapshotAndBroadcast();
  }

  _syncSnapshotAndBroadcast() {
    // Prune stale non-simulated peers (>10 min)
    const now = Date.now();
    for (const [k, v] of this.peers.entries()) {
      if (!v.simulated && now - v.updatedAt > 600000) this.peers.delete(k);
    }
    this.snapshot.peers = Array.from(this.peers.values());
    this.snapshot.reactions = this.reactions.slice(-6);
    const payload = `data: ${JSON.stringify(this.snapshot)}\n\n`;
    for (const c of this.clients) {
      try { c.write(payload); } catch { this.clients.delete(c); }
    }
  }

  getInfo() {
    const ip = getLanIp();
    return {
      running: Boolean(this.server && this.server.listening),
      roomCode: this.roomCode,
      port: this.port,
      url: `http://${ip}:${this.port}`,
      localUrl: `http://127.0.0.1:${this.port}`,
      peers: Array.from(this.peers.values()),
      reactions: this.reactions.slice(-6),
    };
  }

  stop() {
    for (const c of this.clients) {
      try { c.end(); } catch {}
    }
    this.clients.clear();
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
}

module.exports = { CoListenServer };
