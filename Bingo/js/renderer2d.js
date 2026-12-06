// =====================================================================
//  Bingo Party — 2D Anime Classic renderer (Canvas 2D, no libraries).
//  Cel-shaded look with bold outlines, an original big-eyed caller
//  character ("Mimi"), a bouncing ball globe, speed lines, sparkles,
//  parallax clouds and emotion pop-ups. Also the safe fallback style.
// =====================================================================

const TAU = Math.PI * 2;
const INK = '#2a1b3d';

export default class Renderer2D {
  constructor(container, { quality = 'medium' } = {}) {
    this.container = container;
    this.quality = quality;
    this.view = null;
    this.paused = false;
    this.balls = [];         // little balls tumbling in the globe
    this.current = null;     // {num,label,color,t}
    this.tray = [];          // last balls resting on the shelf
    this.emote = null;       // {text,t}
    this.sparkles = [];
    this.clouds = [];
    this.mood = 'idle';      // idle | surprised | happy | cheer | sad
    this.moodT = 0;
    this.time = 0;
  }

  async init() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.container.prepend(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    for (let i = 0; i < 14; i++) this.balls.push(this._newBall(i));
    for (let i = 0; i < 6; i++) this.clouds.push({ x: Math.random(), y: 0.08 + Math.random() * 0.35, s: 0.6 + Math.random() * 0.8, v: 0.004 + Math.random() * 0.01, layer: i % 2 });
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);
    this.resize();
    this._last = performance.now();
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  _newBall(i) {
    const colors = ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff'];
    const a = Math.random() * TAU, r = Math.random() * 0.6;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.6, c: colors[i % 5] };
  }

  resize() {
    const r = this.container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.5 : 2);
    this.w = Math.max(10, r.width); this.h = Math.max(10, r.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.dpr = dpr;
  }

  setQuality(q) { this.quality = q; this.resize(); }
  pause() { this.paused = true; }
  resume() { this.paused = false; this._last = performance.now(); }

  /** Called whenever the game view changes (cheap: just remembers it). */
  setView(view) {
    const first = !this.view || this.view.round !== view.round;
    this.view = view;
    if (first) {
      // Restore without animation (joining mid-game or switching styles).
      const s = view.called;
      this.tray = s.slice(-5, -1).reverse().map(n => ({ num: n, label: this._label(n), color: this._color(n) }));
      const last = s[s.length - 1];
      this.current = last ? { num: last, label: this._label(last), color: this._color(last), t: 99 } : null;
      this.mood = 'idle';
    }
  }

  _label(n) { const v = this.view; const span = v.settings.cardType === 'mini' ? 10 : 15; const L = v.settings.cardType === 'mini' ? 'FUN' : 'BINGO'; return L[Math.floor((n - 1) / span)] || ''; }
  _color(n) { const span = this.view.settings.cardType === 'mini' ? 10 : 15; return ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff'][Math.floor((n - 1) / span) % 5]; }

  onBall(num, label, color) {
    if (this.current && this.current.t > 0.2) {
      this.tray.unshift({ num: this.current.num, label: this.current.label, color: this.current.color });
      this.tray = this.tray.slice(0, 4);
    }
    this.current = { num, label, color, t: 0 };
    this.mood = 'surprised'; this.moodT = 0;
    this.emote = { text: '!', t: 0 };
    for (const b of this.balls) { b.vx += (Math.random() - 0.5) * 4; b.vy += (Math.random() - 0.5) * 4; }
    this._sparkleBurst(this.w * 0.53, this.h * 0.42, 14);
  }

  onDaub() { if (Math.random() < 0.5) this.emote = { text: '♪', t: 0 }; }
  onCountdown(n) { this.emote = { text: n > 0 ? String(n) : '★', t: 0 }; this.mood = n > 0 ? 'idle' : 'happy'; this.moodT = 0; }

  celebrate(kind) {
    this.mood = kind === 'me' ? 'cheer' : 'happy'; this.moodT = 0;
    this.emote = { text: kind === 'me' ? '♥' : '★', t: 0 };
    this._sparkleBurst(this.w * 0.5, this.h * 0.5, 40);
  }

  _sparkleBurst(x, y, n) {
    const k = this.quality === 'low' ? 0.4 : 1;
    for (let i = 0; i < n * k; i++) {
      const a = Math.random() * TAU, sp = 40 + Math.random() * 160;
      this.sparkles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.6, age: 0, s: 3 + Math.random() * 6,
        c: ['#fff', '#ffe14d', '#ff9ec7', '#9be7ff'][i % 4] });
    }
  }

  // ------------------------------------------------------------------ frame
  _loop(t) {
    this._raf = requestAnimationFrame(tt => this._loop(tt));
    if (this.paused) return;
    const dt = Math.min(0.05, (t - this._last) / 1000);
    this._last = t;
    this.time += dt;
    this.moodT += dt;
    if (this.current) this.current.t += dt;
    if (this.emote) { this.emote.t += dt; if (this.emote.t > 1.6) this.emote = null; }
    if (this.mood === 'surprised' && this.moodT > 0.9) { this.mood = 'happy'; this.moodT = 0; }
    if (this.mood === 'happy' && this.moodT > 2.5 && this.view?.status === 'playing') this.mood = 'idle';
    this._draw(dt);
  }

  _draw(dt) {
    const c = this.ctx, w = this.w, h = this.h, T = this.time;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // --- sky gradient ---
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffd6ec'); g.addColorStop(0.55, '#c9e4ff'); g.addColorStop(1, '#e8d9ff');
    c.fillStyle = g; c.fillRect(0, 0, w, h);

    // --- rotating sunburst behind the ball ---
    const bx = w * 0.53, by = h * 0.42;
    if (this.quality !== 'low') {
      c.save(); c.translate(bx, by); c.rotate(T * 0.15);
      c.fillStyle = 'rgba(255,255,255,.28)';
      for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, Math.max(w, h), (i / 12) * TAU, (i / 12 + 1 / 24) * TAU); c.fill(); }
      c.restore();
    }

    // --- parallax clouds ---
    for (const cl of this.clouds) {
      cl.x += cl.v * dt * (cl.layer ? 1.6 : 1);
      if (cl.x > 1.25) cl.x = -0.25;
      this._cloud(c, cl.x * w, cl.y * h, h * 0.09 * cl.s, cl.layer ? 0.95 : 0.7);
    }

    // --- hills ---
    c.fillStyle = '#b8f0c8'; c.strokeStyle = INK; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) c.lineTo(x, h * 0.86 + Math.sin(x / w * 5 + 1) * h * 0.04);
    c.lineTo(w, h); c.closePath(); c.fill(); c.stroke();

    // --- globe (ball machine) ---
    const gx = w * 0.2, gy = h * 0.5, gr = Math.min(h * 0.32, w * 0.16);
    this._globe(c, gx, gy, gr, dt);

    // --- tray of recent balls ---
    const tr = Math.min(h * 0.075, w * 0.035);
    this.tray.forEach((b, i) => this._ball(c, w * 0.37 + i * tr * 2.3, h * 0.85, tr, b.color, b.num, b.label, 0));

    // --- current ball: pops out of the globe and zooms in ---
    if (this.current) {
      const k = Math.min(1, this.current.t / 0.55);
      const e = 1 - Math.pow(1 - k, 3);
      const R = Math.min(h * 0.27, w * 0.14);
      const x = gx + (bx - gx) * e, y = (gy + gr) + (by - gy - gr) * e - Math.sin(e * Math.PI) * h * 0.25;
      const squash = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.18 : 1 + Math.sin(this.current.t * 3) * 0.02;
      if (k < 1) this._speedLines(c, x, y, R * 1.2, 1 - k);
      this._ball(c, x, y, R * (0.3 + 0.7 * e), this.current.color, this.current.num, this.current.label, Math.sin(T * 2) * 0.08, squash);
    }

    // --- caller character ---
    const cs = Math.min(h * 0.0088, w * 0.0055);
    this._mimi(c, w * 0.82, h * 0.52, cs);

    // --- emotion pop-up ---
    if (this.emote) {
      const e = this.emote, p = Math.min(1, e.t / 0.2), fade = e.t > 1.2 ? 1 - (e.t - 1.2) / 0.4 : 1;
      c.save(); c.globalAlpha = Math.max(0, fade);
      const ex = w * 0.82 + cs * 26, ey = h * 0.52 - cs * 44 - p * 8;
      c.translate(ex, ey); c.scale(p, p);
      c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 3;
      c.beginPath(); c.ellipse(0, 0, cs * 13, cs * 11, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = e.text === '♥' ? '#ff4f8b' : INK;
      c.font = `900 ${cs * 15}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(e.text, 0, cs);
      c.restore();
    }

    // --- sparkles ---
    this.sparkles = this.sparkles.filter(s => (s.age += dt) < s.life);
    for (const s of this.sparkles) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 60 * dt;
      c.globalAlpha = 1 - s.age / s.life;
      c.fillStyle = s.c;
      this._star4(c, s.x, s.y, s.s);
    }
    c.globalAlpha = 1;
    // ambient twinkles
    if (this.quality !== 'low') for (let i = 0; i < 6; i++) {
      const a = (Math.sin(T * 2 + i * 1.7) + 1) / 2;
      c.globalAlpha = a * 0.8; c.fillStyle = '#fff';
      this._star4(c, ((i * 0.173 + 0.05) % 1) * w, ((i * 0.31 + 0.1) % 0.6) * h, 3 + a * 4);
    }
    c.globalAlpha = 1;
  }

  _cloud(c, x, y, r, alpha) {
    c.save(); c.globalAlpha = alpha; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(42,27,61,.35)'; c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r, Math.PI * 0.5, Math.PI * 1.5); c.arc(x + r, y - r * 0.6, r * 0.9, Math.PI, 0); c.arc(x + r * 2.1, y, r * 0.8, Math.PI * 1.5, Math.PI * 0.5);
    c.closePath(); c.fill(); c.stroke(); c.restore();
  }

  _globe(c, x, y, r, dt) {
    // stand
    c.fillStyle = '#ff7eb6'; c.strokeStyle = INK; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x - r * 0.5, y + r * 0.85); c.lineTo(x + r * 0.5, y + r * 0.85); c.lineTo(x + r * 0.75, y + r * 1.45); c.lineTo(x - r * 0.75, y + r * 1.45); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ffd23f'; c.fillRect(x - r * 0.8, y + r * 1.4, r * 1.6, r * 0.14); c.strokeRect(x - r * 0.8, y + r * 1.4, r * 1.6, r * 0.14);
    // glass back
    c.fillStyle = 'rgba(190,230,255,.55)';
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    // tumbling balls (simple bouncy physics inside a circle)
    const spin = this.current && this.current.t < 1 ? 3 : 1;
    for (const b of this.balls) {
      b.vy += 1.2 * dt;
      b.vx += -b.y * 0.6 * dt * spin; b.vy += b.x * 0.6 * dt * spin;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const d = Math.hypot(b.x, b.y);
      if (d > 0.78) { const nx = b.x / d, ny = b.y / d; const dot = b.vx * nx + b.vy * ny; b.vx -= 1.9 * dot * nx; b.vy -= 1.9 * dot * ny; b.x = nx * 0.78; b.y = ny * 0.78; }
      const br = r * 0.17;
      c.fillStyle = b.c; c.strokeStyle = INK; c.lineWidth = 2;
      c.beginPath(); c.arc(x + b.x * r, y + b.y * r, br, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(x + b.x * r - br * 0.35, y + b.y * r - br * 0.35, br * 0.3, 0, TAU); c.fill();
    }
    // glass outline + shine
    c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = r * 0.08; c.lineCap = 'round';
    c.beginPath(); c.arc(x, y, r * 0.8, Math.PI * 1.1, Math.PI * 1.4); c.stroke();
    c.lineCap = 'butt';
  }

  _ball(c, x, y, r, color, num, label, rot = 0, squash = 1) {
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(squash, 2 - squash);
    c.fillStyle = color; c.strokeStyle = INK; c.lineWidth = Math.max(2, r * 0.07);
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    // cel shadow
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.beginPath(); c.arc(0, 0, r, -0.2, Math.PI * 0.85); c.arc(-r * 0.25, -r * 0.2, r * 0.95, Math.PI * 0.85, -0.2, true); c.fill();
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
    // white face
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${r * 0.28}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
    c.fillText(label, 0, -r * 0.3);
    c.font = `900 ${r * (num > 9 ? 0.52 : 0.6)}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
    c.fillText(String(num), 0, r * 0.1);
    // shine
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.beginPath(); c.ellipse(-r * 0.55, -r * 0.55, r * 0.18, r * 0.1, -0.8, 0, TAU); c.fill();
    c.restore();
  }

  _speedLines(c, x, y, r, a) {
    c.save(); c.strokeStyle = `rgba(255,255,255,${0.9 * a})`; c.lineWidth = 3;
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * TAU + this.time * 3;
      c.beginPath(); c.moveTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r); c.lineTo(x + Math.cos(ang) * r * 2.2, y + Math.sin(ang) * r * 2.2); c.stroke();
    }
    c.restore();
  }

  _star4(c, x, y, s) {
    c.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.28 : s, a = (i / 8) * TAU; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath(); c.fill();
  }

  /** Mimi — an original chibi caller with big sparkly eyes and a microphone. */
  _mimi(c, x, y, s) {
    const T = this.time, mood = this.mood;
    const jump = mood === 'cheer' ? Math.abs(Math.sin(T * 7)) * 14 * s : mood === 'surprised' ? Math.max(0, 1 - this.moodT * 2) * 10 * s : Math.sin(T * 2.2) * 1.5 * s;
    c.save(); c.translate(x, y - jump);
    c.strokeStyle = INK; c.lineWidth = Math.max(2, s * 0.9); c.lineJoin = 'round';
    // body / dress
    c.fillStyle = '#7b6cff';
    c.beginPath(); c.moveTo(-10 * s, 8 * s); c.quadraticCurveTo(0, 2 * s, 10 * s, 8 * s); c.lineTo(15 * s, 34 * s); c.lineTo(-15 * s, 34 * s); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-4 * s, 8 * s); c.lineTo(0, 16 * s); c.lineTo(4 * s, 8 * s); c.closePath(); c.fill(); c.stroke();
    // legs
    c.fillStyle = '#ffe0cc';
    c.fillRect(-8 * s, 34 * s, 5 * s, 6 * s); c.strokeRect(-8 * s, 34 * s, 5 * s, 6 * s);
    c.fillRect(3 * s, 34 * s, 5 * s, 6 * s); c.strokeRect(3 * s, 34 * s, 5 * s, 6 * s);
    // arms (wave when cheering)
    const wave = mood === 'cheer' || mood === 'happy' ? Math.sin(T * 10) * 0.5 - 1.6 : -0.4;
    this._arm(c, -10 * s, 12 * s, s, Math.PI - wave, false);
    this._arm(c, 10 * s, 12 * s, s, mood === 'surprised' ? -1.2 : -0.9, true);
    // hair back
    c.fillStyle = '#ff6fae';
    c.beginPath(); c.ellipse(0, -12 * s, 22 * s, 21 * s, 0, 0, TAU); c.fill(); c.stroke();
    // twin tails
    for (const side of [-1, 1]) {
      c.beginPath(); c.ellipse(side * 23 * s, -2 * s + Math.sin(T * 3 + side) * s, 7 * s, 13 * s, side * 0.4, 0, TAU); c.fill(); c.stroke();
    }
    // face
    c.fillStyle = '#ffe9dc';
    c.beginPath(); c.ellipse(0, -9 * s, 17 * s, 16 * s, 0, 0, TAU); c.fill(); c.stroke();
    // bangs
    c.fillStyle = '#ff6fae';
    c.beginPath(); c.moveTo(-18 * s, -12 * s);
    for (let i = 0; i <= 6; i++) c.lineTo(-18 * s + i * 6 * s, (i % 2 ? -18 : -11) * s - (i === 3 ? 3 * s : 0));
    c.lineTo(18 * s, -26 * s); c.quadraticCurveTo(0, -38 * s, -18 * s, -26 * s); c.closePath(); c.fill(); c.stroke();
    // ahoge
    c.beginPath(); c.moveTo(0, -32 * s); c.quadraticCurveTo(6 * s, -42 * s, 2 * s, -46 * s + Math.sin(T * 4) * 2 * s); c.stroke();
    // eyes
    const blink = (T % 3.7) < 0.12 && mood !== 'surprised';
    for (const side of [-1, 1]) {
      const ex = side * 7 * s, ey = -7 * s;
      if (mood === 'cheer' || (mood === 'happy' && this.moodT < 1.2) || blink) {
        c.beginPath(); c.arc(ex, ey + 1 * s, 4 * s, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      } else {
        const big = mood === 'surprised' ? 1.15 : 1;
        c.fillStyle = INK; c.beginPath(); c.ellipse(ex, ey, 4.4 * s * big, 6 * s * big, 0, 0, TAU); c.fill();
        c.fillStyle = '#5a7bff'; c.beginPath(); c.ellipse(ex, ey + 1.5 * s, 3.4 * s * big, 4 * s * big, 0, 0, TAU); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(ex - 1.5 * s, ey - 2.5 * s, 1.6 * s, 0, TAU); c.fill();
        c.beginPath(); c.arc(ex + 1.6 * s, ey + 2 * s, 0.8 * s, 0, TAU); c.fill();
      }
    }
    // blush
    c.fillStyle = 'rgba(255,110,150,.45)';
    c.beginPath(); c.ellipse(-11 * s, -1 * s, 3.5 * s, 2 * s, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(11 * s, -1 * s, 3.5 * s, 2 * s, 0, 0, TAU); c.fill();
    // mouth
    c.fillStyle = '#c2185b';
    if (mood === 'surprised') { c.beginPath(); c.ellipse(0, 2 * s, 2.4 * s, 3 * s, 0, 0, TAU); c.fill(); c.stroke(); }
    else if (mood === 'idle') { c.beginPath(); c.arc(0, 0.5 * s, 2.5 * s, 0.2, Math.PI - 0.2); c.stroke(); }
    else { c.beginPath(); c.arc(0, 0, 4 * s, 0, Math.PI); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
  }

  _arm(c, x, y, s, ang, mic) {
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = '#ffe0cc';
    c.beginPath(); c.roundRect ? c.roundRect(0, -2.5 * s, 13 * s, 5 * s, 2.5 * s) : c.rect(0, -2.5 * s, 13 * s, 5 * s); c.fill(); c.stroke();
    if (mic) {
      c.fillStyle = '#555'; c.fillRect(12 * s, -1.5 * s, 7 * s, 3 * s); c.strokeRect(12 * s, -1.5 * s, 7 * s, 3 * s);
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(21 * s, 0, 3.5 * s, 0, TAU); c.fill(); c.stroke();
    }
    c.restore();
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
    if (this.canvas) this.canvas.remove();
    this.canvas = null; this.ctx = null;
  }
}
