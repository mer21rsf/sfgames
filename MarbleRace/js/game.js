// =====================================================================
//  Marble Race — game.js
//  Pure, renderer-independent race rules & physics. Runs the same on a
//  PC, a phone (host phone in the APK) or anywhere JS runs.
//
//  Marbles roll in "track space": s = distance along the track,
//  th = angle across the U-shaped channel. That keeps the physics stable
//  and realistic (marbles climb the walls in turns, bump each other,
//  hit pegs/spinners) while staying cheap enough for 10 marbles on a phone.
//  Between track segments sit whirlpool funnels, simulated as a real
//  gravity-well: marbles circle, lose speed to friction, spiral in and
//  drop through the hole onto the next segment.
// =====================================================================

export const G = 9.0;          // toy-scale gravity (slower = more fun to watch)
const ROLL = 5 / 7;            // solid sphere rolling factor
const CRR = 0.010;             // rolling resistance
const DRAG = 0.018;            // air drag
const REST = 0.55;             // bounciness between marbles
export const TH_MAX = 1.32;    // highest angle a marble can climb the channel wall
export const DT = 1 / 240;     // fixed physics step

// ---------------------------------------------------------------- paths
function crPoint(p0, p1, p2, p3, u, out) {
  const d = (a, b) => Math.pow(Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])), 0.5);
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const t = t1 + (t2 - t1) * u;
  for (let k = 0; k < 3; k++) {
    const a1 = ((t1 - t) * p0[k] + (t - t0) * p1[k]) / (t1 - t0);
    const a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1);
    const a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
    const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
    out[k] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
  }
  return out;
}

/** Build an arc-length sampled path (with frames + curvature) through control points. */
export function buildPath(pts, step = 0.05) {
  const n = pts.length;
  const ext = [pts[0].map((v, k) => 2 * v - pts[1][k]), ...pts, pts[n - 1].map((v, k) => 2 * v - pts[n - 2][k])];
  const dense = [];
  for (let i = 0; i < n - 1; i++) {
    const SUB = 40;
    for (let j = 0; j < SUB; j++) dense.push(crPoint(ext[i], ext[i + 1], ext[i + 2], ext[i + 3], j / SUB, [0, 0, 0]));
  }
  dense.push(pts[n - 1].slice());
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const total = cum[cum.length - 1];
  const N = Math.floor(total / step) + 1;
  const pos = new Float32Array(N * 3);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * step;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = dense[j][k] + (dense[j + 1][k] - dense[j][k]) * f;
  }
  const T = new Float32Array(N * 3), side = new Float32Array(N * 3), up = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1);
    let x = pos[b * 3] - pos[a * 3], y = pos[b * 3 + 1] - pos[a * 3 + 1], z = pos[b * 3 + 2] - pos[a * 3 + 2];
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    T[i * 3] = x; T[i * 3 + 1] = y; T[i * 3 + 2] = z;
    let sx = -z, sz = x; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;   // side = T x worldUp
    side[i * 3] = sx; side[i * 3 + 1] = 0; side[i * 3 + 2] = sz;
    up[i * 3] = -sz * y; up[i * 3 + 1] = sz * x - sx * z; up[i * 3 + 2] = sx * y;   // up = side x T
  }
  const rawS = new Float32Array(N), rawU = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2), ds = (b - a) * step || 1;
    const kx = (T[b * 3] - T[a * 3]) / ds, ky = (T[b * 3 + 1] - T[a * 3 + 1]) / ds, kz = (T[b * 3 + 2] - T[a * 3 + 2]) / ds;
    rawS[i] = kx * side[i * 3] + ky * side[i * 3 + 1] + kz * side[i * 3 + 2];
    rawU[i] = kx * up[i * 3] + ky * up[i * 3 + 1] + kz * up[i * 3 + 2];
  }
  const cs = new Float32Array(N), cu = new Float32Array(N), W = 6;
  for (let i = 0; i < N; i++) {
    let s1 = 0, s2 = 0, c = 0;
    for (let k = Math.max(0, i - W); k <= Math.min(N - 1, i + W); k++) { s1 += rawS[k]; s2 += rawU[k]; c++; }
    cs[i] = s1 / c; cu[i] = s2 / c;
  }
  return { N, step, len: (N - 1) * step, pos, T, side, up, cs, cu };
}

