// =====================================================================
//  Bingo Party — screen-wide celebration effects (confetti, fireworks,
//  sparkles) drawn on one transparent canvas above everything.
//  Shapes follow the chosen graphics style.
// =====================================================================

class Fx {
  constructor() {
    this.parts = [];
    this.style = 'cartoon';
    this.particleScale = 1;
    this.running = false;
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = innerWidth * dpr;
    this.canvas.height = innerHeight * dpr;
  }

  setStyle(style) { this.style = style; }
  setQuality(q) { this.particleScale = q === 'low' ? 0.4 : q === 'medium' ? 0.7 : 1; }

  _add(p) { this.parts.push(p); if (!this.running) { this.running = true; this._last = performance.now(); requestAnimationFrame(t => this._loop(t)); } }

  confetti(count = 140) {
    const colors = ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff', '#ffe14d'];
    const n = Math.round(count * this.particleScale);
    for (let i = 0; i < n; i++) {
      this._add({
        x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.5,
        vx: (Math.random() - 0.5) * 120, vy: 80 + Math.random() * 160, g: 60,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, size: 7 + Math.random() * 8,
        color: colors[i % colors.length], life: 4 + Math.random() * 2, age: 0, kind: 'confetti',
      });
    }
  }

  burst(x, y, count = 40, colors = ['#ffe14d', '#ff5d8f', '#36a3ff', '#3ccf6e', '#fff']) {
    const n = Math.max(6, Math.round(count * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, sp = 120 + Math.random() * 220;
      this._add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 140, rot: a, vr: 4, size: 4 + Math.random() * 5,
        color: colors[i % colors.length], life: 0.9 + Math.random() * 0.6, age: 0, kind: 'spark' });
    }
  }

  fireworks(seconds = 3) {
    const end = performance.now() + seconds * 1000;
    const shoot = () => {
      if (performance.now() > end) return;
      this.burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.12 + Math.random() * 0.35), 50);
      setTimeout(shoot, 280 + Math.random() * 380);
    };
    shoot();
  }

  _loop(t) {
    const dt = Math.min(0.05, (t - this._last) / 1000);
    this._last = t;
    const c = this.ctx, d = this.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, innerWidth, innerHeight);
    this.parts = this.parts.filter(p => (p.age += dt) < p.life);
    for (const p of this.parts) {
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.kind === 'confetti') p.vx += Math.sin(t / 300 + p.size) * 4 * dt * 60;
      const fade = Math.min(1, (p.life - p.age) * 2);
      c.globalAlpha = fade;
      c.fillStyle = p.color;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      const s = p.size;
      if (this.style === 'voxel') {
        c.fillRect(-s / 2, -s / 2, s, s);
        c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, s / 2, s / 2);
      } else if (this.style === 'anime') {
        if (p.kind === 'spark') this._star4(c, s * 1.4); else this._heartOrStar(c, s, p.size > 11);
      } else {
        if (p.kind === 'spark') { c.beginPath(); c.arc(0, 0, s / 2, 0, Math.PI * 2); c.fill(); }
        else { c.beginPath(); c.ellipse(0, 0, s / 2, s / 4 + Math.abs(Math.sin(p.rot)) * s / 4, 0, 0, Math.PI * 2); c.fill(); }
      }
      c.restore();
    }
    c.globalAlpha = 1;
    if (this.parts.length) requestAnimationFrame(tt => this._loop(tt));
    else { this.running = false; c.clearRect(0, 0, innerWidth, innerHeight); }
  }

  _star4(c, s) {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? s * 0.25 : s;
      const a = (i / 8) * Math.PI * 2;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath(); c.fill();
  }

  _heartOrStar(c, s, heart) {
    if (!heart) return this._star4(c, s * 0.9);
    c.beginPath();
    c.moveTo(0, s * 0.35);
    c.bezierCurveTo(-s, -s * 0.3, -s * 0.4, -s, 0, -s * 0.4);
    c.bezierCurveTo(s * 0.4, -s, s, -s * 0.3, 0, s * 0.35);
    c.fill();
  }
}

export const fx = new Fx();
