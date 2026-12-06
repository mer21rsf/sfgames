// All sounds are made in code with Web Audio — no sound files needed.
// iPhone/iPad: audio can only start after the first tap, so call unlock() from a tap handler.

export class Audio {
  constructor() { this.ctx = null; this.sfxVol = 0.7; this.musicVol = 0.35; this.musicOn = false; this._musicTimer = null; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain(); this.sfx.connect(this.master);
      this.mus = this.ctx.createGain(); this.mus.connect(this.master);
      this.setVolumes(this.sfxVol, this.musicVol);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setVolumes(sfx, music) {
    this.sfxVol = sfx; this.musicVol = music;
    if (this.ctx) { this.sfx.gain.value = sfx; this.mus.gain.value = music * 0.5; }
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = 0, bus } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, { vol = 0.2, at = 0, hp = 1200 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.sfx); src.start(t);
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'click': this.tone(880, 0.06, { type: 'triangle', vol: 0.15 }); break;
      case 'select': this.tone(660, 0.07, { type: 'triangle', vol: 0.18, slide: 1.3 }); break;
      case 'play': case 'deal': this.noise(0.09, { vol: 0.35, hp: 2500 }); this.tone(520, 0.08, { type: 'triangle', vol: 0.12, at: 0.02 }); break;
      case 'draw': case 'flip': this.noise(0.07, { vol: 0.3, hp: 3000 }); this.tone(700, 0.06, { type: 'sine', vol: 0.1, slide: 1.4 }); break;
      case 'meld': [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, { type: 'triangle', vol: 0.18, at: i * 0.06 })); break;
      case 'pass': this.tone(330, 0.15, { type: 'sine', vol: 0.18, slide: 0.7 }); break;
      case 'knock': this.tone(180, 0.06, { type: 'square', vol: 0.12 }); this.tone(180, 0.06, { type: 'square', vol: 0.12, at: 0.1 }); break;
      case 'chip': [0, 0.05, 0.1].forEach(a => this.tone(2400 + Math.random() * 600, 0.04, { type: 'square', vol: 0.05, at: a })); break;
      case 'good': [659, 880].forEach((f, i) => this.tone(f, 0.14, { type: 'triangle', vol: 0.2, at: i * 0.08 })); break;
      case 'miss': this.tone(400, 0.18, { type: 'sawtooth', vol: 0.08, slide: 0.6 }); break;
      case 'magic': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, { type: 'sine', vol: 0.15, at: i * 0.05 })); break;
      case 'fish': this.tone(300, 0.25, { type: 'sine', vol: 0.2, slide: 2.2 }); this.noise(0.2, { vol: 0.1, hp: 600, at: 0.05 }); break;
      case 'turn': this.tone(988, 0.1, { type: 'sine', vol: 0.16 }); this.tone(1319, 0.14, { type: 'sine', vol: 0.14, at: 0.09 }); break;
      case 'error': this.tone(220, 0.12, { type: 'square', vol: 0.08 }); this.tone(196, 0.16, { type: 'square', vol: 0.08, at: 0.1 }); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.22, at: i * 0.11 })); break;
      case 'lose': [523, 466, 440].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.16, at: i * 0.15 })); break;
    }
  }

  // Cheerful little looping tune (very quiet by default).
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const chords = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
    let bar = 0;
    const tick = () => {
      if (!this.musicOn) return;
      const ch = chords[bar % 4];
      for (let i = 0; i < 8; i++) {
        const f = ch[[0, 1, 2, 1, 0, 2, 1, 2][i]] * 2;
        this.tone(f, 0.22, { type: 'triangle', vol: 0.12, at: i * 0.25, bus: this.mus });
      }
      this.tone(ch[0] / 2, 1.9, { type: 'sine', vol: 0.12, bus: this.mus });
      bar++;
      this._musicTimer = setTimeout(tick, 2000);
    };
    tick();
  }
  stopMusic() { this.musicOn = false; clearTimeout(this._musicTimer); }
}
