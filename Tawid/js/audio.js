// All sounds are made with WebAudio (no sound files).
let ctx = null, master = null, on = true;
export function unlock() { if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A(); master = ctx.createGain(); master.gain.value = on ? .5 : 0; master.connect(ctx.destination); }
export function setOn(v) { on = v; if (master) master.gain.value = v ? .5 : 0; }
function tone(f, d, type = 'square', vol = .2, slide = 0, delay = 0) {
  if (!ctx || !on) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(master); o.start(t); o.stop(t + d + .02);
}
function noise(d, vol = .3, freq = 800, delay = 0) {
  if (!ctx || !on) return; const t = ctx.currentTime + delay, n = ctx.sampleRate * d, buf = ctx.createBuffer(1, n, ctx.sampleRate), a = buf.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
export const sfx = {
  hop: () => tone(520 + Math.random() * 60, .07, 'square', .07, 260),
  bump: () => tone(140, .08, 'square', .08, -40),
  coin: () => { tone(988, .08, 'square', .1); tone(1319, .18, 'square', .1, 0, .07); },
  squash: () => { noise(.25, .45, 500); tone(120, .25, 'sawtooth', .15, -80); },
  splash: () => { noise(.5, .35, 1800); tone(400, .3, 'sine', .12, -300); },
  train: () => { noise(.6, .5, 300); tone(90, .5, 'sawtooth', .2, -40); },
  bell: () => { for (let i = 0; i < 4; i++) tone(1480, .12, 'triangle', .12, 0, i * .3); },
  eagle: () => { tone(1800, .5, 'sawtooth', .08, -1100); },
  eaglewarn: () => { tone(1500, .35, 'triangle', .05, -700); },
  best: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, .18, 'square', .1, 0, i * .1)); },
  buy: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .14, 'triangle', .12, 0, i * .08)); },
  click: () => tone(700, .05, 'triangle', .08),
};
