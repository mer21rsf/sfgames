// audio.js — every sound is synthesised with WebAudio (no sound files needed, works offline).
// iPhone/iPad: audio only starts after the first tap, so unlock() is called from "Tap to Start".

class AudioFx {
  constructor() {
    this.ctx = null;
    this.sfxVol = 0.8;
    this.musicVol = 0.35;
    this.musicOn = false;
    this.whistleNode = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      comp.connect(this.master);
      this.sfx = this.ctx.createGain(); this.sfx.connect(comp);
      this.music = this.ctx.createGain(); this.music.connect(comp);
      this.setVolumes(this.sfxVol, this.musicVol);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    // iOS needs a sound started inside the tap to fully unlock
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    g.gain.value = 0.0001; o.connect(g); g.connect(this.ctx.destination); o.start(); o.stop(this.ctx.currentTime + 0.02);
  }

  setVolumes(sfx, music) {
    this.sfxVol = sfx; this.musicVol = music;
    if (!this.ctx) return;
    this.sfx.gain.value = sfx;
    this.music.gain.value = music * 0.5;
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  get t() { return this.ctx ? this.ctx.currentTime : 0; }

  tone(freq, dur, { type = 'sine', vol = 0.3, when = 0, slide = null, attack = 0.005, dest = null } = {}) {
    if (!this.ctx) return;
    const t0 = this.t + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.sfx);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }

  noise(dur, { type = 'lowpass', f0 = 1000, f1 = null, q = 1, vol = 0.4, when = 0, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const t0 = this.t + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
  }

  click() { this.tone(660, 0.08, { type: 'triangle', vol: 0.25 }); this.tone(990, 0.06, { type: 'sine', vol: 0.15, when: 0.03 }); }
  select() { this.tone(520, 0.1, { type: 'triangle', vol: 0.25, slide: 780 }); }
  place() { this.tone(300, 0.12, { type: 'square', vol: 0.12, slide: 200 }); this.noise(0.15, { f0: 900, vol: 0.15 }); }
  rotate() { this.tone(400, 0.12, { type: 'triangle', vol: 0.2, slide: 600 }); }
  error() { this.tone(220, 0.15, { type: 'square', vol: 0.12 }); this.tone(180, 0.2, { type: 'square', vol: 0.12, when: 0.12 }); }
  aim() { this.tone(1200, 0.04, { type: 'sine', vol: 0.08 }); }
  turn() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.2, when: i * 0.09 })); }

  cannon() {
    this.noise(0.5, { f0: 2500, f1: 200, vol: 0.55 });
    this.tone(90, 0.35, { type: 'sine', vol: 0.6, slide: 40 });
  }

  launch() {
    this.noise(1.0, { type: 'bandpass', f0: 400, f1: 2400, q: 0.7, vol: 0.35, attack: 0.05 });
  }

  /** Falling whistle while the missile flies */
  whistle(dur) {
    this.tone(1900, dur, { type: 'sine', vol: 0.09, slide: 500, attack: 0.15 });
  }

  boom(big = false) {
    this.noise(big ? 2.2 : 1.4, { f0: 3000, f1: 80, vol: 0.9, attack: 0.002 });
    this.tone(70, big ? 1.4 : 0.9, { type: 'sine', vol: 0.9, slide: 28 });
    this.tone(140, 0.4, { type: 'triangle', vol: 0.3, slide: 50 });
    if (big) {
      this.noise(1.6, { f0: 1500, f1: 100, vol: 0.5, when: 0.35 });
      this.tone(55, 1.2, { type: 'sine', vol: 0.6, slide: 25, when: 0.3 });
    }
  }

  splash() {
    this.noise(0.9, { type: 'highpass', f0: 600, f1: 2500, vol: 0.45, attack: 0.01 });
    this.noise(0.6, { type: 'bandpass', f0: 1200, f1: 300, q: 0.8, vol: 0.3 });
    for (let i = 0; i < 5; i++) this.tone(900 + Math.random() * 900, 0.08, { vol: 0.06, when: 0.3 + i * 0.07 + Math.random() * 0.05, slide: 1600 });
  }

  sunk() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.22, when: 0.1 + i * 0.22 }));
    for (let i = 0; i < 8; i++) this.tone(300 + Math.random() * 500, 0.1, { vol: 0.07, when: 0.5 + i * 0.12, slide: 900 }); // bubbles
  }

  win() {
    const notes = [523, 659, 784, 1047, 784, 1047, 1319];
    notes.forEach((f, i) => this.tone(f, 0.28, { type: 'triangle', vol: 0.25, when: i * 0.13 }));
    for (let i = 0; i < 6; i++) this.noise(0.4, { type: 'bandpass', f0: 3000, f1: 800, vol: 0.12, when: 1 + i * 0.25 });
  }

  lose() {
    [392, 349, 330, 392].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.2, when: i * 0.2 }));
  }

  // ---------- light background music: a gentle generated sea-shanty loop ----------
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const base = 220;
    const chords = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]];
    let step = 0;
    let next = this.t + 0.1;
    const beat = 0.32;
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (next < this.t + 0.4) {
        const when = next - this.t;
        const bar = Math.floor(step / 8) % chords.length;
        const ch = chords[bar];
        if (step % 4 === 0) this.tone(base / 2 * Math.pow(2, ch[0] / 12), beat * 3.5, { type: 'triangle', vol: 0.16, when, dest: this.music, attack: 0.02 });
        if (step % 2 === 0 || Math.random() < 0.3) {
          const n = scale[Math.floor(Math.random() * scale.length)];
          this.tone(base * Math.pow(2, n / 12), beat * 1.2, { type: 'sine', vol: 0.09, when, dest: this.music, attack: 0.01 });
        }
        if (step % 8 === 4) ch.forEach(n => this.tone(base * Math.pow(2, n / 12), beat * 2, { type: 'triangle', vol: 0.04, when, dest: this.music, attack: 0.03 }));
        step++;
        next += beat;
      }
    }, 100);
  }

  stopMusic() {
    this.musicOn = false;
    clearInterval(this.musicTimer);
  }
}

export const audio = new AudioFx();
