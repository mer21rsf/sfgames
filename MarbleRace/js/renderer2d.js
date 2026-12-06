// =====================================================================
//  Marble Race — renderer2d.js  ("2D Anime Classic" style, Canvas 2D)
//  Top-down view with cel shading, bold outlines, speed lines, sparkles,
//  emotion pop-ups and name tags. Needs no WebGL / Three.js, so it is
//  also the automatic fallback when 3D is not available.
// =====================================================================
import { frameAt, newFrame, channelPoint } from './game.js';

const rnd = (a, b) => a + Math.random() * (b - a);
function lighten(hex, k) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export class Renderer2D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.quality = opts.quality || 'high'; this.style = 'anime';
    this.fr = newFrame(); this.cam = { x: 0, z: 0, scale: 30 }; this.parts = []; this.pops = []; this.spin = []; this.rolls = [];
    this.labelsOn = true;
  }
  async init() { this.ctx = this.canvas.getContext('2d'); this.t0 = performance.now(); }

  setTrack(tk) {
    this.tk = tk; const fr = this.fr, pal = tk.theme.palette, last = tk.paths.length - 1;
    const items = [];
    tk.paths.forEach((P, pi) => {
      const end = pi < last ? P.len - (tk.R + 0.15) : P.len, step = 0.4, pts = [];
      for (let s = 0; s <= end + 1e-6; s += step) { frameAt(P, Math.min(s, end), fr); pts.push({ x: fr.p[0], y: fr.p[1], z: fr.p[2], sx: fr.sd[0], sz: fr.sd[2], s }); }
      for (let i = 0; i < pts.length - 1; i += 8) {
        const seg = pts.slice(i, Math.min(pts.length, i + 9)), first = i === 0, lastC = i + 9 >= pts.length;
        const avgY = seg.reduce((a, p) => a + p.y, 0) / seg.length;
        const color = pal[Math.floor(seg[0].s / 7 + pi * 2.3) % pal.length];
        items.push({ kind: 'chunk', pi, pts: seg, y: avgY, color, s0: seg[0].s, s1: seg[seg.length - 1].s, cap: first || lastC });
      }
    });
    tk.funnels.forEach((f, i) => items.push({ kind: 'funnel', f, i, y: f.y - 0.2 }));
    items.sort((a, b) => a.y - b.y);
    this.items = items;
    // pegs / spinners in world coordinates (horizontal)
    this.pegs = tk.pegs.map(p => { const a = [0, 0, 0]; channelPoint(tk.paths[p.seg], p.s, p.lat / (tk.R - tk.rm), tk.R - 0.1, tk.R, a, fr); return { x: a[0], z: a[2], y: a[1], pi: p.seg, s: p.s }; });
    this.spinners = tk.spinners.map(sp => { const a = [0, 0, 0]; channelPoint(tk.paths[sp.seg], sp.s, sp.lat / (tk.R - tk.rm), tk.R - 0.1, tk.R, a, fr); return { x: a[0], z: a[2], y: a[1], tx: fr.t[0], tz: fr.t[2], sx: fr.sd[0], sz: fr.sd[2], sp, pi: sp.seg, s: sp.s }; });
    frameAt(tk.paths[0], tk.gateS + 0.15, fr); this.gate = { x: fr.p[0], z: fr.p[2], sx: fr.sd[0], sz: fr.sd[2], y: fr.p[1] };
    frameAt(tk.paths[last], tk.finishS, fr); this.finish = { x: fr.p[0], z: fr.p[2], sx: fr.sd[0], sz: fr.sd[2], tx: fr.t[0], tz: fr.t[2], y: fr.p[1] };
    // attach pegs/spinners/gate/finish to the chunk they sit in (for correct draw order)
    for (const it of items) if (it.kind === 'chunk') { it.pegs = []; it.spins = []; }
    const owner = (pi, s) => items.find(it => it.kind === 'chunk' && it.pi === pi && s >= it.s0 && s <= it.s1 + 0.01);
    for (const p of this.pegs) { const o = owner(p.pi, p.s); if (o) o.pegs.push(p); }
    for (const p of this.spinners) { const o = owner(p.pi, p.s); if (o) o.spins.push(p); }
    const og = owner(0, tk.gateS); if (og) og.gate = true;
    const ofn = owner(last, tk.finishS); if (ofn) ofn.finish = true;
    // background polka dots
    this.dots = []; for (let i = 0; i < 70; i++) this.dots.push([rnd(0, 1), rnd(0, 1), rnd(6, 22), pal[i % pal.length]]);
  }

  setRacers(view, playerId) { this.playerId = playerId; this.rolls = view.marbles.map(() => rnd(0, 6)); }
  refreshRacer() {}

  popup(id, text) { this.pops.push({ id, text, t: 0 }); if (this.pops.length > 8) this.pops.shift(); }
  confetti(pos) {
    const W = this.W, H = this.H, pal = this.tk.theme.palette;
    for (let i = 0; i < 160; i++) this.parts.push({ x: rnd(0, W), y: rnd(-H * .4, 0), vx: rnd(-40, 40), vy: rnd(60, 180), r: rnd(0, 6), w: rnd(-6, 6), c: pal[i % pal.length], life: rnd(3, 6) });
  }

  // ------------------------------------------------------------ helpers
  toScreen(x, z) { const c = this.cam; return [(x - c.x) * c.scale + this.W / 2, (z - c.z) * c.scale + this.H / 2]; }

  strokePath(g, pts, width, color, ox = 0, oz = 0) {
    g.beginPath();
    pts.forEach((p, i) => { const [sx, sy] = this.toScreen(p.x + ox, p.z + oz); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
    g.lineWidth = width; g.strokeStyle = color; g.stroke();
  }

  drawChunk(g, it, time) {
    const R = this.tk.R, sc = this.cam.scale;
    g.lineCap = it.cap ? 'round' : 'butt';      // butt ends inside a path = no seams between pieces
    this.strokePath(g, it.pts, (2 * R + 0.38) * sc, '#1b1730');
    this.strokePath(g, it.pts, 2 * R * sc, it.color);
    this.strokePath(g, it.pts, R * 1.15 * sc, lighten(it.color.length === 7 ? it.color : '#888888', 0.28));
    // glossy highlight line along one wall
    const hl = it.pts.map(p => ({ x: p.x + p.sx * R * 0.72, z: p.z + p.sz * R * 0.72 }));
    this.strokePath(g, hl, Math.max(1.5, 0.1 * sc), 'rgba(255,255,255,.55)');
    if (it.gate && !this.started) {
      const q = this.gate, [ax, ay] = this.toScreen(q.x - q.sx * R, q.z - q.sz * R), [bx, by] = this.toScreen(q.x + q.sx * R, q.z + q.sz * R);
      g.lineWidth = Math.max(3, 0.18 * sc); g.strokeStyle = '#ff3b3b'; g.setLineDash([0.25 * sc, 0.25 * sc]); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]);
    }
    if (it.finish) {
      const f = this.finish, n = 8, cw = 2 * R / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const lx = -R + i * cw, lt = j * cw;
        const cx = f.x + f.sx * lx + f.tx * lt, cz = f.z + f.sz * lx + f.tz * lt;
        const [p1x, p1y] = this.toScreen(cx, cz), [p2x, p2y] = this.toScreen(cx + f.sx * cw, cz + f.sz * cw), [p3x, p3y] = this.toScreen(cx + f.sx * cw + f.tx * cw, cz + f.sz * cw + f.tz * cw), [p4x, p4y] = this.toScreen(cx + f.tx * cw, cz + f.tz * cw);
        g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.beginPath(); g.moveTo(p1x, p1y); g.lineTo(p2x, p2y); g.lineTo(p3x, p3y); g.lineTo(p4x, p4y); g.fill();
      }
    }
    for (const p of it.pegs) {
      const [x, y] = this.toScreen(p.x, p.z), r = Math.max(2.5, 0.12 * sc);
      g.fillStyle = '#1b1730'; g.beginPath(); g.arc(x, y, r + 2, 0, 7); g.fill();
      g.fillStyle = '#ff3b6b'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(x - r * .35, y - r * .35, r * .35, 0, 7); g.fill();
    }
    for (const p of it.spins) {
      const a = time * p.sp.w, dx = p.tx * Math.cos(a) + p.sx * Math.sin(a), dz = p.tz * Math.cos(a) + p.sz * Math.sin(a);
      const [ax, ay] = this.toScreen(p.x - dx * p.sp.half, p.z - dz * p.sp.half), [bx, by] = this.toScreen(p.x + dx * p.sp.half, p.z + dz * p.sp.half);
      g.lineCap = 'round';
      g.lineWidth = Math.max(4, 0.16 * sc) + 3; g.strokeStyle = '#1b1730'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      g.lineWidth = Math.max(4, 0.16 * sc); g.strokeStyle = '#7a5cff'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      const [cx, cy] = this.toScreen(p.x, p.z); g.fillStyle = '#ffd76a'; g.beginPath(); g.arc(cx, cy, Math.max(3, 0.1 * sc), 0, 7); g.fill();
    }
  }

  drawFunnel(g, it, time) {
    const f = it.f, sc = this.cam.scale, [x, y] = this.toScreen(f.x, f.z), R = f.Rf * sc, wc = this.tk.theme.whirl;
    g.fillStyle = '#1b1730'; g.beginPath(); g.arc(x, y, R + Math.max(4, 0.25 * sc), 0, 7); g.fill();
    const gr = g.createRadialGradient(x, y, f.hole * sc, x, y, R);
    gr.addColorStop(0, wc[0]); gr.addColorStop(.5, wc[1]); gr.addColorStop(1, wc[2]);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
    g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      for (let r = f.Rf; r > f.hole; r -= 0.08) {
        const a = k * Math.PI / 3 - time * 1.6 + (f.Rf - r) * 1.5, px = x + Math.cos(a) * r * sc, py = y + Math.sin(a) * r * sc;
        r === f.Rf ? g.moveTo(px, py) : g.lineTo(px, py);
      }
      g.lineWidth = Math.max(2, 0.12 * sc); g.strokeStyle = 'rgba(255,255,255,.55)'; g.stroke();
    }
    g.fillStyle = '#0b0b18'; g.beginPath(); g.arc(x, y, f.hole * sc, 0, 7); g.fill();
    g.strokeStyle = '#ffd76a'; g.lineWidth = Math.max(2, 0.08 * sc); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(3, 0.16 * sc); g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
  }

  drawMarble(g, m, dt) {
    const sc = this.cam.scale, rm = this.tk.rm, [x, y] = this.toScreen(m.pos[0], m.pos[2]);
    const r = Math.max(6, rm * sc * (m.mode === 'drop' ? 0.8 : 1)), col = m.meta.color, me = m.id === this.playerId;
    const sp = Math.hypot(m.vel[0], m.vel[2]);
    this.rolls[m.id] = (this.rolls[m.id] || 0) + sp * dt / rm;
    // speed lines (anime!)
    if (sp > 2.6 && m.mode !== 'drop') {
      const dx = -m.vel[0] / sp, dz = -m.vel[2] / sp;
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        const ox = -dz * k * r * .6, oy = dx * k * r * .6, L = r * (1.6 + (sp - 2.6) * 0.6) * (k ? .7 : 1);
        g.beginPath(); g.moveTo(x + ox + dx * r * 1.2, y + oy + dz * r * 1.2); g.lineTo(x + ox + dx * (r * 1.2 + L), y + oy + dz * (r * 1.2 + L)); g.stroke();
      }
    }
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x + r * .35, y + r * .45, r, r * .8, 0, 0, 7); g.fill();
    // body (cel shaded: base + shadow band + pattern)
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
    const d = m.meta.design, roll = this.rolls[m.id];
    g.fillStyle = d === 'galaxy' ? '#0b0b3a' : d === 'swirl' || d === 'candy' || d === 'cateye' ? '#f4f7ff' : col; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.translate(x, y); g.rotate(roll);
    if (d === 'swirl') { g.strokeStyle = col; g.lineWidth = r * .45; g.beginPath(); g.arc(-r * .3, 0, r * .7, -1.2, 1.6); g.stroke(); g.strokeStyle = lighten(col, -.25); g.lineWidth = r * .25; g.beginPath(); g.arc(r * .4, r * .1, r * .6, 1.8, 4.4); g.stroke(); }
    else if (d === 'candy') { g.fillStyle = col; for (let k = -3; k <= 3; k++) { g.save(); g.rotate(.7); g.fillRect(k * r * .55 - r * .14, -r * 2, r * .28, r * 4); g.restore(); } }
    else if (d === 'cateye') { g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, r * .95, r * .28, 0, 0, 7); g.fill(); }
    else if (d === 'galaxy') { g.fillStyle = col; g.globalAlpha = .7; g.beginPath(); g.arc(-r * .3, r * .2, r * .55, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#fff'; for (let k = 0; k < 6; k++) g.fillRect(Math.cos(k * 2.4) * r * .7, Math.sin(k * 3.1) * r * .7, 1.6, 1.6); }
    else if (d === 'rainbow') { const cs = ['#ff3b3b', '#ff9a1f', '#ffe11f', '#3ccf5a', '#2fa8ff', '#6a4dff']; cs.forEach((c, k) => { g.fillStyle = c; g.fillRect(-r, -r + k * r / 3, r * 2, r / 3 + 1); }); }
    else if (d === 'chrome') { const gr = g.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#fff'); gr.addColorStop(.45, col); gr.addColorStop(.55, '#333'); gr.addColorStop(1, '#ddd'); g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.scale(this.dpr, this.dpr);
    g.fillStyle = 'rgba(20,10,60,.28)'; g.beginPath(); g.arc(x + r * .35, y + r * .35, r * .95, 0, 7); g.fill();   // cel shadow
    g.restore();
    g.lineWidth = Math.max(2, r * .16); g.strokeStyle = me ? '#ffd54a' : '#1b1730'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    if (me) { g.lineWidth = 1.5; g.strokeStyle = '#1b1730'; g.beginPath(); g.arc(x, y, r + g.lineWidth * 2, 0, 7); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(x - r * .38, y - r * .42, r * .32, r * .2, -.6, 0, 7); g.fill();
    g.beginPath(); g.arc(x + r * .35, y - r * .52, r * .09, 0, 7); g.fill();
    if (m.done && m.place <= 3) {   // sparkles around podium marbles
      g.fillStyle = '#ffe14d';
      for (let k = 0; k < 4; k++) { const a = performance.now() * .003 + k * 1.57; this.star(g, x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8, r * .35); }
    }
  }

  /** Name tag (+ dashed ring for your marble) drawn last, so it shows even under a bridge or spiral. */
  drawLabel(g, m) {
    const sc = this.cam.scale, rm = this.tk.rm, [x, y] = this.toScreen(m.pos[0], m.pos[2]);
    const r = Math.max(6, rm * sc), col = m.meta.color, me = m.id === this.playerId;
    if (me || m.id === this.followId) { g.setLineDash([4, 4]); g.lineWidth = 2.5; g.strokeStyle = me ? '#ffd54a' : '#ffffff'; g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.stroke(); g.setLineDash([]); }
    if (this.labelsOn) {
      const fs = Math.max(11, Math.min(15, r * 0.9)); g.font = `bold ${fs}px Trebuchet MS, sans-serif`;
      const name = m.meta.name + (me ? ' ⭐' : ''), tw = g.measureText(name).width, bw = tw + fs * 1.6, bh = fs * 1.55, by = y - r - bh - 6;
      g.fillStyle = me ? '#ffd54a' : 'rgba(20,26,52,.85)'; g.beginPath(); g.roundRect(x - bw / 2, by, bw, bh, bh / 2); g.fill();
      g.strokeStyle = me ? '#ffffff' : col; g.lineWidth = 2; g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(x - bw / 2 + bh / 2, by + bh / 2, fs * .32, 0, 7); g.fill();
      g.fillStyle = me ? '#4a2500' : '#fff'; g.textBaseline = 'middle'; g.fillText(name, x - bw / 2 + fs * 1.1, by + bh / 2 + 1);
    }
  }

  star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .4 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }

  // ------------------------------------------------------------ camera
  updateCamera(view, dt, cam) {
    const tk = this.tk, b = tk.bounds, minDim = Math.min(this.W, this.H), u = cam.user, rank = view.ranking();
    let tx, tz, scale, k = 1 - Math.exp(-4 * dt);
    if (cam.state === 'editor' || cam.mode === 'overview') {
      tx = b.cx; tz = b.cz; scale = minDim / (b.size + 8) * u.zoom; k = 1 - Math.exp(-3 * dt);
    } else {
      const id = cam.mode === 'leader' || cam.mode === 'tv' ? rank[0].id : cam.followId, m = view.marbles[id]; this.followId = id;
      tx = m.pos[0]; tz = m.pos[2];
      const units = cam.state === 'pick' ? 3.2 : cam.mode === 'tv' ? 7 : cam.mode === 'top' ? 14 + tk.R * 3 : 8 + tk.R * 2;
      scale = minDim / units / u.zoom;
    }
    tx += -u.yaw * 8 / Math.max(.3, u.zoom); tz += -u.pitch * 6;
    const c = this.cam; c.x += (tx - c.x) * k; c.z += (tz - c.z) * k; c.scale += (scale - c.scale) * (1 - Math.exp(-5 * dt));
  }

  frame(view, dt, now, cam) {
    if (!this.tk) return;
    const g = this.ctx, W = this.W, H = this.H, time = view.time, th = this.tk.theme;
    this.started = view.started;
    this.updateCamera(view, dt, cam);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // background: pastel sky + parallax polka dots
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, th.sky[1]); bg.addColorStop(1, th.sky[2]);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.globalAlpha = .18;
    for (const d of this.dots) {
      const px = ((d[0] * W * 2 - this.cam.x * this.cam.scale * 0.3) % (W * 2) + W * 2) % (W * 2) - W * .5;
      const py = ((d[1] * H * 2 - this.cam.z * this.cam.scale * 0.3) % (H * 2) + H * 2) % (H * 2) - H * .5;
      g.fillStyle = d[3]; g.beginPath(); g.arc(px, py, d[2], 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    g.lineJoin = 'round'; g.lineCap = 'round';
    // soft shadows of the whole track (offset by height)
    const sh = this.shadow || (this.shadow = document.createElement('canvas'));
    if (sh.width !== this.canvas.width || sh.height !== this.canvas.height) { sh.width = this.canvas.width; sh.height = this.canvas.height; }
    const sg = sh.getContext('2d'); sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, sh.width, sh.height); sg.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    sg.lineJoin = 'round'; sg.lineCap = 'round';
    for (const it of this.items) {
      const o = Math.min(it.y, 12) * 0.12;
      if (it.kind === 'chunk') this.strokePath(sg, it.pts, (2 * this.tk.R + 0.4) * this.cam.scale, '#1b1040', o, o);
      else { const [x, y] = this.toScreen(it.f.x + o, it.f.z + o); sg.fillStyle = '#1b1040'; sg.beginPath(); sg.arc(x, y, it.f.Rf * this.cam.scale, 0, 7); sg.fill(); }
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .16; g.drawImage(sh, 0, 0); g.restore();
    // track + marbles in height order (lower first) so bridges cover what is under them
    const ms = [...view.marbles].sort((a, b) => a.pos[1] - b.pos[1]);
    let mi = 0;
    for (const it of this.items) {
      while (mi < ms.length && ms[mi].pos[1] < it.y - 0.6) this.drawMarble(g, ms[mi++], dt);
      if (it.kind === 'chunk') this.drawChunk(g, it, time); else this.drawFunnel(g, it, time);
    }
    while (mi < ms.length) this.drawMarble(g, ms[mi++], dt);
    g.lineCap = 'round';
    const lab = [...view.marbles].sort((a, b) => (a.id === this.playerId) - (b.id === this.playerId));
    for (const m of lab) this.drawLabel(g, m);
    // emotion pop-ups
    for (const p of this.pops) {
      p.t += dt; const m = view.marbles[p.id]; if (!m) continue;
      const [x, y] = this.toScreen(m.pos[0], m.pos[2]), s = Math.min(1, p.t * 6) * (p.t > 1 ? Math.max(0, 1.4 - p.t) / 0.4 : 1);
      g.font = `bold ${22 * s}px Trebuchet MS, sans-serif`; g.textAlign = 'center';
      g.lineWidth = 4; g.strokeStyle = '#1b1730'; g.strokeText(p.text, x + 18, y - 22 - p.t * 10); g.fillStyle = '#ffe14d'; g.fillText(p.text, x + 18, y - 22 - p.t * 10);
      g.textAlign = 'left';
    }
    this.pops = this.pops.filter(p => p.t < 1.4);
    // confetti
    for (const p of this.parts) { p.life -= dt; p.vy += 30 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-5, -3, 10, 6); g.restore(); }
    this.parts = this.parts.filter(p => p.life > 0 && p.y < H + 20);
  }

  listenerPos() { return [this.cam.x, (this.tk ? this.tk.bounds.maxY * 0.3 : 5) + 6, this.cam.z]; }

  resize(w, h) {
    this.dpr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : this.quality === 'medium' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
    this.W = w; this.H = h; this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
  }
  setQuality(q) { this.quality = q; this.resize(this.W, this.H); }
  dispose() { this.ctx = null; }
}
