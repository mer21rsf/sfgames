// =====================================================================
//  Marble Race — audio.js : all sounds made in code with WebAudio
//  (rolling, glass clicks, metal pings, whirlpool whoosh, plunk, fanfare,
//  cheer, countdown) + a light cheerful music loop. Starts after first tap.
// =====================================================================
const rnd = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() { this.ctx = null; this.vol = 0.9; this.musicVol = 0.35; this.last = 0; this.musicOn = false; this.nextNote = 0; this.step = 0; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.musicGain = c.createGain(); this.musicGain.gain.value = this.musicVol; this.musicGain.connect(this.master);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const white = c.createBuffer(1, c.sampleRate, c.sampleRate), wd = white.getChannelData(0); for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = white;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(); return { fl, g }; };
    this.roll = loop('bandpass', 380, 0.9); this.rumble = loop('lowpass', 140, 0.7); this.whirl = loop('bandpass', 700, 4);
  }
  suspend() { if (this.ctx) this.ctx.suspend(); }
  resume() { if (this.ctx) this.ctx.resume(); }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setMusic(v) { this.musicVol = v; if (this.musicGain) this.musicGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  tone(f, t0, dur, type = 'sine', vol = 0.2, f2 = null, dest = null) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(t0, dur, vol, type = 'highpass', f = 3000) {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(); s.buffer = this.white; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start(t0, rnd(0, .5)); s.stop(t0 + dur + 0.02);
  }
  /** glass "clack" (marble vs marble) or metal "tink" (pegs, spinners, walls) */
  click(vol, metal) {
    const c = this.ctx; if (!c) return; const now = c.currentTime;
    if (now - this.last < 0.018) return; this.last = now; vol = Math.min(0.5, vol);
    if (metal) { const f = rnd(1900, 2700); this.tone(f, now, 0.18, 'sine', vol * .6); this.tone(f * 2.76, now, 0.08, 'sine', vol * .25); }
    else { const f = rnd(2600, 4200); this.tone(f, now, 0.05, 'sine', vol * .7); this.tone(f * 1.5, now, 0.03, 'triangle', vol * .3); }
    this.noise(now, 0.025, vol * .25);
  }
  plunk() { const n = this.ctx?.currentTime; if (n == null) return; this.tone(720, n, 0.32, 'sine', .25, 160); this.tone(1400, n, 0.12, 'triangle', .08, 500); }
  thud(v) { const n = this.ctx?.currentTime; if (n == null) return; this.tone(150, n, 0.18, 'sine', Math.min(.35, .1 + v * .05), 70); this.click(.2, false); }
  beep(hi) { const n = this.ctx?.currentTime; if (n == null) return; this.tone(hi ? 880 : 440, n, hi ? .5 : .22, 'square', .09); this.tone(hi ? 1760 : 880, n, hi ? .5 : .2, 'sine', .07); }
  tap() { const n = this.ctx?.currentTime; if (n == null) return; this.tone(660, n, .08, 'triangle', .1, 990); }
  pop() { const n = this.ctx?.currentTime; if (n == null) return; this.tone(500, n, .12, 'sine', .14, 1200); }
  fanfare() { const n = this.ctx?.currentTime; if (n == null) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { this.tone(f, n + i * .12, .3, 'triangle', .16); this.tone(f / 2, n + i * .12, .3, 'sine', .08); }); this.cheer(); }
  ding() { const n = this.ctx?.currentTime; if (n == null) return; this.tone(1320, n, .35, 'sine', .1); this.tone(1980, n + .06, .3, 'sine', .06); }
  gentle() { const n = this.ctx?.currentTime; if (n == null) return; [392, 494, 587].forEach((f, i) => this.tone(f, n + i * .15, .4, 'triangle', .1)); }
  cheer() {
    const c = this.ctx; if (!c) return; const n = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.white; s.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = .6;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(.18, n + .3); g.gain.exponentialRampToValueAtTime(0.0001, n + 2.4);
    s.connect(bp); bp.connect(g); g.connect(this.master); s.start(n); s.stop(n + 2.5);
  }
  /** continuous layers, call every frame */
  update(rollAmt, whirlAmt, whirlPitch) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.roll.g.gain.setTargetAtTime(Math.min(.55, rollAmt * .12), t, .08);
    this.roll.fl.frequency.setTargetAtTime(260 + Math.min(rollAmt, 12) * 90, t, .1);
    this.rumble.g.gain.setTargetAtTime(Math.min(.5, rollAmt * .1), t, .1);
    this.whirl.g.gain.setTargetAtTime(Math.min(.35, whirlAmt * .2), t, .1);
    this.whirl.fl.frequency.setTargetAtTime(500 + whirlPitch * 1700, t, .1);
    if (this.musicOn) this.scheduleMusic();
  }
  // light, happy pentatonic loop (scheduled ahead, stops when musicOn=false)
  scheduleMusic() {
    const c = this.ctx, bpm = 112, sp = 60 / bpm / 2;
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05;
    const mel = [0, 4, 7, 9, 7, 4, 2, 4, 0, 2, 4, 7, 9, 12, 9, 7], bass = [0, 0, 7, 7, 5, 5, 7, 7];
    while (this.nextNote < c.currentTime + 0.3) {
      const i = this.step % 16, base = 392;
      if (i % 2 === 0 || Math.random() < .5) this.tone(base * Math.pow(2, mel[i] / 12), this.nextNote, sp * .9, 'triangle', .06, null, this.musicGain);
      if (i % 2 === 0) this.tone(base / 4 * Math.pow(2, bass[(i / 2) | 0] / 12), this.nextNote, sp * 1.8, 'sine', .08, null, this.musicGain);
      this.nextNote += sp; this.step++;
    }
  }
}
