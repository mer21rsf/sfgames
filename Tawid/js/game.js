// Tawid! game rules — lanes, traffic, logs, trains, player hops. No drawing code here.
export const COLS = 6, SPAN = 16, HOP = .14, IDLE_EAGLE = 8;
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];

export class Game {
  constructor(ev = () => {}) { this.ev = ev; this.reset(); }
  reset() {
    this.lanes = new Map(); this.score = 0; this.coins = 0; this.time = 0; this.idle = 0; this.over = false; this.eagle = null; this.warned = false;
    this.p = {x: 0, row: 0, hop: null, log: null, dead: null, face: 0, queue: null};
    this.lastType = 'grass'; this.run = 0;
    for (let r = -8; r < 26; r++) this.ensure(r);
  }
  lane(r) { return this.lanes.get(r); }
  ensure(r) {
    if (this.lanes.has(r)) return this.lanes.get(r);
    const L = this.gen(r, this.lanes.get(r - 1)); this.lanes.set(r, L); this.ev('lane+', L); return L;
  }
  gen(r, prev) {
    const d = Math.min(1, Math.max(0, r) / 220), L = {row: r, type: 'grass', obs: new Set(), deco: new Set(), coins: new Set(), items: [], dir: 1, speed: 0};
    let type;
    if (r < 5) type = 'grass';
    else {
      if (this.run > 0) { type = this.lastType; this.run--; }
      else {
        const opts = this.lastType === 'grass' ? ['road', 'road', 'river', 'rail', 'road'] : ['grass', 'grass', this.lastType === 'road' ? 'river' : 'road', 'rail'];
        type = pick(opts.filter(t => t !== this.lastType || t === 'grass'));
        this.run = type === 'grass' ? Math.floor(rnd(0, 2)) : type === 'road' ? Math.floor(rnd(0, 3 + d * 2)) : type === 'river' ? Math.floor(rnd(0, 2 + d)) : 0;
      }
    }
    if (type !== 'grass' && prev && prev.type === type && type !== 'road') type = type === 'rail' ? 'grass' : type;
    this.lastType = type; L.type = type;
    for (let c = COLS + 1; c <= SPAN; c++) { if (Math.random() < .55) L.deco.add(c); if (Math.random() < .55) L.deco.add(-c); }
    if (type === 'grass') {
      if (r < 0) { for (let c = -COLS; c <= COLS; c++) L.obs.add(c); }
      else {
        const n = r < 5 ? Math.floor(rnd(0, 3)) : Math.floor(rnd(1, 4 + d * 3));
        for (let i = 0; i < n; i++) { const c = Math.round(rnd(-COLS, COLS)); if (!(r < 5 && Math.abs(c) < 2)) L.obs.add(c); }
        if (prev && prev.type === 'grass' && r > 0) { // every open stretch of the row before must reach an open cell here
          let s = -COLS;
          while (s <= COLS) { if (prev.obs.has(s)) { s++; continue; } let e = s; while (e + 1 <= COLS && !prev.obs.has(e + 1)) e++;
            let ok = false; for (let c = s; c <= e; c++) if (!L.obs.has(c)) ok = true; if (!ok) L.obs.delete(Math.round((s + e) / 2)); s = e + 1; }
        }
        if (r > 3) for (let c = -COLS; c <= COLS; c++) if (!L.obs.has(c) && Math.random() < .06) L.coins.add(c);
      }
      L.kinds = {}; for (const c of L.obs) L.kinds[c] = r < 0 || Math.random() < .62 ? 'tree' : Math.random() < .5 ? 'rock' : 'bush';
    } else if (type === 'road') {
      L.dir = prev && prev.type === 'road' ? -prev.dir : pick([-1, 1]);
      const kind = pick(['car', 'car', 'car', 'trike', 'trike', 'jeep', 'jeep', 'truck']);
      L.speed = (kind === 'truck' ? rnd(1.3, 2.2) : kind === 'trike' ? rnd(1.6, 2.6) : rnd(1.8, 3.4)) * (1 + d * .9);
      let x = -SPAN + rnd(0, 3);
      while (x < SPAN) { const k = Math.random() < .25 ? pick(['car', 'trike', 'jeep']) : kind, len = {car: 1.5, trike: 1.3, jeep: 2.6, truck: 3.0}[k];
        L.items.push({kind: k, len, x: x + len / 2, col: Math.floor(Math.random() * 99)}); x += len + rnd(2.6, 6.5 - d * 1.5); }
      if (r > 3) for (let c = -COLS; c <= COLS; c++) if (Math.random() < .03) L.coins.add(c);
    } else if (type === 'river') {
      L.dir = prev && prev.type === 'river' ? -prev.dir : pick([-1, 1]);
      if (Math.random() < .2 && !(prev && prev.type === 'river' && prev.speed === 0)) { // still lily pads
        L.speed = 0; const cols = new Set(); for (let c = -COLS; c <= COLS; c++) if (Math.random() < .38) cols.add(c);
        if (prev) { // make sure at least two pads line up with somewhere you can stand
          for (let k = 0; k < 2; k++) cols.add(Math.round(rnd(-COLS + 1, COLS - 1))); }
        for (const c of cols) L.items.push({kind: 'lily', len: .9, x: c});
      } else {
        L.speed = rnd(1.0, 2.1) * (1 + d * .5); let x = -SPAN + rnd(0, 2);
        while (x < SPAN) { const len = Math.round(rnd(2, 4.4 - d)); L.items.push({kind: 'log', len, x: x + len / 2}); x += len + rnd(1.1, 2.8 + d * .6); }
      }
    } else if (type === 'rail') {
      L.dir = pick([-1, 1]); L.train = {t: rnd(2, 6), x: null, rang: false};
    }
    return L;
  }
  move(dx, dr) {
    const p = this.p; if (p.dead || this.over) return;
    if (p.hop) { p.queue = [dx, dr]; return; }
    const toRow = p.row + dr, L = this.ensure(toRow);
    let tx = p.x + dx;
    if (L.type !== 'river') tx = Math.round(tx);
    p.face = dr > 0 ? 0 : dr < 0 ? Math.PI : dx > 0 ? -Math.PI / 2 : Math.PI / 2;
    const col = Math.round(tx);
    if (Math.abs(tx) > COLS + .01 || (L.type === 'grass' && L.obs.has(col))) { this.ev('bump'); return; }
    p.hop = {fx: p.x, fr: p.row, tx, tr: toRow, t: 0}; p.row = toRow; p.log = null; this.idle = 0; this.warned = false;
    this.ev('hop');
  }
  land() {
    const p = this.p, h = p.hop, L = this.lane(p.row); p.x = h.tx; p.hop = null;
    if (L.type === 'river') {
      const it = L.items.find(i => Math.abs(i.x - p.x) <= i.len / 2 + (i.kind === 'lily' ? .05 : .12));
      if (!it) return this.die('splash');
      if (it.kind === 'lily') p.x = it.x; else { p.log = it; p.x = Math.max(it.x - it.len / 2 + .35, Math.min(it.x + it.len / 2 - .35, p.x)); }
    } else {
      const c = Math.round(p.x); if (L.coins.has(c)) { L.coins.delete(c); this.coins++; this.ev('coin', {row: p.row, c}); }
    }
    if (p.row > this.score) { this.score = p.row; for (let r = p.row; r < p.row + 26; r++) this.ensure(r); this.ev('score'); }
    for (const [r, l] of this.lanes) if (r < p.row - 12) { this.lanes.delete(r); this.ev('lane-', l); }
    if (p.queue) { const q = p.queue; p.queue = null; this.move(...q); }
  }
  die(type) { const p = this.p; if (p.dead) return; p.dead = {type, t: 0}; p.hop = null; p.log = null; this.ev('die', type); }
  px() { const p = this.p; if (!p.hop) return p.x; const k = Math.min(1, p.hop.t / HOP); return p.hop.fx + (p.hop.tx - p.hop.fx) * k; }
  update(dt) {
    const p = this.p; this.time += dt;
    for (const L of this.lanes.values()) {
      if ((L.type === 'road' || L.type === 'river') && L.speed) for (const it of L.items) { it.x += L.dir * L.speed * dt; const lim = SPAN + it.len / 2;
        if (L.dir > 0 && it.x > lim) it.x -= 2 * SPAN + it.len + rnd(0, 1.5); if (L.dir < 0 && it.x < -lim) it.x += 2 * SPAN + it.len + rnd(0, 1.5); }
      if (L.train) { const T = L.train;
        if (T.x === null) { T.t -= dt; if (T.t < 1.5 && !T.rang && Math.abs(L.row - p.row) < 12) { T.rang = true; this.ev('bell', L); } if (T.t <= 0) T.x = -L.dir * (SPAN + 8); }
        else { T.x += L.dir * 30 * dt; if (Math.abs(T.x) > SPAN + 9 && Math.sign(T.x) === L.dir) { T.x = null; T.t = rnd(3, 8); T.rang = false; } } }
    }
    if (p.dead) { p.dead.t += dt; if (p.dead.t > 1.1 && !this.over) { this.over = true; this.ev('over'); } return; }
    if (p.hop) { p.hop.t += dt; if (p.hop.t >= HOP) this.land(); if (p.dead) return; }
    if (p.log) { const L = this.lane(p.row); p.x += L.dir * L.speed * dt; if (Math.abs(p.x) > COLS + .7) return this.die('splash'); }
    const L = this.lane(p.row), x = this.px();
    if (L.type === 'road' && (!p.hop || p.hop.t > HOP * .45)) for (const it of L.items) if (Math.abs(it.x - x) < it.len / 2 + .26) return this.die('squash');
    if (L.type === 'rail' && L.train.x !== null && Math.abs(L.train.x - x) < 7.2) return this.die('train');
    this.idle += dt;
    if (this.idle > IDLE_EAGLE - 2.5 && !this.warned) { this.warned = true; this.ev('eaglewarn'); }
    if (this.idle > IDLE_EAGLE || p.row < this.score - 6) this.die('eagle');
  }
}