export const newFrame = () => ({ p: [0, 0, 0], t: [0, 0, 0], sd: [0, 0, 0], u: [0, 0, 0], cs: 0, cu: 0 });

/** Interpolated frame (point, tangent, side, up, curvature) at distance s. */
export function frameAt(P, s, o) {
  const x = Math.min(Math.max(s / P.step, 0), P.N - 1.001);
  const i = Math.floor(x), f = x - i, i3 = i * 3, j3 = i3 + 3;
  for (let k = 0; k < 3; k++) {
    o.p[k] = P.pos[i3 + k] + (P.pos[j3 + k] - P.pos[i3 + k]) * f;
    o.t[k] = P.T[i3 + k] + (P.T[j3 + k] - P.T[i3 + k]) * f;
    o.sd[k] = P.side[i3 + k] + (P.side[j3 + k] - P.side[i3 + k]) * f;
    o.u[k] = P.up[i3 + k] + (P.up[j3 + k] - P.up[i3 + k]) * f;
  }
  o.cs = P.cs[i] + (P.cs[i + 1] - P.cs[i]) * f;
  o.cu = P.cu[i] + (P.cu[i + 1] - P.cu[i]) * f;
  return o;
}

/** World point at (s, angle th, distance dist from the channel axis). R = channel radius. */
export function channelPoint(P, s, th, dist, R, out, fr) {
  frameAt(P, s, fr);
  const sn = Math.sin(th), cn = Math.cos(th);
  for (let k = 0; k < 3; k++) out[k] = fr.p[k] + fr.u[k] * R + (fr.sd[k] * sn - fr.u[k] * cn) * dist;
  return out;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function funnelY(f, r) { return f.y + f.A * (1 / f.Rf - 1 / Math.max(r, 0.2)); }

// ---------------------------------------------------------------- race
const MODE = { track: 0, funnel: 1, drop: 2 };
export const MODE_NAMES = ['track', 'funnel', 'drop'];

export class Race {
  /**
   * @param track built by tracks.js buildTrack()
   * @param seed  random seed (same seed + same marbles = same race on one device)
   */
  constructor(track, seed = 1) {
    this.tk = track;
    this.rand = rng(seed);
    this.marbles = [];
    this.time = 0;
    this.started = false;
    this.events = [];
    this.finishOrder = [];
    this._fr = newFrame();
  }

  /** meta = { name, color, design, me?, bot?, luck? } */
  addMarble(meta) {
    const i = this.marbles.length, tk = this.tk, Rc = tk.R - tk.rm;
    const cols = tk.gridCols, row = Math.floor(i / cols), col = i % cols;
    const lat = (col - (cols - 1) / 2) * 0.6;
    const m = {
      id: i, meta, mode: 'track', seg: 0,
      s: tk.gateS - 0.4 - row * 0.62 - (col % 2) * 0.12, v: 0,
      th: lat / Rc, thv: 0,
      r: 0, rv: 0, phi: 0, L: 0, mu: 0, fx: 0, fy: 0, fz: 0, vy: 0,
      pos: [0, 0, 0], vel: [0, 0, 0], nrm: [0, 1, 0],
      prog: 0, done: false, place: 0, time: 0,
      luck: (meta.luck || 1) * (0.95 + this.rand() * 0.1),
    };
    this.marbles.push(m);
    this._updateWorld(m);
    return m;
  }

  start() {
    this.started = true;
    for (const m of this.marbles) m.v = 0.15 + this.rand() * 0.25;
  }

  get allDone() { return this.marbles.length > 0 && this.finishOrder.length === this.marbles.length; }

  step(dt = DT) {
    if (!this.started) { for (const m of this.marbles) this._updateWorld(m); return; }
    this.time += dt;
    const tk = this.tk, R = tk.R, rm = tk.rm, Rc = R - rm, fr = this._fr, last = tk.paths.length - 1;
    for (const m of this.marbles) {
      if (m.mode === 'track') {
        const P = tk.paths[m.seg];
        frameAt(P, m.s, fr);
        const aT = -ROLL * G * fr.t[1] * m.luck - CRR * G * Math.sign(m.v) - DRAG * m.v * Math.abs(m.v);
        m.v += aT * dt;
        m.s += m.v * dt;
        const gS = -G * fr.sd[1], gU = -G * fr.u[1];
        const cS = -m.v * m.v * fr.cs, cU = -m.v * m.v * fr.cu;
        const ae = (gS + cS) * Math.cos(m.th) + (gU + cU) * Math.sin(m.th);
        m.thv += (ROLL * ae / Rc - 1.1 * m.thv) * dt;
        m.th += m.thv * dt;
        if (m.th > TH_MAX) { m.th = TH_MAX; if (m.thv > 0) { this._hit(m, m.thv * Rc * 0.5); m.thv *= -0.35; } }
        if (m.th < -TH_MAX) { m.th = -TH_MAX; if (m.thv < 0) { this._hit(m, -m.thv * Rc * 0.5); m.thv *= -0.35; } }
        if (m.s < 0) { m.s = 0; if (m.v < 0) m.v *= -0.3; }
        // anti-jam "table shake": a marble stuck (e.g. wedged by others against a peg) gets a nudge
        if (Math.abs(m.v) < 0.06 && !(m.seg === last && m.s > tk.finishS - 1)) {
          m.stall = (m.stall || 0) + dt;
          if (m.stall > 1.2) { m.stall = 0; m.v += 0.6 + this.rand() * 0.6; m.thv += (this.rand() - 0.5) * 6 / Rc; }
        } else m.stall = 0;
        // progress watchdog: no forward progress for 4 s (e.g. bouncing in a trap) -> push ahead
        if (m.prog > (m.bestProg || 0) + 0.4) { m.bestProg = m.prog; m.progT = 0; }
        else if (!(m.seg === last && m.s > tk.finishS - 1) && (m.progT = (m.progT || 0) + dt) > 4) { m.progT = 0; m.v = Math.max(m.v, 1.6); m.s += 0.3; }
        if (m.seg < last && m.s >= P.len) this._enterFunnel(m);
        else if (m.seg === last && m.s >= P.len - 0.3) { m.s = P.len - 0.3; if (m.v > 0) { this._hit(m, m.v * 0.6); m.v *= -0.3; } }
      } else if (m.mode === 'funnel') {
        const f = tk.funnels[m.seg];
        const slope = Math.min(3.2, f.A / (m.r * m.r));
        const ar = (m.L * m.L) / (m.r * m.r * m.r) - ROLL * G * slope / (1 + slope * slope) - 0.6 * m.rv;
        m.rv += ar * dt;
        m.r += m.rv * dt;
        m.ft = (m.ft || 0) + dt;
        m.L -= m.L * m.mu * (1 + Math.max(0, m.ft - 16) * 0.3) * dt;   // never circle forever
        if (m.ft > 16 && m.r < f.hole + 0.35) m.rv -= 0.5 * dt;
        m.phi += (m.L / (m.r * m.r)) * dt;
        const rimR = f.Rf - rm - 0.05;
        if (m.r > rimR) { m.L *= rimR / m.r; m.r = rimR; if (m.rv > 0) { if (m.rv > 0.5) this._hit(m, m.rv * 0.4); m.rv *= -0.4; } }
        if (m.r < f.hole + 0.02) {
          m.mode = 'drop';
          m.fx = f.x + m.r * Math.cos(m.phi); m.fz = f.z + m.r * Math.sin(m.phi);
          m.fy = funnelY(f, m.r); m.vy = -0.8;
          this.events.push({ t: 'drop', id: m.id });
        }
      } else if (m.mode === 'drop') {
        const f = tk.funnels[m.seg], Pn = tk.paths[m.seg + 1];
        m.vy -= G * 1.4 * dt;
        m.fy += m.vy * dt;
        m.fx += (f.x - m.fx) * Math.min(1, dt * 8);
        m.fz += (f.z - m.fz) * Math.min(1, dt * 8);
        if (m.fy <= Pn.pos[1] + rm) {
          m.mode = 'track'; m.seg++; m.s = 0.25 + this.rand() * 0.2;
          m.v = 1.0 + Math.min(2.5, -m.vy * 0.25);
          m.th = (this.rand() - 0.5) * 0.6; m.thv = 0;
          this.events.push({ t: 'land', id: m.id, v: -m.vy });
        }
      }
    }
    for (const m of this.marbles) this._updateWorld(m);   // fresh positions for collisions
    this._obstacles();
    this._collide();
    for (const m of this.marbles) {
      this._updateWorld(m);
      if (!m.done && m.mode === 'track' && m.seg === last && m.s >= tk.finishS) {
        m.done = true; m.time = this.time; this.finishOrder.push(m.id); m.place = this.finishOrder.length;
        this.events.push({ t: 'finish', id: m.id, place: m.place });
      }
    }
  }

  _enterFunnel(m) {
    const f = this.tk.funnels[m.seg];
    this._updateWorld(m);
    const rx = m.pos[0] - f.x, rz = m.pos[2] - f.z;
    m.r = Math.min(f.Rf - this.tk.rm - 0.06, Math.max(f.hole + 0.3, Math.hypot(rx, rz)));
    m.phi = Math.atan2(rz, rx);
    const ux = Math.cos(m.phi), uz = Math.sin(m.phi);
    m.rv = m.vel[0] * ux + m.vel[2] * uz;
    m.L = m.r * (m.vel[0] * -uz + m.vel[2] * ux);
    m.mu = f.mu / m.luck * (0.9 + this.rand() * 0.2);
    m.mode = 'funnel'; m.ft = 0;
    this.events.push({ t: 'funnel', id: m.id });
  }

  _progress(m) {
    const tk = this.tk, off = tk.offsets[m.seg];
    if (m.mode === 'track') return off + m.s;
    const f = tk.funnels[m.seg], base = off + tk.paths[m.seg].len;
    if (m.mode === 'funnel') return base + (f.Rf - m.r) / (f.Rf - f.hole) * f.Rf * 2 * 0.98;
    return base + f.Rf * 2;
  }

  _updateWorld(m) {
    const tk = this.tk, fr = this._fr, R = tk.R, rm = tk.rm;
    if (m.mode === 'track') {
      channelPoint(tk.paths[m.seg], m.s, m.th, R - rm, R, m.pos, fr);
      const sn = Math.sin(m.th), cn = Math.cos(m.th), lv = m.thv * (R - rm);
      for (let k = 0; k < 3; k++) {
        m.vel[k] = fr.t[k] * m.v + (fr.sd[k] * cn + fr.u[k] * sn) * lv;
        m.nrm[k] = -(fr.sd[k] * sn - fr.u[k] * cn);
      }
    } else if (m.mode === 'funnel') {
      const f = tk.funnels[m.seg], ux = Math.cos(m.phi), uz = Math.sin(m.phi);
      const slope = Math.min(3.2, f.A / (m.r * m.r)), nl = Math.sqrt(1 + slope * slope);
      const w = m.L / (m.r * m.r);
      m.pos[0] = f.x + ux * m.r; m.pos[1] = funnelY(f, m.r) + rm * nl; m.pos[2] = f.z + uz * m.r;
      m.vel[0] = ux * m.rv - uz * m.r * w; m.vel[2] = uz * m.rv + ux * m.r * w; m.vel[1] = slope * m.rv;
      m.nrm[0] = -slope * ux / nl; m.nrm[1] = 1 / nl; m.nrm[2] = -slope * uz / nl;
    } else {
      m.vel[0] = 0; m.vel[1] = m.vy; m.vel[2] = 0;
      m.pos[0] = m.fx; m.pos[1] = m.fy; m.pos[2] = m.fz;
    }
    m.prog = this._progress(m);
  }

  _hit(m, speed) { if (speed > 0.25) this.events.push({ t: 'hit', id: m.id, v: speed }); }

  _obstacles() {
    const tk = this.tk, Rc = tk.R - tk.rm, rm = tk.rm;
    for (const m of this.marbles) {
      if (m.mode !== 'track') continue;
      const lat = m.th * Rc;
      for (const p of tk.pegs) {
        if (p.seg !== m.seg || Math.abs(m.s - p.s) > 0.6) continue;
        const dx = m.s - p.s, dy = lat - p.lat, d = Math.hypot(dx, dy), min = rm + p.r;
        if (d < min && d > 1e-6) {
          const nx = dx / d, ny = dy / d;
          m.s += nx * (min - d); m.th += ny * (min - d) / Rc;
          const vy = m.thv * Rc, vn = m.v * nx + vy * ny;
          if (vn < 0) { this._hit(m, -vn); m.v -= 1.6 * vn * nx; m.thv = (vy - 1.6 * vn * ny) / Rc; }
          if (Math.abs(ny) < 0.35) m.thv += (ny >= 0 ? 1 : -1) * (0.6 + this.rand()) / Rc;   // never balance on a peg
        }
      }
      for (const sp of tk.spinners) {
        if (sp.seg !== m.seg || Math.abs(m.s - sp.s) > sp.half + rm + 0.2) continue;
        const a = this.time * sp.w, cx = Math.cos(a), cy = Math.sin(a);
        const px = m.s - sp.s, py = lat - sp.lat;
        let tt = px * cx + py * cy; tt = Math.max(-sp.half, Math.min(sp.half, tt));
        const qx = cx * tt, qy = cy * tt;
        const dx = px - qx, dy = py - qy, d = Math.hypot(dx, dy), min = rm + 0.07;
        if (d < min && d > 1e-6) {
          const nx = dx / d, ny = dy / d;
          m.s += nx * (min - d); m.th += ny * (min - d) / Rc;
          const bvx = -sp.w * qy, bvy = sp.w * qx;
          const vy = m.thv * Rc, rvx = m.v - bvx, rvy = vy - bvy, vn = rvx * nx + rvy * ny;
          if (vn < 0) { this._hit(m, -vn); m.v -= 1.5 * vn * nx; m.thv = (vy - 1.5 * vn * ny) / Rc; }
        }
      }
    }
  }

  _collide() {
    const tk = this.tk, Rc = tk.R - tk.rm, rm = tk.rm, D = 2 * rm, ms = this.marbles;
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i];
      for (let j = i + 1; j < ms.length; j++) {
        const b = ms[j];
        if (a.mode !== b.mode || a.seg !== b.seg) continue;
        if (a.mode === 'track') {
          const dx = b.s - a.s; if (Math.abs(dx) >= D) continue;
          const dy = (b.th - a.th) * Rc, d = Math.hypot(dx, dy);
          if (d >= D || d < 1e-6) continue;
          const nx = dx / d, ny = dy / d, push = (D - d) * 0.5;
          a.s -= nx * push; b.s += nx * push; a.th -= ny * push / Rc; b.th += ny * push / Rc;
          const avy = a.thv * Rc, bvy = b.thv * Rc;
          const vn = (b.v - a.v) * nx + (bvy - avy) * ny;
          if (vn < 0) {
            const jn = -(1 + REST) * vn / 2;
            a.v -= jn * nx; b.v += jn * nx;
            a.thv = (avy - jn * ny) / Rc; b.thv = (bvy + jn * ny) / Rc;
            if (-vn > 0.3) this.events.push({ t: 'hit', id: a.id, v: -vn, mm: true });
          }
        } else if (a.mode === 'funnel') {
          const f = tk.funnels[a.seg];
          const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2], d = Math.hypot(dx, dz);
          if (d >= D || d < 1e-6) continue;
          const nx = dx / d, nz = dz / d;
          const rv = (b.vel[0] - a.vel[0]) * nx + (b.vel[2] - a.vel[2]) * nz;
          const push = (D - d) * 0.5, jn = rv < 0 ? -(1 + REST) * rv / 2 : 0;
          const fix = (m, sgn) => {
            const x = m.pos[0] + sgn * nx * push - f.x, z = m.pos[2] + sgn * nz * push - f.z;
            const vx = m.vel[0] + sgn * nx * jn, vz = m.vel[2] + sgn * nz * jn;
            m.r = Math.max(0.2, Math.hypot(x, z)); m.phi = Math.atan2(z, x);
            const ux = x / m.r, uz = z / m.r;
            m.rv = vx * ux + vz * uz; m.L = m.r * (vx * -uz + vz * ux);
            this._updateWorld(m);
          };
          fix(a, -1); fix(b, 1);
          if (-rv > 0.3) this.events.push({ t: 'hit', id: a.id, v: -rv, mm: true });
        }
      }
    }
  }

  ranking() { return rankMarbles(this.marbles); }

  // ---------- network snapshots (host = client of record) ----------
  snapshot(events) {
    const r3 = v => Math.round(v * 1000) / 1000;
    return {
      t: r3(this.time), st: this.started ? 1 : 0, fo: this.finishOrder.slice(),
      m: this.marbles.map(m => [r3(m.pos[0]), r3(m.pos[1]), r3(m.pos[2]), r3(m.vel[0]), r3(m.vel[1]), r3(m.vel[2]),
        r3(m.nrm[0]), r3(m.nrm[1]), r3(m.nrm[2]), MODE[m.mode], m.seg, r3(m.prog), m.done ? 1 : 0, m.place, r3(m.time), r3(m.r)]),
      ev: (events || []).filter(e => e.t !== 'hit' || e.v > 0.5).slice(-40).map(e => [e.t, e.id, e.v ? r3(e.v) : 0, e.place || 0]),
    };
  }
}

