(function (global) {
  // Real-time Windows desktop audio loopback analyzer using Electron desktopCapturer + Web Audio API
  class AudioReactiveEngine {
    constructor() {
      this.ctx = null;
      this.analyser = null;
      this.stream = null;
      this.freqData = null;
      this.active = false;
      this.pulse = { bass: 0, mid: 0, treble: 0, energy: 0, active: false };
      this._smoothBass = 0;
      this._smoothMid = 0;
      this._smoothTreble = 0;
    }

    async start() {
      if (this.active) return true;
      try {
        const sourceId = await window.lyrixs.getDesktopAudioSourceId();
        if (!sourceId) return false;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
            },
          },
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
              maxWidth: 16,
              maxHeight: 16,
              maxFrameRate: 1,
            },
          },
        });
        // Drop dummy video track immediately so GPU/CPU stay near zero
        stream.getVideoTracks().forEach((t) => t.stop());
        const audioTracks = stream.getAudioTracks();
        if (!audioTracks.length) return false;

        this.stream = stream;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const src = this.ctx.createMediaStreamSource(stream);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.72;
        src.connect(this.analyser);
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
        this.active = true;
        return true;
      } catch {
        this.active = false;
        return false;
      }
    }

    stop() {
      this.active = false;
      if (this.stream) {
        this.stream.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
        this.stream = null;
      }
      if (this.ctx) {
        try { this.ctx.close(); } catch {}
        this.ctx = null;
      }
      this.analyser = null;
      this.pulse = { bass: 0, mid: 0, treble: 0, energy: 0, active: false };
    }

    sample() {
      if (!this.active || !this.analyser || !this.freqData) {
        this._smoothBass *= 0.88;
        this._smoothMid *= 0.88;
        this._smoothTreble *= 0.88;
        this.pulse = {
          bass: this._smoothBass,
          mid: this._smoothMid,
          treble: this._smoothTreble,
          energy: (this._smoothBass * 0.55 + this._smoothMid * 0.3 + this._smoothTreble * 0.15),
          active: false,
        };
        return this.pulse;
      }

      this.analyser.getByteFrequencyData(this.freqData);
      const len = this.freqData.length;
      const avg = (a, b) => {
        let sum = 0, c = 0;
        for (let i = a; i < Math.min(b, len); i++) { sum += this.freqData[i]; c++; }
        return c ? sum / (c * 255) : 0;
      };

      const rawBass = Math.min(1, avg(1, 9) * 1.45);
      const rawMid = Math.min(1, avg(9, 32) * 1.4);
      const rawTreble = Math.min(1, avg(32, 78) * 1.5);

      this._smoothBass += (rawBass - this._smoothBass) * (rawBass > this._smoothBass ? 0.52 : 0.16);
      this._smoothMid += (rawMid - this._smoothMid) * (rawMid > this._smoothMid ? 0.44 : 0.16);
      this._smoothTreble += (rawTreble - this._smoothTreble) * (rawTreble > this._smoothTreble ? 0.42 : 0.18);

      const energy = Math.min(1, this._smoothBass * 0.55 + this._smoothMid * 0.3 + this._smoothTreble * 0.15);
      this.pulse = {
        bass: this._smoothBass,
        mid: this._smoothMid,
        treble: this._smoothTreble,
        energy,
        active: true,
      };
      return this.pulse;
    }
  }

  global.LyrixsAudioReactive = AudioReactiveEngine;
})(window);
