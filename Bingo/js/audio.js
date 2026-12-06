// =====================================================================
//  Bingo Party — sound. Every effect and the music are made in code
//  with the Web Audio API (no sound files needed, fully offline).
//  The number announcer uses the device's built-in speech voice.
//  iPhone/iPad: audio only starts after the first tap (unlock()).
// =====================================================================

const FIL_ONES = ['', 'isa', 'dalawa', 'tatlo', 'apat', 'lima', 'anim', 'pito', 'walo', 'siyam'];
const FIL_TENS = ['', 'sampu', 'dalawampu', 'tatlumpu', 'apatnapu', 'limampu', 'animnapu', 'pitumpu'];

/** Filipino number words 1..99 (e.g. 75 -> "pitumpu't lima"). */
export function filipinoNumber(n) {
  if (n < 10) return FIL_ONES[n];
  if (n === 10) return 'sampu';
  if (n < 20) return 'labing-' + FIL_ONES[n - 10];
  const t = Math.floor(n / 10), o = n % 10;
  if (!o) return FIL_TENS[t];
  return `${FIL_TENS[t]}'t ${FIL_ONES[o]}`;
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.sfxVol = 0.8;
    this.musicVol = 0.4;
    this.voiceOn = true;
    this.lang = 'en';
    this.musicOn = false;
    this._musicTimer = null;
    this._step = 0;
  }

  /** Must be called from a tap/click (iOS rule). Safe to call many times. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.connect(this.master);
        this.musicGain = this.ctx.createGain();
        this.musicGain.connect(this.master);
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      // Wake up speech on iOS with a silent utterance during the tap.
      if (window.speechSynthesis && !this._speechWoken) {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        window.speechSynthesis.speak(u);
        this._speechWoken = true;
      }
    } catch { /* audio is optional */ }
  }

  setVolumes(sfx, music) { this.sfxVol = sfx; this.musicVol = music; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.sfxVol;
    this.musicGain.gain.value = this.musicVol * 0.35;
  }

  suspend() { try { this.ctx && this.ctx.suspend(); window.speechSynthesis && window.speechSynthesis.cancel(); } catch {} }
  resume() { try { this.ctx && this.ctx.resume(); } catch {} }

  // ---------- building blocks ----------
  _tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = 0, attack = 0.01, dest } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noise(dur, { vol = 0.2, at = 0, freq = 2000 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t);
  }

  // ---------- sound effects ----------
  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'tap': this._tone(660, 0.08, { type: 'triangle', vol: 0.2 }); break;
      case 'daub': this._tone(520, 0.12, { type: 'sine', vol: 0.35, slide: 380 }); this._noise(0.06, { vol: 0.08, freq: 3000 }); break;
      case 'undaub': this._tone(500, 0.1, { type: 'sine', vol: 0.2, slide: -200 }); break;
      case 'ball':
        this._noise(0.35, { vol: 0.12, freq: 800 });
        this._tone(880, 0.25, { type: 'triangle', vol: 0.25, at: 0.25 });
        this._tone(1320, 0.35, { type: 'sine', vol: 0.18, at: 0.32 });
        break;
      case 'tick': this._tone(1000, 0.05, { type: 'square', vol: 0.06 }); break;
      case 'count': this._tone(740, 0.18, { type: 'triangle', vol: 0.3 }); break;
      case 'go': this._tone(988, 0.35, { type: 'triangle', vol: 0.35 }); this._tone(1318, 0.4, { type: 'sine', vol: 0.2, at: 0.05 }); break;
      case 'oops': this._tone(330, 0.25, { type: 'sine', vol: 0.3, slide: -120 }); this._tone(262, 0.3, { type: 'sine', vol: 0.25, at: 0.2, slide: -80 }); break;
      case 'near': [784, 988].forEach((f, i) => this._tone(f, 0.15, { type: 'triangle', vol: 0.2, at: i * 0.1 })); break;
      case 'bingo':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, 0.3, { type: 'triangle', vol: 0.3, at: i * 0.09 }));
        this._noise(0.8, { vol: 0.15, at: 0.45, freq: 5000 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.45, { type: 'square', vol: 0.12, at: i * 0.15 }));
        [1047, 1319, 1568].forEach((f, i) => this._tone(f, 0.7, { type: 'triangle', vol: 0.25, at: 0.65 + i * 0.12 }));
        break;
      case 'lose': [523, 494, 523, 659].forEach((f, i) => this._tone(f, 0.3, { type: 'triangle', vol: 0.2, at: i * 0.18 })); break;
      case 'join': this._tone(600, 0.12, { type: 'triangle', vol: 0.2 }); this._tone(900, 0.18, { type: 'triangle', vol: 0.2, at: 0.1 }); break;
      case 'firework': this._tone(300 + Math.random() * 400, 0.5, { type: 'sine', vol: 0.08, slide: 800 }); this._noise(0.4, { vol: 0.2, at: 0.45, freq: 1500 }); break;
      default: break;
    }
  }

  // ---------- announcer ----------
  announce(letter, num) {
    if (!this.voiceOn || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const words = this.lang === 'fil' ? `${letter}... ${filipinoNumber(num)}` : `${letter}... ${num}`;
      const u = new SpeechSynthesisUtterance(words);
      u.rate = 0.9; u.pitch = 1.25; u.volume = Math.min(1, this.sfxVol + 0.2);
      const voices = window.speechSynthesis.getVoices();
      const want = this.lang === 'fil' ? /^(fil|tl)/i : /^en/i;
      const v = voices.find(x => want.test(x.lang) && x.localService) || voices.find(x => want.test(x.lang));
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = this.lang === 'fil' ? 'fil-PH' : 'en-US';
      window.speechSynthesis.speak(u);
    } catch {}
  }

  say(text) {
    if (!this.voiceOn || !window.speechSynthesis) return;
    try { const u = new SpeechSynthesisUtterance(text); u.pitch = 1.3; u.rate = 1; window.speechSynthesis.speak(u); } catch {}
  }

  // ---------- music: a bouncy little loop made of notes ----------
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const bpm = 112, step = 60 / bpm / 2;
    // C – Am – F – G, playful bass + melody
    const chords = [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]];
    const melody = [72, 76, 79, 76, 77, 76, 74, 72, 69, 72, 76, 72, 74, 71, 67, 71];
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    this._next = this.ctx.currentTime + 0.1;
    const schedule = () => {
      if (!this.musicOn || !this.ctx) return;
      while (this._next < this.ctx.currentTime + 0.4) {
        const s = this._step % 32;
        const chord = chords[Math.floor(s / 8)];
        const at = this._next - this.ctx.currentTime;
        if (s % 2 === 0) this._tone(midi(chord[0] - 12 + (s % 4 === 2 ? 7 : 0)), step * 1.6, { type: 'triangle', vol: 0.5, at, dest: this.musicGain });
        if (s % 4 === 1) chord.forEach(n => this._tone(midi(n), step * 0.9, { type: 'sine', vol: 0.12, at, dest: this.musicGain }));
        const mel = melody[s % 16];
        if (s % 2 === 0 && (s % 16) !== 14) this._tone(midi(mel), step * 1.5, { type: 'square', vol: 0.06, at, dest: this.musicGain });
        this._step++;
        this._next += step;
      }
      this._musicTimer = setTimeout(schedule, 100);
    };
    schedule();
  }

  stopMusic() { this.musicOn = false; clearTimeout(this._musicTimer); }
}

export const audio = new AudioEngine();