export function rankMarbles(list) {
  return [...list].sort((a, b) => {
    if (a.done && b.done) return a.place - b.place;
    if (a.done) return -1; if (b.done) return 1;
    return b.prog - a.prog;
  });
}

/**
 * NetView — what a guest device shows: marbles rebuilt from the host's
 * snapshots, smoothly interpolated. Has the same fields renderers read
 * from a Race (marbles[], time, finishOrder, events, ranking()).
 */
export class NetView {
  constructor(track, metas) {
    this.tk = track; this.time = 0; this.started = false; this.finishOrder = []; this.events = [];
    this.marbles = metas.map((meta, i) => ({ id: i, meta, mode: 'track', seg: 0, pos: [0, 0, 0], vel: [0, 0, 0], nrm: [0, 1, 0], prog: 0, done: false, place: 0, time: 0, r: 0 }));
    this.buf = [];                 // [{at: localMs, snap}]
    this.delay = 350;              // ms of interpolation buffer
    this.seenEv = new Set();
  }
  push(snap, nowMs) {
    if (this.buf.length && snap.t <= this.buf[this.buf.length - 1].snap.t) return;
    this.buf.push({ at: nowMs, snap });
    if (this.buf.length > 30) this.buf.shift();
    for (const e of snap.ev || []) {
      const key = snap.t.toFixed(2) + e.join(',');
      // events are re-sent in a few snapshots; play each once
      const k2 = e[0] + ':' + e[1] + ':' + (e[0] === 'hit' ? Math.round(snap.t * 4) : '');
      if (this.seenEv.has(k2)) continue; this.seenEv.add(k2);
      this.events.push({ t: e[0], id: e[1], v: e[2], place: e[3], mm: e[0] === 'hit' });
    }
    if (this.seenEv.size > 2000) this.seenEv.clear();
  }
  /** advance the view to local time nowMs */
  update(nowMs) {
    const b = this.buf; if (!b.length) return;
    // map local time to snapshot time using arrival times
    const target = nowMs - this.delay;
    let i = b.length - 1;
    while (i > 0 && b[i - 1].at > target) i--;
    const A = b[Math.max(0, i - 1)], B = b[i];
    const span = Math.max(1, B.at - A.at), f = A === B ? 1 : Math.min(1, Math.max(0, (target - A.at) / span));
    const sa = A.snap, sb = B.snap;
    this.time = sa.t + (sb.t - sa.t) * f; this.started = !!sb.st; this.finishOrder = sb.fo;
    for (let k = 0; k < this.marbles.length; k++) {
      const m = this.marbles[k], a = sa.m[k], c = sb.m[k]; if (!a || !c) continue;
      const jump = a[9] !== c[9] || a[10] !== c[10];
      for (let q = 0; q < 3; q++) {
        m.pos[q] = jump ? c[q] : a[q] + (c[q] - a[q]) * f;
        m.vel[q] = c[3 + q]; m.nrm[q] = c[6 + q];
      }
      m.mode = MODE_NAMES[c[9]]; m.seg = c[10]; m.prog = a[11] + (c[11] - a[11]) * f;
      m.done = !!c[12]; m.place = c[13]; m.time = c[14]; m.r = c[15];
    }
  }
  get allDone() { return this.marbles.length > 0 && this.finishOrder.length === this.marbles.length; }
  ranking() { return rankMarbles(this.marbles); }
}
