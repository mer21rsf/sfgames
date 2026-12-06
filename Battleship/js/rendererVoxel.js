// rendererVoxel.js — blocky "voxel world" style. Original look: 16×16 pixel textures drawn in code,
// cube ships, square particles, flat block clouds. Reuses all game/effect logic from Renderer3D.
import * as THREE from '../lib/three.module.js';
import { Renderer3D, Parts, xf, rand } from './renderer3d.js';
import { SHIP_SIZE } from './game.js';

const PI = Math.PI;

/** Box-friendly UVs from position so pixel textures keep the same density everywhere. */
function cubeUV(geo, s) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * s, v * s);
  }
  uv.needsUpdate = true;
}

class VParts extends Parts {
  addM(geo, mat, matrix) {
    geo.applyMatrix4(matrix);
    if (geo.attributes.uv && geo.attributes.normal) cubeUV(geo, 2.5);
    (this.buckets[mat] ||= []).push(geo);
    return this;
  }
}

const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function pixelTexture(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d');
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function shade(hex, f) {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) * f)), g = Math.min(255, Math.max(0, ((hex >> 8) & 255) * f)), b = Math.min(255, Math.max(0, (hex & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function noisy(base, amount = 0.08, extra) {
  return pixelTexture(g => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      g.fillStyle = shade(base, 1 - amount + Math.random() * amount * 2);
      g.fillRect(x, y, 1, 1);
    }
    if (extra) extra(g);
  });
}

const VPAL = {
  own: { hull: 0x8ea3b8, sup: 0xdfe6ee, deck: 0xb98a55, accent: 0x2e86de, sub: 0x34495e },
  enemy: { hull: 0x7a6d85, sup: 0xcabfd3, deck: 0x8f6c49, accent: 0xe74c3c, sub: 0x4a3a52 },
};

export class RendererVoxel extends Renderer3D {
  constructor(container, opts) {
    super(container, opts);
    this.voxel = true;
    this.font = '"Courier New",ui-monospace,monospace';
  }

  particleTexture(kind) {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d');
    if (kind === 'soft') { g.fillStyle = '#fff'; g.fillRect(3, 3, 10, 10); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(1, 1, 14, 14); }
    else { g.fillStyle = 'rgba(230,230,235,1)'; g.fillRect(2, 2, 12, 12); g.fillStyle = '#fff'; g.fillRect(2, 2, 8, 8); }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    return t;
  }

  buildClouds() {
    this.clouds = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false });
    for (let i = 0; i < 16; i++) {
      const parts = [];
      const n = 3 + Math.floor(Math.random() * 4);
      for (let j = 0; j < n; j++) parts.push(B(rand(14, 30), 4, rand(10, 22)).translate(rand(-14, 14), 0, rand(-8, 8)));
      const p = new Parts({ w: mat });
      parts.forEach(g => p.addM(g, 'w', new THREE.Matrix4()));
      const grp = new THREE.Group();
      p.build(grp, false);
      const a = rand(0, PI * 2), r = rand(110, 280);
      grp.position.set(Math.cos(a) * r, rand(40, 70), Math.sin(a) * r - 40);
      grp.userData.speed = rand(0.6, 1.5);
      this.clouds.add(grp);
    }
    this.scene.add(this.clouds);
  }

  buoyGeometry() { return B(0.16, 0.16, 0.16); }

  materials(side) {
    if (this.mats[side]) return this.mats[side];
    const pal = VPAL[side];
    const M = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0, flatShading: true, ...extra });
    const plating = base => noisy(base, 0.06, g => {
      g.fillStyle = shade(base, 0.78); g.fillRect(0, 7, 16, 1); g.fillRect(7, 0, 1, 7); g.fillRect(15, 8, 1, 8);
      g.fillStyle = shade(base, 1.15); g.fillRect(2, 2, 1, 1); g.fillRect(12, 11, 1, 1);
    });
    const planks = noisy(pal.deck, 0.07, g => { g.fillStyle = shade(pal.deck, 0.7); for (let y = 3; y < 16; y += 4) g.fillRect(0, y, 16, 1); g.fillRect(5, 0, 1, 3); g.fillRect(11, 4, 1, 3); g.fillRect(3, 8, 1, 3); g.fillRect(9, 12, 1, 3); });
    const windows = noisy(pal.sup, 0.05, g => { g.fillStyle = '#1b3a5c'; for (let x = 1; x < 16; x += 4) g.fillRect(x, 5, 2, 3); g.fillStyle = '#7fb8ff'; for (let x = 1; x < 16; x += 4) g.fillRect(x, 5, 1, 1); });
    const m = {
      hull: M(plating(pal.hull)), sup: M(windows), deck: M(planks), bottom: M(noisy(0xb83227, 0.1)),
      stripe: M(noisy(0x22313f, 0.1)), metal: M(plating(0x6c7a89)), dark: M(noisy(0x2b2f36, 0.12)),
      window: M(noisy(0x16324f, 0.15), { emissive: 0x0d2a4a }), accent: M(noisy(0xffffff, 0.05), { color: this.colors[side] }),
      orange: M(noisy(0xff8a1f, 0.1)), white: M(noisy(0xf2f4f7, 0.04)), yellow: M(noisy(0xffcc33, 0.1)),
      sub: M(plating(pal.sub)), jet: M(plating(0xb8c4cf)), plain: M(noisy(pal.sup, 0.05)),
      flight: M(this.flightDeckTexture()), glass: M(noisy(0x9bd3ff, 0.1), { emissive: 0x1d4f7a }),
    };
    m.flag = new THREE.MeshStandardMaterial({ color: this.colors[side], side: THREE.DoubleSide, flatShading: true });
    this.mats[side] = m;
    return m;
  }

  flightDeckTexture() {
    if (this._flightTex) return this._flightTex;
    this._flightTex = pixelTexture(g => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = shade(0x4b535d, 0.92 + Math.random() * 0.16); g.fillRect(x, y, 1, 1); }
      g.fillStyle = '#ffffff'; g.fillRect(0, 7, 3, 1); g.fillRect(6, 7, 3, 1); g.fillRect(12, 7, 3, 1);
      g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 16, 1);
    });
    return this._flightTex;
  }

  turret(m, s, n, { aft = false } = {}) {
    const g = new THREE.Group(), gun = new THREE.Group(), p = new VParts(m), pg = new VParts(m);
    p.add(B(0.3 * s, 0.05 * s, 0.3 * s), 'metal', [0, 0.025 * s, 0]);
    p.add(B(0.32 * s, 0.13 * s, 0.26 * s), 'hull', [-0.02 * s, 0.115 * s, 0]);
    p.add(B(0.12 * s, 0.04 * s, 0.1 * s), 'dark', [-0.08 * s, 0.2 * s, 0]);
    const tips = [];
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * 0.08 * s, len = 0.42 * s;
      pg.add(B(len, 0.045 * s, 0.045 * s), 'dark', [len / 2, 0, z]);
      const tip = new THREE.Object3D(); tip.position.set(len + 0.02, 0, z); gun.add(tip); tips.push(tip);
    }
    pg.build(gun);
    gun.position.set(0.12 * s, 0.12 * s, 0);
    gun.userData.restX = gun.position.x;
    p.build(g);
    g.add(gun);
    g.rotation.y = aft ? PI : 0;
    g.userData = { gun, tips, restYaw: g.rotation.y };
    return g;
  }

  /** Stepped voxel hull: one column per 0.1 units, narrowing toward a blocky bow. */
  voxHull(p, L, Bm, H, bow = 0.3) {
    const v = 0.1, cols = Math.max(4, Math.round(L / v)), x0 = -cols * v / 2;
    const q = w => Math.max(v * 2, Math.round(w / (v * 2)) * v * 2);
    let run = null;
    const flush = () => {
      if (!run) return;
      const len = run.n * v, cx = x0 + (run.i0 + run.n / 2) * v, w = run.w;
      p.add(B(len, 0.22, Math.max(v * 2, w - v * 2)), 'bottom', [cx, -0.11, 0]);
      p.add(B(len, 0.05, w), 'stripe', [cx, 0.025, 0]);
      p.add(B(len, H - 0.05, w), 'hull', [cx, 0.05 + (H - 0.05) / 2, 0]);
      p.add(B(len, 0.03, Math.max(v, w - v)), 'deck', [cx, H + 0.015, 0]);
      run = null;
    };
    for (let i = 0; i < cols; i++) {
      const t = i / (cols - 1);
      let w = Bm;
      if (t > 1 - bow) { const u = (t - (1 - bow)) / bow; w = Bm * Math.max(0.2, 1 - u * u * 0.9); }
      if (t < 0.03) w = Bm * 0.8;
      w = q(w);
      if (run && run.w === w) run.n++;
      else { flush(); run = { i0: i, n: 1, w }; }
    }
    flush();
  }

  vblock(p, w, h, d, x, y, z = 0, mat = 'sup') { p.add(B(w, h, d), mat, [x, y + h / 2, z]); }

  vmast(p, ship, m, x, y, h, z = 0) {
    p.add(B(0.04, h, 0.04), 'metal', [x, y + h / 2, z]);
    p.add(B(0.04, 0.03, 0.28), 'metal', [x, y + h * 0.72, z]);
    const spin = new THREE.Group(); const sp = new VParts(m);
    sp.add(B(0.05, 0.06, 0.26), 'metal'); sp.build(spin);
    spin.position.set(x, y + h * 0.88, z);
    ship.userData.body.add(spin); ship.userData.spinners.push(spin);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.12, 4, 1), m.flag);
    flag.geometry.translate(0.09, 0, 0);
    flag.position.set(x, y + h - 0.06, z);
    flag.userData.base = flag.geometry.attributes.position.array.slice();
    ship.userData.body.add(flag); this.flags.push(flag);
  }

  vfunnel(p, x, y, h) {
    p.add(B(0.16, h, 0.22), 'sup', [x, y + h / 2, 0]);
    p.add(B(0.17, 0.05, 0.23), 'dark', [x, y + h, 0]);
    p.add(B(0.17, 0.04, 0.23), 'accent', [x, y + h * 0.7, 0]);
  }

  vjet(p, x, y, z, yaw) {
    const M = xf([x, y, z], [0, yaw, 0]);
    const add = (geo, mat, pos) => { geo.translate(...pos); p.addM(geo, mat, M); };
    add(B(0.32, 0.05, 0.05), 'jet', [0, 0.03, 0]);
    add(B(0.1, 0.012, 0.32), 'jet', [-0.04, 0.03, 0]);
    add(B(0.06, 0.08, 0.012), 'jet', [-0.13, 0.08, 0]);
    add(B(0.06, 0.03, 0.04), 'glass', [0.08, 0.065, 0]);
  }

  hullNumbers(ship, L, Bm, H, num, x) { super.hullNumbers(ship, L, Bm - 0.02, H, num, x); }

  buildShip(type, side) {
    const m = this.materials(side);
    const ship = new THREE.Group(), body = new THREE.Group();
    ship.add(body);
    ship.userData = { type, side, body, turrets: [], launchers: [], spinners: [], deckY: 0.3, phase: rand(0, 10) };
    body.userData = { baseY: 0, roll: 0, pitch: 0, sunk: false };
    const p = new VParts(m);
    const n = SHIP_SIZE[type];
    const L = n - 0.12;
    const addTurret = (t, x, y, z = 0) => { t.position.set(x, y, z); body.add(t); ship.userData.turrets.push(t); };
    const launcher = (x, y, z = 0) => { const l = new THREE.Object3D(); l.position.set(x, y, z); body.add(l); ship.userData.launchers.push(l); };

    if (type === 'carrier') {
      const Bm = 0.8, H = 0.34;
      this.voxHull(p, L, Bm, H, 0.2);
      ship.userData.deckY = H + 0.1;
      p.add(B(L, 0.07, 1.16), 'flight', [0, H + 0.065, -0.06]);
      this.vblock(p, 0.7, 0.22, 0.2, 0.35, H + 0.1, 0.48);
      this.vblock(p, 0.44, 0.2, 0.18, 0.42, H + 0.32, 0.48);
      this.vfunnel(p, 0.15, H + 0.32, 0.22);
      this.vmast(p, ship, m, 0.48, H + 0.52, 0.42, 0.48);
      for (const [x, z, yaw] of [[-1.7, -0.35, 0.5], [-1.35, -0.35, 0.5], [-1.0, -0.35, 0.5], [1.6, -0.12, 0], [-0.2, 0.15, PI]]) this.vjet(p, x, H + 0.1, z, yaw);
      launcher(1.9, H + 0.2, 0.2);
      addTurret(this.turret(m, 0.5, 1), -2.1, H + 0.1, -0.42);
      this.hullNumbers(ship, L, Bm, H, 77, 1.3);
    } else if (type === 'battleship') {
      const Bm = 0.7, H = 0.3;
      this.voxHull(p, L, Bm, H, 0.3);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 1, 3), 1.05, H + 0.03);
      p.add(B(0.3, 0.08, 0.3), 'hull', [0.62, H + 0.04, 0]);
      addTurret(this.turret(m, 1, 3), 0.62, H + 0.08);
      addTurret(this.turret(m, 1, 3, { aft: true }), -1.12, H + 0.03);
      this.vblock(p, 0.9, 0.14, 0.46, -0.08, H + 0.02);
      this.vblock(p, 0.56, 0.14, 0.36, 0.02, H + 0.16);
      this.vblock(p, 0.34, 0.14, 0.3, 0.12, H + 0.3);
      this.vblock(p, 0.2, 0.12, 0.22, 0.16, H + 0.44);
      this.vfunnel(p, -0.33, H + 0.16, 0.28);
      this.vmast(p, ship, m, 0.12, H + 0.56, 0.42);
      for (const z of [0.27, -0.27]) addTurret(this.turret(m, 0.42, 2), 0.2, H + 0.03, z);
      p.add(B(0.16, 0.06, 0.07), 'orange', [-0.12, H + 0.2, 0.25]); p.add(B(0.16, 0.06, 0.07), 'orange', [-0.12, H + 0.2, -0.25]);
      this.hullNumbers(ship, L, Bm, H, 63, 1.35);
    } else if (type === 'cruiser') {
      const Bm = 0.6, H = 0.26;
      this.voxHull(p, L, Bm, H, 0.3);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 0.85, 2), 0.85, H + 0.03);
      addTurret(this.turret(m, 0.85, 2, { aft: true }), -0.86, H + 0.03);
      this.vblock(p, 0.78, 0.14, 0.4, 0, H + 0.02);
      this.vblock(p, 0.4, 0.14, 0.3, 0.12, H + 0.16);
      this.vfunnel(p, -0.22, H + 0.16, 0.22);
      this.vmast(p, ship, m, 0.14, H + 0.3, 0.42);
      p.add(B(0.16, 0.08, 0.3), 'metal', [-0.5, H + 0.06, 0]);
      launcher(-0.45, H + 0.15);
      this.hullNumbers(ship, L, Bm, H, 42, 0.95);
    } else if (type === 'submarine') {
      const v = 0.1, cols = Math.round(L / v), x0 = -cols * v / 2, R = 0.2;
      for (let i = 0; i < cols; i++) {
        const t = i / (cols - 1);
        let r = R;
        if (t < 0.25) r = R * (0.3 + 0.7 * (t / 0.25));
        else if (t > 0.85) r = R * Math.max(0.3, 1 - (t - 0.85) / 0.15 * 0.7);
        r = Math.max(v, Math.round(r / (v / 2)) * (v / 2));
        p.add(B(v, r * 2, r * 2), 'sub', [x0 + (i + 0.5) * v, 0.03, 0]);
      }
      p.add(B(L * 0.6, 0.03, 0.14), 'sub', [0.1, 0.24, 0]);
      p.add(B(0.46, 0.28, 0.14), 'sub', [0.4, 0.34, 0]);
      p.add(B(0.1, 0.04, 0.4), 'sub', [0.45, 0.4, 0]);
      p.add(B(0.04, 0.18, 0.04), 'metal', [0.5, 0.56, 0.02]);
      p.add(B(0.1, 0.04, 0.15), 'window', [0.58, 0.42, 0]);
      p.add(B(0.16, 0.28, 0.03), 'sub', [-L / 2 + 0.15, 0.06, 0]);
      p.add(B(0.16, 0.03, 0.36), 'sub', [-L / 2 + 0.15, 0.04, 0]);
      p.add(B(L * 0.5, 0.01, 0.03), 'accent', [0.1, 0.26, 0]);
      ship.userData.deckY = 0.26;
      launcher(0.42, 0.5);
      body.userData.baseY = -0.04;
    } else {
      const Bm = 0.48, H = 0.24;
      this.voxHull(p, L, Bm, H, 0.36);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 0.7, 1), 0.5, H + 0.03);
      this.vblock(p, 0.58, 0.14, 0.34, -0.05, H + 0.02);
      this.vblock(p, 0.3, 0.14, 0.26, 0.06, H + 0.16);
      this.vfunnel(p, -0.24, H + 0.16, 0.16);
      this.vmast(p, ship, m, 0.06, H + 0.3, 0.34);
      p.add(B(0.1, 0.12, 0.1), 'white', [-0.56, H + 0.08, 0]);
      this.hullNumbers(ship, L, Bm, H, 21, 0.4);
    }
    p.build(body);
    if (!ship.userData.launchers.length) launcher(0, ship.userData.deckY + 0.1);
    return ship;
  }

  makeMissile() {
    const m = this.materials('own');
    const red = this._missileRed ||= new THREE.MeshStandardMaterial({ color: 0xe8202a, flatShading: true });
    const p = new Parts({ ...m, red });
    p.add(B(0.12, 0.5, 0.12), 'white', [0, 0, 0]);
    p.add(B(0.08, 0.14, 0.08), 'red', [0, 0.32, 0]);
    p.add(B(0.26, 0.1, 0.02), 'red', [0, -0.2, 0]);
    p.add(B(0.02, 0.1, 0.26), 'red', [0, -0.2, 0]);
    const g = new THREE.Group(); p.build(g, false); g.scale.setScalar(1.25);
    return g;
  }

  makeMissMarker() {
    const g = new THREE.Group();
    const p = new VParts(this.materials('own'));
    p.add(B(0.22, 0.18, 0.22), 'white', [0, 0.08, 0]);
    p.add(B(0.24, 0.05, 0.24), 'accent', [0, 0.1, 0]);
    p.build(g);
    return g;
  }

  makeHitMarker() {
    const g = new THREE.Group();
    const red = this._pegRed ||= new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0x7a0000, flatShading: true });
    const p = new Parts({ red, dark: this.materials('own').dark });
    p.add(B(0.14, 0.36, 0.14), 'red', [0, 0.18, 0]);
    p.add(B(0.34, 0.05, 0.34), 'dark', [0, 0.05, 0]);
    p.build(g);
    return g;
  }
}
