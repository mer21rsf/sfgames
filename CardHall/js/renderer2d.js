// 2D Anime Classic renderer (Canvas 2D): cel shading, bold outlines, sparkles, speed lines.
import { SpriteSet, tableBox } from './layout.js?v=20261206b';
import { cardCanvas } from './cardArt.js?v=20261206b';

export class Renderer2D {
  constructor(host, opts = {}) {
    this.host = host; this.opts = opts; this.sprites = new SpriteSet();
    this.particles = []; this.time = 0; this.running = false;
    this.quality = opts.quality || 'high';
  }
  get name() { return '2d'; }

  async init() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'gl';
    this.host.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.resize();
    this.running = true;
    this.last = performance.now();
    const loop = (t) => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(t); };
    this.raf = requestAnimationFrame(loop);
    return true;
  }

  setQuality(q) { this.quality = q; this.resize(); }
  /** Easy view for phones: big corner numbers on every card. */
  setEasy(on) { this.jumbo = !!on; }
  texScale() { return { low: 0.45, medium: 0.7, high: 1 }[this.quality] || 0.7; }

  resize() {
    const r = this.host.getBoundingClientRect();
    this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height);
    const dpr = { low: 1, medium: Math.min(1.5, devicePixelRatio || 1), high: Math.min(2, devicePixelRatio || 1) }[this.quality] || 1;
    this.dpr = dpr;
    this.canvas.width = Math.round(this.cw * dpr); this.canvas.height = Math.round(this.ch * dpr);
    this.canvas.style.width = this.cw + 'px'; this.canvas.style.height = this.ch + 'px';
    this.box = tableBox(this.cw / this.ch);
    this.scale = Math.min(this.cw / (this.box.W + 0.6), this.ch / (this.box.D + 0.6));
    this.box.ppu = this.scale;   // pixels per table unit (layout uses it to leave room for name badges)
  }

  project(x, z) { return { x: this.cw / 2 + x * this.scale, y: this.ch / 2 + z * this.scale }; }

  setLayout(layout) { this.layout = layout; this.sprites.sync(layout); }

  hit(px, py) {
    const list = this.sprites.list().filter(s => s.t && s.t.hit && !s.dying).sort((a, b) => (b.t.layer - a.t.layer) || (b.y - a.y));
    for (const s of list) {
      const p = this.project(s.x, s.z - s.y * 0.6);
      const dx = px - p.x, dy = py - p.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot);
      const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
      const hw = s.s * 0.5 * this.scale, hh = s.s * 0.7 * this.scale;
      if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) return s.t.hit;
    }
    return null;
  }

  burst(kind, x = 0, z = 0) {
    const n = kind === 'confetti' ? ({ low: 50, medium: 110, high: 180 }[this.quality] || 100) : 18;
    const colors = ['#ff5d8f', '#ffcc33', '#5ad1ff', '#7cf08a', '#b28dff', '#ff9c4a'];
    for (let i = 0; i < n; i++) {
      if (kind === 'confetti') this.particles.push({ x: (Math.random() - 0.5) * this.box.W, z: -this.box.D / 2 - Math.random() * 3, vx: (Math.random() - 0.5) * 2, vz: 2 + Math.random() * 3, life: 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, col: colors[i % colors.length], kind: 'conf' });
      else { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 3; this.particles.push({ x, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, life: 0.7, rot: 0, vr: 0, col: '#ffe066', kind: 'spark' }); }
    }
  }

  drawBackground(g) {
    const W = this.cw, H = this.ch;
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#ffe3f1'); gr.addColorStop(1, '#d8ecff');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // slow rotating speed-line burst
    g.save(); g.translate(W / 2, H / 2); g.rotate(this.time * 0.03);
    g.fillStyle = 'rgba(255,255,255,.45)';
    const R = Math.hypot(W, H);
    for (let i = 0; i < 24; i++) { g.rotate(Math.PI * 2 / 24); g.beginPath(); g.moveTo(0, 0); g.lineTo(R, -R * 0.05); g.lineTo(R, R * 0.05); g.closePath(); g.fill(); }
    g.restore();
    // table
    const { W: tw, D: td } = this.box;
    const p0 = this.project(-tw / 2, -td / 2), p1 = this.project(tw / 2, td / 2);
    const rr = Math.min(80, (p1.x - p0.x) * 0.12);
    const path = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    g.fillStyle = 'rgba(27,27,47,.18)'; path(p0.x + 6, p0.y + 10, p1.x - p0.x, p1.y - p0.y, rr); g.fill();
    path(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y, rr);
    g.fillStyle = '#6fd3a8'; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#1b1b2f'; g.stroke();
    // cel-shaded highlight band
    g.save(); g.clip();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse((p0.x + p1.x) / 2, p0.y, (p1.x - p0.x) * 0.6, (p1.y - p0.y) * 0.35, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.setLineDash([10, 12]);
    path(p0.x + 14, p0.y + 14, p1.x - p0.x - 28, p1.y - p0.y - 28, Math.max(4, rr - 14)); g.stroke();
    g.restore(); g.setLineDash([]);
  }

  drawCard(g, s) {
    const p = this.project(s.x, s.z - s.y * 0.6);
    const w = s.s * this.scale, h = w * 1.4;
    const ang = Math.PI * (1 - Math.max(0, Math.min(1, s.flip)));
    const sx = Math.abs(Math.cos(ang)) || 0.001;
    const faceShown = s.flip > 0.5;
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, s.alpha));
    g.translate(p.x, p.y); g.rotate(s.rot);
    if (s.c === 'slot') {
      g.strokeStyle = 'rgba(27,27,47,.35)'; g.lineWidth = 3; g.setLineDash([8, 6]);
      g.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6); g.restore(); return;
    }
    // shadow (bigger when lifted)
    g.fillStyle = 'rgba(27,27,47,.22)';
    const off = 3 + s.y * 14;
    g.fillRect(-w / 2 * sx + off * 0.4, -h / 2 + off, w * sx, h);
    g.scale(sx, 1);
    const face = typeof s.c === 'number' ? s.c : s.lastFace;
    const img = cardCanvas(faceShown && face !== undefined ? face : 'back', this.opts.cardStyle || 'anime', this.texScale(), !!this.jumbo);
    g.drawImage(img, -w / 2, -h / 2, w, h);
    if (s.t && (s.t.lift || s.t.glow) && !s.dying) {
      g.lineWidth = s.t.lift ? 6 : 4; g.strokeStyle = s.t.lift ? '#ffcc33' : 'rgba(90,209,255,.9)';
      g.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    }
    g.restore();
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; this.time += dt;
    this.sprites.update(dt);
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground(g);
    const list = this.sprites.list().sort((a, b) => ((a.t ? a.t.layer : 0) - (b.t ? b.t.layer : 0)) || (a.y - b.y));
    for (const s of list) this.drawCard(g, s);
    // particles
    this.particles = this.particles.filter(p => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.kind === 'spark') { p.vx *= 0.92; p.vz *= 0.92; }
      const q = this.project(p.x, p.z);
      g.save(); g.translate(q.x, q.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life * 2);
      g.fillStyle = p.col;
      if (p.kind === 'conf') { g.fillRect(-5, -3, 10, 6); g.strokeStyle = '#1b1b2f'; g.lineWidth = 1.5; g.strokeRect(-5, -3, 10, 6); }
      else { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 3 : 9; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
      g.restore();
    }
  }

  pause() { this.running = false; cancelAnimationFrame(this.raf); }
  resume() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = (t) => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(t); }; this.raf = requestAnimationFrame(loop); }
  dispose() { this.pause(); this.sprites.clear(); this.canvas.remove(); }
}
