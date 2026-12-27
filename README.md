# Lyrixs

A real-time, word-by-word synchronized desktop lyrics overlay, album-art backdrop engine, and ambient edge-lighting studio for **Spotify on Windows** — no API keys or login required.

## Features

- **Zero-Config Spotify Integration (Windows)** — Reads live track metadata, album art, playback state, and timeline via Windows Media Session (GSMTC) — works with both the Microsoft Store and standalone Spotify apps.
- **Two-Way Playback Control** — Control Spotify directly from Lyrixs with **Prev / Play-Pause / Next**, a **clickable seek bar**, and global Windows hotkeys.
- **Spotify Window Frame Mode** — Wraps album-matched ambient neon edge lighting and lyrics around your live Spotify window itself (moving/resizing with it and hiding cleanly when minimized).
- **12 Animated Lyric Styles**
  - *Kinetic type:* **Silk**, **Fisheye**, **Wall**, **Ship**, **Butter**, **Slot Machine**
  - *Motion scenes:* **Codestyle**, **Constellation**, **Branches**
  - *Magnetic (cursor-reactive):* **Magnetic Rose**, **Vinyl Record**
  - *Native design:* **Native Messages**
- **Album-Cover Backgrounds & Adaptive App Theme**
  - Fetches crisp **1000×1000** album art automatically (iTunes Search API with Deezer fallback) and falls back to the Windows thumbnail.
  - **Liquid Mesh** (Apple Music–style counter-rotating blurred artwork), **Reeded Glass**, **Cover Spotlight**, **Vinyl Stage**, **Ambient Glow**, **Obsidian Aurora**, **Starfield Glass**, and **Transparent** overlay modes — plus **Readability Dim** and **Film Grain**.
  - Entire studio UI dynamically shifts colors to match each album cover — including pitch-black monochrome themes for black/white covers.
- **Ambient Screen-Edge Lighting & Late-Night Clock**
  - Continuous glowing perimeter border synced to the album cover (or Rainbow Spectrum / Custom tint) with thickness, brightness, and flow speed sliders.
  - Optional minimalist date & translucent clock for fullscreen **Cinema Mode**.
- **Smart Synced Lyrics** — Powered by [LRCLIB](https://lrclib.net/) with word-level enhanced LRC support, syllable-weighted animation for line-synced LRC, **click-to-seek lyrics drawer**, **live translation & instant Hangul/Kana Romaji**, local caching, manual search/switch, and ±0.1 s / ±0.5 s timing nudge.
- **Audio-Reactive Bass Pulse & WebGL Shader** — Real-time Windows desktop audio loopback (Web Audio FFT) drives a GPU **Fluid Shader** background, pulsing edge lighting, and the **Desktop Music Pet**.
- **Desktop Pet Companion** — Animated **Cat**, **Ghost**, **Bot**, or **Orb** that wears headphones, dances to live bass, and sleeps peacefully when paused.
- **Co-Listening Constellation** — Zero-setup local LAN room (`http://<ip>:4789`) with live lyric/track sharing, emoji reactions, and orbiting friend star nodes.
- **Auto-Mood Listening Journal** — One-click (`Ctrl+Alt+M`) scrapbook saving album art, lyric quotes, auto-detected mood auras, timestamps, and notes.
- **Shareable 1080×1920 Lyric Cards** — One-click (`Ctrl+Alt+K`) PNG Story card exporter.
- **Subtitle Bar & Multi-Player Support** — Compact taskbar pill mode (`Subtitle Bar`) plus **All Players (Auto)** detection (Spotify, Apple Music, YouTube Music, Tidal, Chrome, Edge, VLC).

## Global Hotkeys

| Action | Shortcut |
|---|---|
| Toggle Cinema Mode | `Ctrl + Alt + C` |
| Play / Pause | `Ctrl + Alt + Space` |
| Previous / Next Track | `Ctrl + Alt + ←` / `→` |
| Toggle Edge Lighting | `Ctrl + Alt + E` |
| Show / Hide Desktop Lyrics | `Ctrl + Alt + L` |
| Cycle Background Mode | `Ctrl + Alt + B` |
| Cycle Lyric Style | `Ctrl + Alt + S` |
| Save Moment to Mood Journal | `Ctrl + Alt + M` |
| Export 1080×1920 Lyric Card | `Ctrl + Alt + K` |

## Getting Started

### Run from Source
```bash
npm install
npm start
```
*(Or double-click `Launch Lyrixs.bat` on Windows.)*

### Build Standalone Windows `.exe`
```bash
npm run build:portable
```
Outputs `dist/Lyrixs.exe`.

> **Note:** On Windows npm v11+, if Electron's postinstall script is blocked, run `node node_modules/electron/install.js` once before `npm start`.

## Requirements
- Windows 10 (22H2+) or Windows 11
- Spotify desktop app (Microsoft Store or standalone)
- Node.js 18+ (only needed to run/build from source)

## License
MIT
