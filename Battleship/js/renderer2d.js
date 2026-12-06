// renderer2d.js — "2D Anime Classic" style (Canvas 2D).
// Top-down cel-shaded ships with bold outlines, sparkling parallax sea, speed lines,
// starburst "BOOM!" explosions, "SPLASH!" pops and emotion bubbles. Same API as Renderer3D.
import { SIZE, SHIP_SIZE, shipCells, randomFleet } from './game.js';
// (no import from renderer3d.js so this style still works if three.module.js is missing)
const FONT = '"Baloo 2","Nunito",ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif';

const PI = Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = {
  linear: k => k, out: k => 1 - Math.pow(1 - k, 3), inOut: k => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  back: k => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BOARD_OX = { own: 0, enemy: 13 };
const INK = '#10243e';

const PAL = {
  own: { hull: '#a3b8cf', shade: '#6d84a0', light: '#e3eefa', deck: '#e0ad74', deckShade: '#b98550', sup: '#f1f5fa', supShade: '#b9c6d6' },
  enemy: { hull: '#b49cc2', shade: '#7c6390', light: '#f1e6f7', deck: '#c99166', deckShade: '#9c6a45', sup: '#f5eef8', supShade: '#c7b3d1' },
};

export class Renderer2D {
  constructor(container, opts = {}) {
    this.container = container;
    this.quality = opts.quality || 'medium';
    this.hooks = { onFire() {}, onLaunch() {}, onImpact() {}, onSunk() {} };
    this.labels = { own: 'YOUR FLEET', enemy: 'ENEMY WATERS' };
    this.colors = { own: '#2e86de', enemy: '#e74c3c' };
    this.insets = { top: 0, bottom: 0 };
  }

  setInsets(top, bottom) { this.insets = { top: Math.max(0, top), bottom: Math.max(0, bottom) }; }

  init() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.container.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.ships = { own: new Map(), enemy: new Map() };
    this.markers = { own: new Map(), enemy: new Map() };
    this.particles = [];
    this.missiles = [];
    this.texts = [];
    this.bursts = [];
    this.rings = [];
    this.tweens = [];
    this.time = 0;
    this.shake = 0;
    this.focusMode = 'own';
    this.cam = { x: 5, y: 5, s: 40 };
    this.camT = { x: 5, y: 5, s: 40 };
    this.aim = null;
    this.ghost = null;
    this.demo = false;
    this.fps = 60; this.fpsN = 0; this.fpsT = 0;
    this.sparkles = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), p: rand(0, 10), s: rand(0.6, 1.4) }));
    this.waves = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), w: rand(0.04, 0.12), sp: rand(0.004, 0.012), layer: Math.random() < 0.5 ? 0 : 1 }));
    this.cloudShadows = Array.from({ length: 5 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.12, 0.25) }));
    this.resize();
    this.cam = { ...this.camT };
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.running = true;
    this.last = performance.now();
    this._loop = () => this.loop();
    this.raf = requestAnimationFrame(this._loop);
  }

  // ---------------- API ----------------
  setLabels(l) { this.labels = { ...this.labels, ...l }; }
  setColors(c) { Object.assign(this.colors, c); }
  focus(mode) { this.focusMode = mode; }
  isWide() { return this.W / this.H >= 1.3; }
  getFps() { return this.fps; }

  sync(view) {
    this.setDemo(false);
    this.clearAll();
    if (view.me && view.me.fleet) view.me.fleet.forEach(s => this.ships.own.set(s.type, this.shipState(s)));
    for (const s of view.shots || []) this.addMarker(s.by === 'opp' ? 'own' : 'enemy', s);
    for (const s of view.shots || []) if (s.sunk) this.sinkNow(s.by === 'opp' ? 'own' : 'enemy', s.sunk);
  }

  shipState(def) { return { def: { ...def }, sunk: false, sinkK: 0, flash: 0, pop: 1 }; }

  clearAll() {
    this.ships.own.clear(); this.ships.enemy.clear();
    this.markers.own.clear(); this.markers.enemy.clear();
    this.ghost = null;
  }

  setPlacement(fleet, ghost) {
    this.setDemo(false);
    const map = this.ships.own;
    const want = new Map(fleet.map(s => [s.type, s]));
    for (const [type, st] of [...map]) {
      const s = want.get(type);
      if (!s || s.r !== st.def.r || s.c !== st.def.c || s.dir !== st.def.dir) map.delete(type);
    }
    for (const s of fleet) if (!map.has(s.type)) { const st = this.shipState(s); st.pop = 0; map.set(s.type, st); this.tween(0.35, k => { st.pop = k; }, 'back'); }
    this.ghost = ghost ? { ...ghost } : null;
  }

  hideGhost() { this.ghost = null; }

  setAim(board, r, c, locked = false) { this.aim = board == null ? null : { board, r, c, locked }; }

  pick(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    const wx = (x - rect.left - this.W / 2) / this.cam.s + this.cam.x;
    const wy = (y - rect.top - this.H / 2) / this.cam.s + this.cam.y;
    for (const b of ['own', 'enemy']) {
      const lx = wx - BOARD_OX[b];
      if (lx >= 0 && lx < SIZE && wy >= 0 && wy < SIZE) return { board: b, r: Math.floor(wy), c: Math.floor(lx) };
    }
    return null;
  }

  setDemo(on) {
    if (on === this.demo) return;
    this.demo = on;
    this.clearAll();
    this.demoTimer = 1.5;
    if (on) {
      randomFleet().forEach(s => this.ships.own.set(s.type, this.shipState(s)));
      randomFleet().forEach(s => this.ships.enemy.set(s.type, this.shipState(s)));
    }
  }

  addMarker(board, shot) {
    const k = shot.r * SIZE + shot.c;
    if (!this.markers[board].has(k)) this.markers[board].set(k, { r: shot.r, c: shot.c, hit: shot.hit, t0: this.time, ph: rand(0, 10) });
  }

  sinkNow(board, ship) {
    let st = this.ships[board].get(ship.type);
    if (!st) { st = this.shipState(ship); this.ships[board].set(ship.type, st); }
    st.sunk = true; st.sinkK = 1;
  }

  shipCovering(board, r, c) {
    for (const st of this.ships[board].values()) if (shipCells(st.def).some(([a, b]) => a === r && b === c)) return st;
    return null;
  }

  cellCenter(board, r, c) { return { x: BOARD_OX[board] + c + 0.5, y: r + 0.5 }; }

  async playShot(shot, { silent = false } = {}) {
    const board = shot.by === 'me' ? 'enemy' : 'own';
    const from = board === 'own' ? 'enemy' : 'own';
    const hook = (n, ...a) => { if (!silent) this.hooks[n](...a); };
    const tgt = this.cellCenter(board, shot.r, shot.c);
    let org;
    const afloat = [...this.ships[from].values()].filter(s => !s.sunk);
    if (afloat.length && (from === 'own' || this.demo)) {
      const st = afloat[Math.floor(Math.random() * afloat.length)];
      const cells = shipCells(st.def);
      const [r, c] = cells[Math.floor(cells.length / 2)];
      org = this.cellCenter(from, r, c);
    } else {
      org = this.cellCenter(from, Math.floor(rand(1, 9)), Math.floor(rand(1, 9)));
    }
    this.muzzle(org);
    hook('onFire');
    await sleep(silent ? 100 : 220);
    const dist = Math.hypot(tgt.x - org.x, tgt.y - org.y);
    const dur = 0.85 + dist * 0.045;
    hook('onLaunch', dur);
    const m = { x: org.x, y: org.y, z: 0, ang: 0, sc: 1 };
    this.missiles.push(m);
    const h = 2.5 + dist * 0.3;
    let px = org.x, py = org.y - 0;
    await this.tween(dur, k => {
      const gx = lerp(org.x, tgt.x, k), gy = lerp(org.y, tgt.y, k);
      const z = Math.sin(PI * k) * h;
      m.x = gx; m.y = gy; m.z = z; m.sc = 1 + Math.sin(PI * k) * 0.7;
      const sx = gx, sy = gy - z;
      m.ang = Math.atan2(sy - py, sx - px);
      px = sx; py = sy;
      if (Math.random() < 0.9) this.particles.push({ type: 'smoke', x: sx - Math.cos(m.ang) * 0.35, y: sy - Math.sin(m.ang) * 0.35, vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), life: 0, max: rand(0.5, 0.9), s0: 0.18, s1: 0.5 });
    });
    this.missiles.splice(this.missiles.indexOf(m), 1);
    if (shot.hit) { this.boom(tgt, !!shot.sunk); hook('onImpact', true, !!shot.sunk, shot); }
    else { this.splash(tgt); hook('onImpact', false, false, shot); }
    if (!silent) this.addMarker(board, shot);
    if (shot.sunk && !silent) {
      await sleep(450);
      hook('onSunk', shot.sunk, board);
      await this.sink(board, shot.sunk);
      await sleep(200);
    } else await sleep(silent ? 0 : 600);
  }

  async sink(board, ship) {
    let st = this.ships[board].get(ship.type);
    const reveal = !st;
    if (reveal) { st = this.shipState(ship); st.pop = 0; this.ships[board].set(ship.type, st); }
    st.sunk = true;
    st.flash = 1;
    const cells = shipCells(ship);
    const mid = cells[Math.floor(cells.length / 2)];
    const c = this.cellCenter(board, mid[0], mid[1]);
    this.texts.push({ text: 'SUNK!', x: c.x, y: c.y - 1.2, life: 0, max: 1.9, color: '#ffffff', stroke: '#2b4cff', size: 1.25, rot: rand(-0.15, 0.15) });
    this.texts.push({ text: '💦', x: c.x + 1.3, y: c.y - 1.6, life: 0, max: 1.7, size: 0.8, emoji: true });
    if (reveal) await this.tween(0.35, k => { st.pop = k; }, 'back');
    await this.tween(1.6, k => {
      st.sinkK = k; st.flash = Math.max(0, 1 - k * 2);
      if (Math.random() < 0.5) {
        const [r, cc] = cells[Math.floor(Math.random() * cells.length)];
        const p = this.cellCenter(board, r, cc);
        this.particles.push({ type: 'bubble', x: p.x + rand(-0.4, 0.4), y: p.y + rand(-0.3, 0.3), vx: 0, vy: -rand(0.2, 0.5), life: 0, max: rand(0.6, 1.1), s0: rand(0.06, 0.12), s1: 0.16 });
      }
    }, 'inOut');
  }

  muzzle(p) {
    for (let i = 0; i < 10; i++) { const a = rand(0, PI * 2); this.particles.push({ type: 'spark', x: p.x, y: p.y, vx: Math.cos(a) * rand(1, 3), vy: Math.sin(a) * rand(1, 3), life: 0, max: rand(0.15, 0.3), s0: 0.12, s1: 0.02, color: '#fff3a0' }); }
    this.rings.push({ x: p.x, y: p.y, life: 0, max: 0.35, r: 0.8, color: '#ffffff' });
  }

  boom(p, big) {
    this.bursts.push({ x: p.x, y: p.y, life: 0, max: big ? 0.9 : 0.7, r: big ? 1.9 : 1.4, rot: rand(0, PI) });
    this.texts.push({ text: big ? 'KA-BOOM!' : 'BOOM!', x: p.x, y: p.y - 1.1, life: 0, max: 1.2, color: '#ffe14d', stroke: '#c0102a', size: big ? 1.15 : 0.95, rot: rand(-0.25, 0.25) });
    for (let i = 0; i < (big ? 40 : 26); i++) { const a = rand(0, PI * 2); this.particles.push({ type: 'spark', x: p.x, y: p.y, vx: Math.cos(a) * rand(2, 6), vy: Math.sin(a) * rand(2, 6), life: 0, max: rand(0.3, 0.7), s0: rand(0.1, 0.2), s1: 0.02, color: Math.random() < 0.5 ? '#ffd23f' : '#ff7a1a' }); }
    for (let i = 0; i < 10; i++) this.particles.push({ type: 'star', x: p.x + rand(-1, 1), y: p.y + rand(-1, 1), vx: rand(-0.5, 0.5), vy: rand(-1, -0.2), life: 0, max: rand(0.5, 1), s0: rand(0.15, 0.3), s1: 0 });
    for (let i = 0; i < 12; i++) this.particles.push({ type: 'smoke', dark: true, x: p.x + rand(-0.3, 0.3), y: p.y + rand(-0.3, 0.3), vx: rand(-0.5, 0.5), vy: rand(-0.9, -0.2), life: 0, max: rand(0.9, 1.6), s0: 0.3, s1: 0.9, delay: rand(0.1, 0.3) });
    this.rings.push({ x: p.x, y: p.y, life: 0, max: 0.5, r: big ? 3 : 2.2, color: '#ffb347' });
    this.shake = Math.max(this.shake, big ? 14 : 9);
  }

  splash(p) {
    this.texts.push({ text: 'SPLASH!', x: p.x, y: p.y - 1.1, life: 0, max: 1.1, color: '#e8fbff', stroke: '#1f6fd6', size: 0.8, rot: rand(-0.2, 0.2) });
    for (let i = 0; i < 22; i++) { const a = rand(-PI, 0) + rand(-0.3, 0.3); this.particles.push({ type: 'drop', x: p.x, y: p.y, vx: Math.cos(a) * rand(1, 3.5), vy: Math.sin(a) * rand(2, 5), g: 9, life: 0, max: rand(0.5, 0.9), s0: rand(0.08, 0.16), s1: 0.05 }); }
    [0, 0.15, 0.3].forEach((d, i) => this.rings.push({ x: p.x, y: p.y, life: -d, max: 0.9, r: 1.6 - i * 0.3, color: '#ffffff' }));
    this.shake = Math.max(this.shake, 3);
  }

  celebrate(win) {
    if (!win) return;
    let n = 0;
    const burst = () => {
      if (!this.running || n++ > 12) return;
      const x = this.cam.x + rand(-1, 1) * this.W / this.cam.s / 2.5, y = this.cam.y + rand(-1, 0.4) * this.H / this.cam.s / 2.5;
      const col = ['#ff5c8a', '#ffd23f', '#5cffb0', '#5cc8ff', '#c05cff'][Math.floor(rand(0, 5))];
      for (let i = 0; i < 40; i++) { const a = rand(0, PI * 2), sp = rand(2, 5); this.particles.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 2, life: 0, max: rand(0.8, 1.4), s0: 0.14, s1: 0.03, color: col }); }
      for (let i = 0; i < 6; i++) this.particles.push({ type: 'star', x: x + rand(-1, 1), y: y + rand(-1, 1), vx: 0, vy: 0.3, life: 0, max: 1, s0: 0.3, s1: 0 });
      setTimeout(burst, rand(200, 420));
    };
    burst();
  }

  tween(dur, fn, e = 'linear') {
    if (this.disposed) { try { fn(1); } catch { /* ignore */ } return Promise.resolve(); }
    return new Promise(res => this.tweens.push({ t: 0, dur, fn, ease: ease[e] || ease.linear, res })); }

  // ---------------- drawing ----------------
  toScreen(wx, wy) { return [(wx - this.cam.x) * this.cam.s + this.W / 2, (wy - this.cam.y) * this.cam.s + this.H / 2]; }

  hullPath(g, L, W, bow = 0.3) {
    const hl = L / 2, hb = W / 2, bx = hl - L * bow, sr = Math.min(0.15, hb);
    g.beginPath();
    g.moveTo(-hl + sr, -hb);
    g.lineTo(bx, -hb);
    g.bezierCurveTo(bx + (hl - bx) * 0.55, -hb, hl - 0.02, -hb * 0.3, hl, 0);
    g.bezierCurveTo(hl - 0.02, hb * 0.3, bx + (hl - bx) * 0.55, hb, bx, hb);
    g.lineTo(-hl + sr, hb);
    g.quadraticCurveTo(-hl, hb, -hl, hb - sr);
    g.lineTo(-hl, -hb + sr);
    g.quadraticCurveTo(-hl, -hb, -hl + sr, -hb);
    g.closePath();
  }

  rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  /** Cel-shaded fill: base colour, shadow on the lower half, bold ink outline. */
  cel(g, pathFn, base, shadow, lw) {
    pathFn(); g.fillStyle = base; g.fill();
    g.save(); pathFn(); g.clip();
    g.fillStyle = shadow; g.fillRect(-10, 0.02, 20, 10);
    g.restore();
    pathFn(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
  }

  turret(g, x, y, r, n, aft, pal, lw) {
    const dir = aft ? -1 : 1;
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const oy = (i - (n - 1) / 2) * r * 0.45;
      g.strokeStyle = INK; g.lineWidth = r * 0.42; g.beginPath(); g.moveTo(x, y + oy); g.lineTo(x + dir * r * 2.6, y + oy); g.stroke();
      g.strokeStyle = '#3b4252'; g.lineWidth = r * 0.22; g.beginPath(); g.moveTo(x, y + oy); g.lineTo(x + dir * r * 2.5, y + oy); g.stroke();
    }
    this.cel(g, () => { g.beginPath(); g.arc(x, y, r, 0, PI * 2); }, pal.hull, pal.shade, lw);
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.25, 0, PI * 2); g.fill();
  }

  drawShip(g, def, side, { alpha = 1, ghost = null, sinkK = 0, flash = 0, pop = 1 } = {}) {
    const n = SHIP_SIZE[def.type];
    const cells = shipCells(def);
    const r = (cells[0][0] + cells[n - 1][0]) / 2, c = (cells[0][1] + cells[n - 1][1]) / 2;
    const [sx, sy] = this.toScreen(BOARD_OX[side === 'ghost' ? 'own' : side] + c + 0.5, r + 0.5);
    const pal = PAL[side === 'enemy' ? 'enemy' : 'own'];
    const s = this.cam.s;
    g.save();
    g.translate(sx, sy);
    if (def.dir === 'V') g.rotate(PI / 2);
    const sink = 1 - sinkK * 0.1;
    g.scale(s * pop * sink, s * pop * sink);
    g.rotate(sinkK * 0.12);
    g.globalAlpha = alpha * (1 - sinkK * 0.45);
    const lw = 3 / s;
    const t = this.time;
    const bob = Math.sin(t * 2 + def.r + def.c) * 0.015;
    g.translate(0, bob);
    const L = n - 0.14;
    const W = { carrier: 0.8, battleship: 0.68, cruiser: 0.58, destroyer: 0.46 }[def.type] || 0.42;
    const bow = { carrier: 0.2, battleship: 0.3, cruiser: 0.3, destroyer: 0.36 }[def.type] || 0.3;
    const over = col => {
      g.fillStyle = col;
      if (def.type === 'submarine') { this.rr(g, -L / 2, -0.21, L, 0.42, 0.21); g.fill(); return; }
      this.hullPath(g, L, W, bow); g.fill();
      if (def.type === 'carrier') { this.rr(g, -L / 2, -0.52, L * 0.98, 0.9, 0.08); g.fill(); }
    };

    // soft water shadow + foam
    g.fillStyle = 'rgba(8,40,90,0.25)';
    g.save(); g.translate(0.08, 0.1); this.hullPath(g, L, 0.75, 0.3); g.fill(); g.restore();

    if (def.type === 'submarine') {
      const W = 0.42;
      this.cel(g, () => { this.rr(g, -L / 2, -W / 2, L, W, W / 2); }, side === 'enemy' ? '#6d5a7a' : '#4a6584', side === 'enemy' ? '#45374f' : '#2c4058', lw);
      g.fillStyle = this.colors[side === 'enemy' ? 'enemy' : 'own']; g.fillRect(-L / 2 + 0.3, -0.02, L - 0.6, 0.04);
      this.cel(g, () => { g.beginPath(); g.ellipse(0.35, 0, 0.26, 0.1, 0, 0, PI * 2); }, side === 'enemy' ? '#806b8e' : '#5d7a9b', side === 'enemy' ? '#5a4866' : '#3d5674', lw);
      g.strokeStyle = INK; g.lineWidth = lw; g.beginPath(); g.moveTo(0.35, -0.22); g.lineTo(0.35, 0.22); g.stroke();
      g.beginPath(); g.moveTo(-L / 2 + 0.12, -0.2); g.lineTo(-L / 2 + 0.12, 0.2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; this.rr(g, -L / 2 + 0.25, -W / 2 + 0.05, L - 0.8, 0.05, 0.025); g.fill();
    } else {
      this.cel(g, () => this.hullPath(g, L, W, bow), pal.hull, pal.shade, lw);
      if (def.type === 'carrier') {
        this.cel(g, () => this.rr(g, -L / 2, -0.52, L * 0.98, 0.9, 0.08), '#5b6470', '#4a525c', lw);
        g.strokeStyle = '#ffffff'; g.lineWidth = 0.035; g.setLineDash([0.2, 0.14]);
        g.beginPath(); g.moveTo(-L / 2 + 0.2, -0.07); g.lineTo(L / 2 - 0.25, -0.07); g.stroke(); g.setLineDash([]);
        g.strokeStyle = '#ffd23f'; g.beginPath(); g.moveTo(-L / 2 + 0.2, 0.25); g.lineTo(0.8, -0.4); g.stroke();
        this.cel(g, () => this.rr(g, 0.0, 0.2, 0.75, 0.2, 0.05), pal.sup, pal.supShade, lw);
        g.fillStyle = '#16324f'; g.fillRect(0.55, 0.24, 0.15, 0.12);
        g.fillStyle = INK; g.beginPath(); g.arc(0.25, 0.3, 0.06, 0, PI * 2); g.fill();
        for (const [x, y, a] of [[-1.7, -0.35, 0.5], [-1.3, -0.35, 0.5], [-0.9, -0.35, 0.5], [1.5, -0.1, 0], [-0.3, 0.05, PI]]) this.plane(g, x, y, a, lw);
      } else {
        g.save(); this.hullPath(g, L * 0.92, W * 0.78, bow); g.clip();
        g.fillStyle = pal.deck; g.fillRect(-L, -1, L * 2, 2);
        g.strokeStyle = pal.deckShade; g.lineWidth = 0.015;
        for (let y = -W / 2; y < W / 2; y += 0.09) { g.beginPath(); g.moveTo(-L, y); g.lineTo(L, y); g.stroke(); }
        g.restore();
        const sup = (x, w, h) => this.cel(g, () => this.rr(g, x - w / 2, -h / 2, w, h, 0.06), pal.sup, pal.supShade, lw);
        if (def.type === 'battleship') {
          sup(-0.08, 0.95, 0.46); sup(0.02, 0.55, 0.34); sup(0.12, 0.3, 0.24);
          g.fillStyle = '#16324f'; g.fillRect(0.2, -0.1, 0.06, 0.2);
          this.funnel(g, -0.34, 0.11, lw);
          this.turret(g, 1.08, 0, 0.17, 3, false, pal, lw); this.turret(g, 0.64, 0, 0.17, 3, false, pal, lw); this.turret(g, -1.15, 0, 0.17, 3, true, pal, lw);
          for (const y of [-0.27, 0.27]) this.turret(g, 0.2, y, 0.07, 2, false, pal, lw);
        } else if (def.type === 'cruiser') {
          sup(0, 0.78, 0.38); sup(0.12, 0.4, 0.28);
          g.fillStyle = '#16324f'; g.fillRect(0.24, -0.09, 0.05, 0.18);
          this.funnel(g, -0.22, 0.09, lw);
          this.turret(g, 0.85, 0, 0.15, 2, false, pal, lw); this.turret(g, -0.88, 0, 0.15, 2, true, pal, lw);
        } else {
          sup(-0.04, 0.58, 0.32); sup(0.06, 0.28, 0.24);
          g.fillStyle = '#16324f'; g.fillRect(0.14, -0.08, 0.05, 0.16);
          this.funnel(g, -0.24, 0.07, lw);
          this.turret(g, 0.52, 0, 0.12, 1, false, pal, lw);
          g.strokeStyle = '#ffffff'; g.lineWidth = 0.025; g.beginPath(); g.arc(-0.7, 0, 0.1, 0, PI * 2); g.stroke();
        }
      }
      // anime highlight along the top edge of the hull
      g.save(); this.hullPath(g, L, W, bow); g.clip();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 0.05;
      g.beginPath(); g.moveTo(-L / 2 + 0.15, -W / 2 + 0.05); g.lineTo(L / 2 - L * bow, -W / 2 + 0.05); g.stroke();
      g.restore();
    }
    if (ghost) over(ghost);
    if (sinkK > 0) over(`rgba(20,40,80,${0.45 * sinkK})`);
    if (flash > 0) over(`rgba(255,255,255,${flash})`);
    g.restore();
  }

  plane(g, x, y, a, lw) {
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(0.16, 0); g.lineTo(-0.06, -0.14); g.lineTo(-0.1, -0.14); g.lineTo(-0.06, -0.02); g.lineTo(-0.14, -0.02); g.lineTo(-0.16, -0.06); g.lineTo(-0.18, -0.06);
    g.lineTo(-0.17, 0); g.lineTo(-0.18, 0.06); g.lineTo(-0.16, 0.06); g.lineTo(-0.14, 0.02); g.lineTo(-0.06, 0.02); g.lineTo(-0.1, 0.14); g.lineTo(-0.06, 0.14); g.closePath();
    g.fillStyle = '#d5dde6'; g.fill(); g.lineWidth = lw * 0.7; g.strokeStyle = INK; g.stroke();
    g.restore();
  }

  funnel(g, x, r, lw) {
    this.cel(g, () => { g.beginPath(); g.ellipse(x, 0, r, r * 1.3, 0, 0, PI * 2); }, '#f1f5fa', '#b9c6d6', lw);
    g.fillStyle = '#2b2f36'; g.beginPath(); g.ellipse(x, 0, r * 0.6, r * 0.85, 0, 0, PI * 2); g.fill();
  }

  drawBoard(g, name) {
    const s = this.cam.s;
    const [x0, y0] = this.toScreen(BOARD_OX[name], 0);
    const w = SIZE * s;
    g.save();
    // panel
    g.fillStyle = name === 'own' ? 'rgba(10,60,130,0.22)' : 'rgba(130,10,70,0.18)';
    this.rr(g, x0 - 4, y0 - 4, w + 8, w + 8, 14); g.fill();
    g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.6)';
    this.rr(g, x0 - 1, y0 - 1, w + 2, w + 2, 11); g.stroke();
    // checker
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if ((r + c) % 2) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x0 + c * s, y0 + r * s, s, s); }
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 1; i < SIZE; i++) { g.moveTo(x0 + i * s, y0); g.lineTo(x0 + i * s, y0 + w); g.moveTo(x0, y0 + i * s); g.lineTo(x0 + w, y0 + i * s); }
    g.stroke();
    // labels
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.max(10, s * 0.45)}px ${FONT}`;
    g.lineJoin = 'round'; g.lineWidth = Math.max(3, s * 0.12); g.strokeStyle = INK; g.fillStyle = '#fff';
    for (let i = 0; i < SIZE; i++) {
      g.strokeText('ABCDEFGHIJ'[i], x0 - s * 0.5, y0 + (i + 0.5) * s); g.fillText('ABCDEFGHIJ'[i], x0 - s * 0.5, y0 + (i + 0.5) * s);
      g.strokeText(String(i + 1), x0 + (i + 0.5) * s, y0 - s * 0.45); g.fillText(String(i + 1), x0 + (i + 0.5) * s, y0 - s * 0.45);
    }
    // title ribbon
    const tw = Math.min(w * 0.85, s * 6.5), th = s * 0.8, tx = x0 + w / 2, ty = y0 - s * 1.35;
    g.fillStyle = name === 'own' ? '#2e86de' : '#e2365b';
    g.beginPath(); g.moveTo(tx - tw / 2 - th * 0.4, ty - th / 2); g.lineTo(tx + tw / 2 + th * 0.4, ty - th / 2); g.lineTo(tx + tw / 2, ty); g.lineTo(tx + tw / 2 + th * 0.4, ty + th / 2);
    g.lineTo(tx - tw / 2 - th * 0.4, ty + th / 2); g.lineTo(tx - tw / 2, ty); g.closePath();
    g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    g.font = `900 ${th * 0.62}px ${FONT}`; g.fillStyle = '#fff'; g.lineWidth = th * 0.14; g.strokeStyle = INK;
    g.strokeText(this.labels[name], tx, ty + 1); g.fillText(this.labels[name], tx, ty + 1);
    g.restore();
  }

  drawMarkers(g, name) {
    const s = this.cam.s, t = this.time;
    for (const m of this.markers[name].values()) {
      const [x, y] = this.toScreen(BOARD_OX[name] + m.c + 0.5, m.r + 0.5);
      const age = t - m.t0;
      const pop = Math.min(1, age * 4);
      if (!m.hit) {
        const rr = s * 0.17 * ease.back(pop);
        g.strokeStyle = `rgba(255,255,255,${0.35 + Math.sin(t * 2 + m.ph) * 0.15})`; g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, y, s * (0.3 + ((t * 0.5 + m.ph) % 1) * 0.15), 0, PI * 2); g.stroke();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, rr, 0, PI * 2); g.fill();
        g.lineWidth = 3; g.strokeStyle = '#1f6fd6'; g.stroke();
      } else {
        const onShip = !!this.shipCovering(name, m.r, m.c);
        const rr = s * 0.32 * ease.back(pop);
        g.save(); g.translate(x, y); g.rotate(m.ph);
        g.beginPath();
        for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, rad = i % 2 ? rr * 0.55 : rr; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
        g.closePath();
        g.fillStyle = onShip ? 'rgba(40,20,20,0.75)' : '#ff3b3b'; g.fill();
        g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
        g.restore();
        // flickering cartoon flames
        for (let i = 0; i < 3; i++) {
          const f = Math.sin(t * 14 + m.ph + i * 2) * 0.5 + 0.5;
          const fx = x + (i - 1) * s * 0.14, fh = s * (0.35 + f * 0.25) * (i === 1 ? 1.2 : 0.85);
          g.beginPath(); g.moveTo(fx - s * 0.1, y); g.quadraticCurveTo(fx - s * 0.12, y - fh * 0.5, fx, y - fh); g.quadraticCurveTo(fx + s * 0.12, y - fh * 0.5, fx + s * 0.1, y); g.closePath();
          g.fillStyle = '#ff7a1a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#b8320a'; g.stroke();
          g.beginPath(); g.moveTo(fx - s * 0.05, y); g.quadraticCurveTo(fx - s * 0.05, y - fh * 0.35, fx, y - fh * 0.6); g.quadraticCurveTo(fx + s * 0.05, y - fh * 0.35, fx + s * 0.05, y); g.closePath();
          g.fillStyle = '#ffe14d'; g.fill();
        }
        if (Math.random() < 0.04) this.particles.push({ type: 'smoke', dark: true, x: BOARD_OX[name] + m.c + 0.5 + rand(-0.1, 0.1), y: m.r + 0.2, vx: rand(0, 0.2), vy: -rand(0.3, 0.6), life: 0, max: rand(1, 1.6), s0: 0.12, s1: 0.45 });
      }
    }
  }

  drawBackground(g) {
    const W = this.W, H = this.H, t = this.time;
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#5fd0ff'); gr.addColorStop(0.5, '#2fa3ec'); gr.addColorStop(1, '#1b6fc8');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(10,50,110,0.12)';
    for (const c of this.cloudShadows) {
      const x = ((c.x + t * 0.006) % 1.4 - 0.2) * W, y = c.y * H;
      g.beginPath(); g.ellipse(x, y, c.r * W, c.r * W * 0.55, 0, 0, PI * 2); g.fill();
    }
    g.lineCap = 'round';
    for (const w of this.waves) {
      const par = w.layer ? 1 : 0.5;
      const x = ((w.x + t * w.sp * (w.layer ? 1.5 : 1)) % 1.2 - 0.1) * W - this.cam.x * par * 4, y = w.y * H;
      const ww = w.w * W;
      g.strokeStyle = w.layer ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.22)';
      g.lineWidth = w.layer ? 3 : 2;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + ww * 0.25, y - 6 - Math.sin(t * 2 + w.y * 10) * 3, x + ww * 0.5, y);
      g.quadraticCurveTo(x + ww * 0.75, y + 6, x + ww, y);
      g.stroke();
    }
    for (const s of this.sparkles) {
      const a = Math.max(0, Math.sin(t * 2 * s.s + s.p));
      if (a < 0.2) continue;
      this.star4(g, s.x * W, s.y * H, 6 * s.s * a, `rgba(255,255,255,${a * 0.9})`);
    }
  }

  star4(g, x, y, r, col) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r);
    g.fill();
  }

  loop() {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.fpsN++; this.fpsT += dt;
    if (this.fpsT > 1) { this.fps = this.fpsN / this.fpsT; this.fpsN = 0; this.fpsT = 0; }
    for (let i = 0; i < this.tweens.length; i++) {
      const tw = this.tweens[i]; tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k));
      if (k >= 1) { this.tweens.splice(i, 1); i--; tw.res(); }
    }
    if (this.demo) {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0 && !this.demoBusy) {
        this.demoTimer = rand(2, 3.5); this.demoBusy = true;
        const by = Math.random() < 0.5 ? 'me' : 'opp', board = by === 'me' ? 'enemy' : 'own';
        const r = Math.floor(rand(0, 10)), c = Math.floor(rand(0, 10));
        this.playShot({ by, r, c, hit: !!this.shipCovering(board, r, c), sunk: null }, { silent: true }).finally(() => { this.demoBusy = false; });
      }
    }
    this.updateCamera(dt);
    this.updateFx(dt);
    this.draw();
  }

  updateCamera(dt) {
    const wide = this.isWide() || this.demo;
    const mode = wide ? 'both' : this.focusMode;
    const padSide = 1.2, yTop = -2.0, yBot = 10.35;
    let cx, wWorld;
    if (mode === 'both') { cx = 11.5; wWorld = 23 + padSide * 2; } else { cx = BOARD_OX[mode] + 5 - 0.3; wWorld = 10 + padSide * 2; }
    const ins = this.demo ? { top: 0, bottom: 0 } : this.insets;
    const availH = Math.max(this.H * 0.35, this.H - ins.top - ins.bottom);
    const s = Math.min(this.W / wWorld, availH / (yBot - yTop));
    const yc = (yTop + yBot) / 2;
    this.camT = { x: cx, y: yc - (ins.top + availH / 2 - this.H / 2) / s, s };
    const k = 1 - Math.exp(-dt * 4);
    this.cam.x = lerp(this.cam.x, this.camT.x, k);
    this.cam.y = lerp(this.cam.y, this.camT.y, k);
    this.cam.s = lerp(this.cam.s, this.camT.s, k);
  }

  updateFx(dt) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); i--; continue; }
      p.vy += (p.g || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 'spark') { p.vx *= 0.94; p.vy *= 0.94; }
    }
    for (const arr of [this.texts, this.bursts, this.rings]) {
      for (let i = 0; i < arr.length; i++) { arr[i].life += dt; if (arr[i].life >= arr[i].max) { arr.splice(i, 1); i--; } }
    }
    this.shake *= Math.exp(-dt * 7);
  }

  draw() {
    const g = this.g;
    const dpr = this.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.shake > 0.3) g.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);
    this.drawBackground(g);
    const s = this.cam.s;
    for (const b of ['own', 'enemy']) this.drawBoard(g, b);
    for (const b of ['own', 'enemy']) {
      for (const st of this.ships[b].values()) this.drawShip(g, st.def, b, { sinkK: st.sinkK, flash: st.flash, pop: st.pop });
    }
    for (const b of ['own', 'enemy']) this.drawMarkers(g, b);

    if (this.ghost) {
      const cells = shipCells(this.ghost);
      g.fillStyle = this.ghost.valid ? 'rgba(92,255,143,0.35)' : 'rgba(255,92,92,0.35)';
      for (const [r, c] of cells) {
        if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) continue;
        const [x, y] = this.toScreen(c, r);
        g.fillRect(x + 2, y + 2, s - 4, s - 4);
      }
      g.save(); g.globalAlpha = 0.85;
      this.drawShip(g, this.ghost, 'ghost', { ghost: this.ghost.valid ? 'rgba(92,255,143,0.45)' : 'rgba(255,92,92,0.5)' });
      g.restore();
    }

    if (this.aim) {
      const [x, y] = this.toScreen(BOARD_OX[this.aim.board] + this.aim.c + 0.5, this.aim.r + 0.5);
      const col = this.aim.locked ? '#ffd23f' : '#ff3b3b';
      const pulse = 1 + Math.sin(this.time * (this.aim.locked ? 10 : 5)) * 0.08;
      g.save(); g.translate(x, y); g.rotate(this.time * (this.aim.locked ? 3 : 1));
      g.fillStyle = this.aim.locked ? 'rgba(255,210,63,0.25)' : 'rgba(255,59,59,0.2)';
      g.fillRect(-s / 2, -s / 2, s, s);
      g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, s * 0.38 * pulse, 0, PI * 2); g.stroke();
      g.strokeStyle = col; g.lineWidth = 3.5; g.stroke();
      for (let i = 0; i < 4; i++) { g.rotate(PI / 2); g.beginPath(); g.moveTo(s * 0.22, 0); g.lineTo(s * 0.52, 0); g.strokeStyle = INK; g.lineWidth = 6; g.stroke(); g.strokeStyle = col; g.lineWidth = 3; g.stroke(); }
      g.restore();
    }

    // missiles (shadow on the water, then the rocket in the air)
    for (const m of this.missiles) {
      const [gx, gy] = this.toScreen(m.x, m.y);
      g.fillStyle = 'rgba(5,30,70,0.3)';
      g.beginPath(); g.ellipse(gx, gy, s * 0.25, s * 0.1, 0, 0, PI * 2); g.fill();
      const [x, y] = this.toScreen(m.x, m.y - m.z);
      g.save(); g.translate(x, y); g.rotate(m.ang); g.scale(s * m.sc * 0.5, s * m.sc * 0.5);
      // speed lines
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.05;
      for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-0.9 - Math.random() * 0.5, i * 0.18); g.lineTo(-2 - Math.random(), i * 0.18); g.stroke(); }
      g.fillStyle = '#ffb000'; g.beginPath(); g.moveTo(-0.55, -0.12); g.lineTo(-0.95 - Math.random() * 0.3, 0); g.lineTo(-0.55, 0.12); g.fill();
      g.lineWidth = 0.08; g.strokeStyle = INK;
      g.beginPath(); g.moveTo(-0.5, -0.32); g.lineTo(-0.25, -0.12); g.lineTo(-0.25, 0.12); g.lineTo(-0.5, 0.32); g.closePath(); g.fillStyle = '#e8202a'; g.fill(); g.stroke();
      this.rr(g, -0.55, -0.14, 0.95, 0.28, 0.12); g.fillStyle = '#ffffff'; g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0.38, -0.14); g.quadraticCurveTo(0.7, 0, 0.38, 0.14); g.closePath(); g.fillStyle = '#e8202a'; g.fill(); g.stroke();
      g.restore();
    }

    for (const p of this.particles) {
      if (p.delay > 0) continue;
      const k = p.life / p.max, [x, y] = this.toScreen(p.x, p.y), r = Math.max(0.5, lerp(p.s0, p.s1, k) * s);
      if (p.type === 'spark') { g.fillStyle = p.color; g.globalAlpha = 1 - k; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); }
      else if (p.type === 'smoke') { g.globalAlpha = (1 - k) * 0.8; g.fillStyle = p.dark ? '#4b4b55' : '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = p.dark ? '#2a2a33' : '#b9d4ee'; g.stroke(); }
      else if (p.type === 'drop') { g.globalAlpha = 1 - k * 0.6; g.fillStyle = '#eafcff'; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = '#1f6fd6'; g.stroke(); }
      else if (p.type === 'bubble') { g.globalAlpha = 1 - k; g.lineWidth = 2; g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.stroke(); }
      else if (p.type === 'star') { g.globalAlpha = 1 - k; this.star4(g, x, y, r * 1.6, '#fff8c2'); }
      g.globalAlpha = 1;
    }

    for (const ring of this.rings) {
      if (ring.life < 0) continue;
      const k = ring.life / ring.max, [x, y] = this.toScreen(ring.x, ring.y);
      g.globalAlpha = 1 - k; g.strokeStyle = ring.color; g.lineWidth = 4 * (1 - k) + 1;
      g.beginPath(); g.ellipse(x, y, ring.r * s * ease.out(k), ring.r * s * ease.out(k) * 0.75, 0, 0, PI * 2); g.stroke();
      g.globalAlpha = 1;
    }

    for (const b of this.bursts) {
      const k = b.life / b.max, [x, y] = this.toScreen(b.x, b.y);
      const rr = b.r * s * ease.back(Math.min(1, k * 2.5));
      g.save(); g.translate(x, y); g.rotate(b.rot + k * 0.4); g.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const spiky = (rad, inner, n) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * PI * 2, rd = i % 2 ? rad * inner : rad * (0.85 + ((i * 7) % 5) * 0.05); g.lineTo(Math.cos(a) * rd, Math.sin(a) * rd); } g.closePath(); };
      spiky(rr, 0.55, 12); g.fillStyle = '#ff5a1f'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
      spiky(rr * 0.7, 0.6, 10); g.fillStyle = '#ffb62e'; g.fill();
      spiky(rr * 0.42, 0.65, 8); g.fillStyle = '#fff6b0'; g.fill();
      g.restore();
      // anime focus/speed lines around the impact
      if (k < 0.5) {
        g.save(); g.translate(x, y); g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k * 2)})`; g.lineWidth = 2;
        for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2 + b.rot; g.beginPath(); g.moveTo(Math.cos(a) * rr * 1.2, Math.sin(a) * rr * 1.2); g.lineTo(Math.cos(a) * rr * 2, Math.sin(a) * rr * 2); g.stroke(); }
        g.restore();
      }
    }

    for (const tx of this.texts) {
      const k = tx.life / tx.max, [x, y] = this.toScreen(tx.x, tx.y - k * 0.4);
      const sc = ease.back(Math.min(1, k * 4));
      g.save(); g.translate(x, y); g.rotate(tx.rot || 0); g.scale(sc, sc);
      g.globalAlpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const fs = tx.size * s;
      g.font = tx.emoji ? `${fs}px sans-serif` : `900 ${fs}px ${FONT}`;
      if (!tx.emoji) { g.lineJoin = 'round'; g.lineWidth = fs * 0.28; g.strokeStyle = INK; g.strokeText(tx.text, 0, 0); g.lineWidth = fs * 0.16; g.strokeStyle = tx.stroke; g.strokeText(tx.text, 0, 0); g.fillStyle = tx.color; }
      g.fillText(tx.text, 0, 0);
      g.restore();
    }
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    const q = { low: 1, medium: 1.5, high: 2 }[this.quality] || 1.5;
    this.dpr = Math.min(window.devicePixelRatio || 1, q);
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
  }

  pause() { this.running = false; cancelAnimationFrame(this.raf); }
  resume() { if (this.running || !this.canvas) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this._loop); }

  dispose() {
    this.disposed = true;
    this.pause();
    window.removeEventListener('resize', this._onResize);
    this.tweens.forEach(t => t.res()); this.tweens = [];
    this.canvas.remove();
    this.canvas = null;
  }
}
