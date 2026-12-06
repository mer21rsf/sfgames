// renderer3d.js — "3D Cartoon" style (Three.js).
// Toy-like animated-film look: soft lights, cartoon ocean shader, detailed procedural warships,
// missiles with smoke trails, fireball explosions, water splashes, burning wrecks, sinking ships.
// rendererVoxel.js extends this class and swaps the models/textures for a blocky look.
import * as THREE from '../lib/three.module.js';
import { SIZE, SHIP_SIZE, shipCells, randomFleet } from './game.js';

export const BOARD_X = { own: -6.6, enemy: 6.6 };
export const FONT = '"Baloo 2","Nunito",ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif';
const PI = Math.PI;
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

// ---------- small helpers ----------
export const srgb = hex => new V3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
export const rgbArr = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
export const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = {
  linear: k => k,
  inOut: k => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  out: k => 1 - Math.pow(1 - k, 3),
  in: k => k * k * k,
  back: k => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Merge geometries (already transformed) into one non-indexed geometry. */
export function mergeGeos(geos) {
  const parts = geos.map(g => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  let count = 0;
  for (const g of parts) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  geos.forEach(g => g.dispose());
  parts.forEach(g => g.dispose());
  return out;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function xf(pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  _e.set(rot[0], rot[1], rot[2]);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new V3(...pos), _q.clone(), new V3(...scl));
}

/** Collects static geometry per material and merges it → few draw calls per ship. */
export class Parts {
  constructor(mats) { this.mats = mats; this.buckets = {}; }
  add(geo, mat, pos, rot, scl) { return this.addM(geo, mat, xf(pos, rot, scl)); }
  addM(geo, mat, matrix) { geo.applyMatrix4(matrix); (this.buckets[mat] ||= []).push(geo); return this; }
  build(group, shadows = true) {
    for (const k in this.buckets) {
      const mesh = new THREE.Mesh(mergeGeos(this.buckets[k]), this.mats[k]);
      mesh.castShadow = shadows; mesh.receiveShadow = shadows;
      group.add(mesh);
    }
    this.buckets = {};
    return group;
  }
}

export function roundRectShape(w, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -d / 2;
  r = Math.min(r, w / 2, d / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Top-view hull outline: rounded stern, sharp curved bow, bow pointing +X. */
export function hullShape(L, B, bow = 0.3, sternR = 0.12) {
  const hl = L / 2, hb = B / 2, bx = hl - L * bow, s = new THREE.Shape();
  s.moveTo(-hl + sternR, -hb);
  s.lineTo(bx, -hb);
  s.bezierCurveTo(bx + (hl - bx) * 0.55, -hb, hl - 0.02, -hb * 0.3, hl, 0);
  s.bezierCurveTo(hl - 0.02, hb * 0.3, bx + (hl - bx) * 0.55, hb, bx, hb);
  s.lineTo(-hl + sternR, hb);
  s.quadraticCurveTo(-hl, hb, -hl, hb - sternR);
  s.lineTo(-hl, -hb + sternR);
  s.quadraticCurveTo(-hl, -hb, -hl + sternR, -hb);
  return s;
}

/** Extrude a top-view shape upward from y0 with height h (soft bevel = toy look). */
export function slab(shape, y0, h, bevel = 0.02, seg = 12) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, h - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 2, curveSegments: seg,
  });
  g.rotateX(-PI / 2);
  g.translate(0, y0 + bevel, 0);
  return g;
}

export function rbox(w, h, d, r = 0.03, bevel = 0.012) { return slab(roundRectShape(w, d, r), 0, h, bevel, 4); }

export function textTexture(text, { size = 64, color = '#ffffff', stroke = '#0b2545', font = FONT, pixel = false } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const f = `900 ${size}px ${font}`;
  g.font = f;
  const pad = Math.ceil(size * 0.3);
  c.width = Math.ceil(g.measureText(text).width) + pad * 2;
  c.height = Math.ceil(size * 1.3) + pad;
  g.font = f;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (pixel) g.imageSmoothingEnabled = false;
  g.lineWidth = size * 0.2; g.strokeStyle = stroke;
  g.strokeText(text, c.width / 2, c.height / 2);
  g.fillStyle = color;
  g.fillText(text, c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (pixel) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.userData.aspect = c.width / c.height;
  return t;
}

// ---------- GPU particles (one draw call per blend mode) ----------
const P_VERT = `
attribute float psize; attribute float palpha; attribute vec3 pcolor;
varying vec3 vColor; varying float vAlpha;
uniform float uScale;
void main(){
  vColor = pcolor; vAlpha = palpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = psize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const P_FRAG = `
uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
void main(){
  vec4 t = texture2D(map, gl_PointCoord);
  float a = t.a * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * t.rgb, a);
}`;

export class Particles {
  constructor(max, blending, texture) {
    this.max = max; this.n = 0;
    const F = n => new Float32Array(n);
    this.pos = F(max * 3); this.vel = F(max * 3); this.col = F(max * 3);
    this.c0 = F(max * 3); this.c1 = F(max * 3);
    this.size = F(max); this.alpha = F(max);
    this.life = F(max); this.maxLife = F(max); this.s0 = F(max); this.s1 = F(max);
    this.a0 = F(max); this.a1 = F(max); this.drag = F(max); this.grav = F(max); this.delay = F(max);
    const geo = new THREE.BufferGeometry();
    const attr = (name, arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    this.aPos = attr('position', this.pos, 3);
    this.aCol = attr('pcolor', this.col, 3);
    this.aSize = attr('psize', this.size, 1);
    this.aAlpha = attr('palpha', this.alpha, 1);
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, uScale: { value: 400 } },
      vertexShader: P_VERT, fragmentShader: P_FRAG,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2;
    this.rate = 1;
  }

  spawn(o) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    const p = o.p, v = o.v || [0, 0, 0], c0 = o.c0 || [1, 1, 1], c1 = o.c1 || c0;
    this.pos[i3] = p[0]; this.pos[i3 + 1] = p[1]; this.pos[i3 + 2] = p[2];
    this.vel[i3] = v[0]; this.vel[i3 + 1] = v[1]; this.vel[i3 + 2] = v[2];
    this.c0[i3] = c0[0]; this.c0[i3 + 1] = c0[1]; this.c0[i3 + 2] = c0[2];
    this.c1[i3] = c1[0]; this.c1[i3 + 1] = c1[1]; this.c1[i3 + 2] = c1[2];
    this.col[i3] = c0[0]; this.col[i3 + 1] = c0[1]; this.col[i3 + 2] = c0[2];
    this.life[i] = 0; this.maxLife[i] = o.life || 1;
    this.s0[i] = o.s0 ?? 0.5; this.s1[i] = o.s1 ?? this.s0[i];
    this.a0[i] = o.a0 ?? 1; this.a1[i] = o.a1 ?? 0;
    this.drag[i] = o.drag || 0; this.grav[i] = o.grav || 0; this.delay[i] = o.delay || 0;
    this.size[i] = 0; this.alpha[i] = 0;
  }

  copy(d, s) {
    const d3 = d * 3, s3 = s * 3;
    for (const a of [this.pos, this.vel, this.col, this.c0, this.c1]) { a[d3] = a[s3]; a[d3 + 1] = a[s3 + 1]; a[d3 + 2] = a[s3 + 2]; }
    for (const a of [this.size, this.alpha, this.life, this.maxLife, this.s0, this.s1, this.a0, this.a1, this.drag, this.grav, this.delay]) a[d] = a[s];
  }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.delay[i] > 0) { this.delay[i] -= dt; this.alpha[i] = 0; continue; }
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.copy(i, this.n - 1); this.n--; i--; continue; }
      const k = this.life[i] / this.maxLife[i], i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr + this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = lerp(this.s0[i], this.s1[i], k);
      this.alpha[i] = lerp(this.a0[i], this.a1[i], k) * Math.min(1, this.life[i] / 0.05);
      const ck = Math.min(1, k * 1.6);
      this.col[i3] = lerp(this.c0[i3], this.c1[i3], ck);
      this.col[i3 + 1] = lerp(this.c0[i3 + 1], this.c1[i3 + 1], ck);
      this.col[i3 + 2] = lerp(this.c0[i3 + 2], this.c1[i3 + 2], ck);
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
  }

  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}

// ---------- ocean + sky shaders ----------
const WAVE_GLSL = `
uniform float uTime; uniform float uVoxel;
float waveH(vec2 p){
  float d = length(p * vec2(0.8, 1.2));
  float amp = mix(0.05, 0.55, smoothstep(15.0, 60.0, d));
  float h = sin(p.x*0.33 + uTime*1.05)*0.5 + sin(p.y*0.41 - uTime*0.85)*0.42
          + sin((p.x+p.y)*0.83 + uTime*1.7)*0.18 + sin((p.x-p.y)*1.31 - uTime*2.2)*0.08;
  return h * amp;
}
vec2 qp(vec2 p){ return uVoxel > 0.5 ? floor(p * 1.0) + 0.5 : p; }`;

const OCEAN_VERT = WAVE_GLSL + `
varying vec3 vWorld; varying float vH;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  float h = waveH(qp(w.xz));
  w.y += h; vH = h; vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const OCEAN_FRAG = WAVE_GLSL + `
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uFoam; uniform vec3 uFog; uniform vec3 uSun;
varying vec3 vWorld; varying float vH;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 p = qp(vWorld.xz);
  float e = 0.18;
  float hx = waveH(p + vec2(e,0.)) - waveH(p - vec2(e,0.));
  float hz = waveH(p + vec2(0.,e)) - waveH(p - vec2(0.,e));
  vec3 n = normalize(vec3(-hx, 2.0*e, -hz));
  if (uVoxel < 0.5) n = normalize(n + vec3(sin(p.x*2.7 + uTime*1.9)*0.05 + sin(p.y*4.1 - uTime*2.3)*0.03, 0.0, cos(p.y*2.3 - uTime*1.6)*0.05 + cos(p.x*3.7 + uTime*2.1)*0.03));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = mix(uDeep, uShallow, clamp(0.45 + vH * 1.6 + n.x * 0.4, 0.0, 1.0));
  col = mix(col, uSky, fres * 0.6);
  vec3 hlf = normalize(uSun + v);
  float spec = pow(max(dot(n, hlf), 0.0), uVoxel > 0.5 ? 40.0 : 160.0);
  col += vec3(1.0, 0.97, 0.9) * (uVoxel > 0.5 ? step(0.5, spec) * 0.5 : spec * 1.2);
  // cartoon sparkle streaks + crest foam far away
  float sparkle = smoothstep(0.92, 1.0, sin(p.x*1.9 + uTime*0.8 + sin(p.y*0.7)) * sin(p.y*2.3 - uTime*0.6));
  float crest = smoothstep(0.18, 0.32, vH);
  col = mix(col, uFoam, clamp(sparkle * 0.35 + crest * 0.55, 0.0, 1.0));
  if (uVoxel > 0.5) col *= 0.93 + hash(floor(vWorld.xz * 2.0)) * 0.1;
  float dist = length(vWorld - cameraPosition);
  col = mix(col, uFog, smoothstep(60.0, 210.0, dist));
  gl_FragColor = vec4(col, 1.0);
}`;

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform float uVoxel;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
  float s = max(dot(d, normalize(uSun)), 0.0);
  if (uVoxel > 0.5) col += step(0.995, s) * vec3(1.0, 0.95, 0.7);
  else col += pow(s, 600.0) * vec3(1.0, 0.95, 0.8) * 1.4 + pow(s, 12.0) * vec3(1.0, 0.85, 0.6) * 0.25;
  gl_FragColor = vec4(col, 1.0);
}`;

const PALETTES = {
  own: { hull: 0x93a7bd, sup: 0xe3eaf2, deck: 0xc49a6c, accent: 0x2e86de },
  enemy: { hull: 0x7d7186, sup: 0xcfc4d6, deck: 0x9c7a5a, accent: 0xe74c3c },
};

// =====================================================================================
export class Renderer3D {
  constructor(container, opts = {}) {
    this.container = container;
    this.quality = opts.quality || 'medium';
    this.voxel = false;
    this.hooks = { onFire() {}, onLaunch() {}, onImpact() {}, onSunk() {} };
    this.labels = { own: 'YOUR FLEET', enemy: 'ENEMY WATERS' };
    this.colors = { own: PALETTES.own.accent, enemy: PALETTES.enemy.accent };
    this.font = FONT;
    this.insets = { top: 0, bottom: 0 };
  }

  /** Screen space covered by the HUD (px) so boards are framed in the free area. */
  setInsets(top, bottom) { this.insets = { top: Math.max(0, top), bottom: Math.max(0, bottom) }; }

  // ---------------- setup ----------------
  init() {
    const q = this.qualitySettings();
    this.renderer = new THREE.WebGLRenderer({ antialias: q.aa, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(q.pr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = q.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'stage-canvas';
    this.container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.horizon = 0xbfe6ff;
    this.scene.fog = new THREE.Fog(this.horizon, 70, 230);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
    this.camPos = new V3(0, 30, 30); this.camLook = new V3();
    this.camTargetPos = this.camPos.clone(); this.camTargetLook = new V3();
    this.camera.position.copy(this.camPos);

    this.mats = {};
    this.tweens = [];
    this.fires = [];
    this.debris = [];
    this.rings = [];
    this.flags = [];
    this.bobbers = [];
    this.shake = 0;
    this.time = 0;
    this.focusMode = 'own';
    this.demo = false;
    this.fpsFrames = 0; this.fpsTime = 0; this.fps = 60;

    this.buildLights(q);
    this.buildSky();
    this.buildOcean(q);
    this.buildClouds();
    this.buildParticles();
    this.boards = {};
    for (const name of ['own', 'enemy']) this.buildBoard(name);
    this.buildAim();
    this.buildGhost();
    this.flash = new THREE.PointLight(0xffaa55, 0, 14, 2);
    this.scene.add(this.flash);

    this.raycaster = new THREE.Raycaster();
    this.pickPlane = new THREE.Plane(new V3(0, 1, 0), -0.1);
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.running = true;
    this.last = performance.now();
    this._loop = () => this.loop();
    this.raf = requestAnimationFrame(this._loop);
  }

  qualitySettings() {
    const dpr = window.devicePixelRatio || 1;
    const qs = {
      low: { pr: 1, aa: false, shadows: 0, ocean: 90, particles: 0.5 },
      medium: { pr: Math.min(dpr, 1.5), aa: true, shadows: 1024, ocean: 150, particles: 0.8 },
      high: { pr: Math.min(dpr, 2), aa: true, shadows: 2048, ocean: 220, particles: 1 },
    };
    return qs[this.quality] || qs.medium;
  }

  buildLights(q) {
    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x3a6f99, 1.9);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
    sun.position.set(14, 26, 12);
    sun.castShadow = q.shadows > 0;
    if (sun.castShadow) {
      sun.shadow.mapSize.set(q.shadows, q.shadows);
      const c = sun.shadow.camera;
      c.left = -17; c.right = 17; c.top = 11; c.bottom = -11; c.near = 1; c.far = 70;
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    }
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    this.sunDir = sun.position.clone().normalize();
  }

  buildSky() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: srgb(0x3d9bff) }, uHorizon: { value: srgb(this.horizon) }, uSun: { value: this.sunDir.clone() }, uVoxel: { value: this.voxel ? 1 : 0 } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
    this.scene.add(this.sky);
  }

  buildOcean(q) {
    const geo = new THREE.PlaneGeometry(520, 520, q.ocean, q.ocean);
    geo.rotateX(-PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uVoxel: { value: this.voxel ? 1 : 0 },
        uDeep: { value: srgb(0x0b5394) }, uShallow: { value: srgb(0x2fa8dc) }, uSky: { value: srgb(0xcbeeff) },
        uFoam: { value: srgb(0xffffff) }, uFog: { value: srgb(this.horizon) }, uSun: { value: this.sunDir.clone() },
      },
      vertexShader: OCEAN_VERT, fragmentShader: OCEAN_FRAG, fog: false,
    });
    this.ocean = new THREE.Mesh(geo, this.oceanMat);
    this.ocean.frustumCulled = false;
    this.scene.add(this.ocean);
  }

  cloudTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const puffs = [[70, 82, 40], [118, 64, 52], [170, 78, 42], [205, 92, 28], [45, 96, 26], [140, 96, 40]];
    g.fillStyle = 'rgba(160,190,220,0.55)';
    puffs.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y + 8, r, 0, PI * 2); g.fill(); });
    g.fillStyle = '#ffffff';
    puffs.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  buildClouds() {
    this.clouds = new THREE.Group();
    const tex = this.cloudTexture();
    for (let i = 0; i < 14; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false, opacity: rand(0.75, 0.95) });
      const s = new THREE.Sprite(m);
      const a = rand(0, PI * 2), r = rand(170, 320);
      s.position.set(Math.cos(a) * r, rand(35, 85), Math.sin(a) * r - 40);
      const w = rand(55, 110);
      s.scale.set(w, w / 2, 1);
      s.userData.speed = rand(0.4, 1.2);
      this.clouds.add(s);
    }
    this.scene.add(this.clouds);
  }

  particleTexture(kind) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    if (kind === 'soft') {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    } else { // puffy smoke ball with cartoon shading
      const gr = g.createRadialGradient(26, 24, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(225,225,230,0.95)'); gr.addColorStop(0.85, 'rgba(200,200,210,0.5)'); gr.addColorStop(1, 'rgba(200,200,210,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    const t = new THREE.CanvasTexture(c);
    return t;
  }

  buildParticles() {
    const q = this.qualitySettings();
    this.fxAdd = new Particles(2600, THREE.AdditiveBlending, this.particleTexture('soft'));
    this.fxSmoke = new Particles(2600, THREE.NormalBlending, this.particleTexture('puff'));
    this.fxAdd.rate = this.fxSmoke.rate = q.particles;
    this.scene.add(this.fxSmoke.points, this.fxAdd.points);
  }

  buoyGeometry() { return new THREE.SphereGeometry(0.09, 12, 8); }

  buildBoard(name) {
    const x = BOARD_X[name];
    const group = new THREE.Group();
    group.position.x = x;
    this.scene.add(group);
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: name === 'own' ? 0x06345c : 0x3a0c2c, transparent: true, opacity: 0.22, depthWrite: false }));
    tile.position.y = 0.085; tile.renderOrder = 1;
    group.add(tile);
    const lines = [];
    for (let i = 0; i <= SIZE; i++) {
      const w = (i === 0 || i === SIZE) ? 0.07 : 0.035;
      lines.push(new THREE.BoxGeometry(w, 0.01, SIZE).translate(-SIZE / 2 + i, 0, 0));
      lines.push(new THREE.BoxGeometry(SIZE, 0.01, w).translate(0, 0, -SIZE / 2 + i));
    }
    const grid = new THREE.Mesh(mergeGeos(lines), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    grid.position.y = 0.1; grid.renderOrder = 1;
    group.add(grid);
    // floating buoy rope around the board
    const pts = [];
    for (let i = 0; i < SIZE; i++) { pts.push([-5 + i, -5], [5, -5 + i], [5 - i, 5], [-5, 5 - i]); }
    const buoys = new THREE.InstancedMesh(this.buoyGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.4 }), pts.length);
    const col = new THREE.Color();
    pts.forEach(([bx, bz], i) => {
      buoys.setMatrixAt(i, new THREE.Matrix4().makeTranslation(bx, 0.1, bz));
      buoys.setColorAt(i, col.set(i % 2 ? 0xffffff : (name === 'own' ? 0xff6b3d : 0xff3d6b)));
    });
    buoys.castShadow = true;
    group.add(buoys);
    const rope = new THREE.MeshStandardMaterial({ color: 0xe9c89b, roughness: 0.9 });
    for (const [w, d, px, pz] of [[SIZE, 0.03, 0, -5], [SIZE, 0.03, 0, 5], [0.03, SIZE, -5, 0], [0.03, SIZE, 5, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), rope); m.position.set(px, 0.12, pz); group.add(m);
    }
    // labels
    const labelMats = [];
    const pixel = this.voxel;
    for (let i = 0; i < SIZE; i++) {
      for (const [txt, px, pz] of [['ABCDEFGHIJ'[i], -5.62, -4.5 + i], [String(i + 1), -4.5 + i, -5.6]]) {
        const tex = textTexture(txt, { size: 56, pixel, font: this.font });
        const m = new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true });
        labelMats.push(m);
        const s = new THREE.Sprite(m);
        s.position.set(px, 0.35, pz);
        s.scale.set(0.62 * tex.userData.aspect, 0.62, 1);
        group.add(s);
      }
    }
    const title = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
    title.position.set(0, 0.9, -6.75);
    group.add(title);
    // hidden groups
    const ships = new THREE.Group(); group.add(ships);
    const marks = new THREE.Group(); group.add(marks);
    this.boards[name] = { name, x, group, ships, marks, title, shipMap: new Map(), markers: new Map(), sunk: new Set() };
    this.setTitle(name);
  }

  setTitle(name) {
    const b = this.boards[name];
    if (!b) return;
    const tex = textTexture(this.labels[name], { size: 72, color: name === 'own' ? '#ffffff' : '#ffe9e9', stroke: name === 'own' ? '#0b4f8a' : '#8a0b2e', pixel: this.voxel, font: this.font });
    if (b.title.material.map) b.title.material.map.dispose();
    b.title.material.map = tex; b.title.material.needsUpdate = true;
    b.title.scale.set(0.95 * tex.userData.aspect, 0.95, 1);
  }

  setLabels(labels) { this.labels = { ...this.labels, ...labels }; if (this.boards) for (const n of ['own', 'enemy']) this.setTitle(n); }

  buildAim() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.43, 40), mat);
    ring.rotation.x = -PI / 2; g.add(ring);
    const ticks = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.2), mat);
      t.rotation.x = -PI / 2; t.position.set(Math.cos(i * PI / 2) * 0.5, 0, Math.sin(i * PI / 2) * 0.5);
      t.rotation.z = i * PI / 2;
      ticks.add(t);
    }
    g.add(ticks);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), mat); dot.rotation.x = -PI / 2; g.add(dot);
    const square = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.22, depthWrite: false }));
    square.position.y = -0.005; g.add(square);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 4.5; g.add(beam);
    g.position.y = 0.13;
    g.visible = false;
    g.renderOrder = 4;
    this.aim = { group: g, mat, ticks, beam, square, locked: false };
    this.scene.add(g);
  }

  setAim(board, r, c, locked = false) {
    if (board == null) { this.aim.group.visible = false; return; }
    const b = this.boards[board];
    this.aim.group.visible = true;
    this.aim.group.position.set(b.x - 4.5 + c, 0.13, -4.5 + r);
    this.aim.locked = locked;
    this.aim.mat.color.set(locked ? 0xffd23f : 0xff3b3b);
    this.aim.square.material.color.set(locked ? 0xffd23f : 0xff3b3b);
    this.aim.beam.visible = locked;
  }

  buildGhost() {
    this.ghostMats = {
      ok: new THREE.MeshBasicMaterial({ color: 0x5cff8f, transparent: true, opacity: 0.55, depthWrite: false }),
      bad: new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: 0.55, depthWrite: false }),
      cellOk: new THREE.MeshBasicMaterial({ color: 0x5cff8f, transparent: true, opacity: 0.3, depthWrite: false }),
      cellBad: new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: 0.3, depthWrite: false }),
    };
    this.ghostCells = [];
    const geo = new THREE.PlaneGeometry(0.94, 0.94).rotateX(-PI / 2);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(geo, this.ghostMats.cellOk);
      m.visible = false; m.position.y = 0.12; m.renderOrder = 2;
      this.boards.own.group.add(m);
      this.ghostCells.push(m);
    }
    this.ghostModels = {};
  }

  // ---------------- materials + models ----------------
  materials(side) {
    if (this.mats[side]) return this.mats[side];
    const pal = PALETTES[side];
    const S = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...extra });
    const m = {
      hull: S(pal.hull), sup: S(pal.sup), deck: S(pal.deck, { roughness: 0.8 }),
      bottom: S(0xc0392b, { roughness: 0.7 }), stripe: S(0x22313f), metal: S(0x6c7a89, { metalness: 0.3 }),
      dark: S(0x2b2f36, { roughness: 0.6 }), window: S(0x16324f, { emissive: 0x0d2a4a, roughness: 0.2, metalness: 0.4 }),
      accent: S(this.colors[side], { roughness: 0.5 }), orange: S(0xff8a1f), white: S(0xf5f7fa), yellow: S(0xffcc33),
      sub: S(side === 'own' ? 0x34495e : 0x4a3a52, { roughness: 0.45 }), jet: S(0xb8c4cf, { metalness: 0.2 }),
      flight: S(0xffffff, { map: this.flightDeckTexture(), roughness: 0.85 }), glass: S(0x9bd3ff, { emissive: 0x1d4f7a, roughness: 0.1 }),
    };
    m.flag = new THREE.MeshStandardMaterial({ color: this.colors[side], side: THREE.DoubleSide, roughness: 0.7 });
    this.mats[side] = m;
    return m;
  }

  setColors(colors) {
    for (const side of ['own', 'enemy']) {
      if (!colors[side]) continue;
      this.colors[side] = colors[side];
      if (this.mats[side]) { this.mats[side].accent.color.set(colors[side]); this.mats[side].flag.color.set(colors[side]); }
    }
  }

  flightDeckTexture() {
    if (this._flightTex) return this._flightTex;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#4b535d'; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 1024, Math.random() * 256, 3, 3); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 6;
    g.strokeRect(10, 10, 1004, 236);
    g.setLineDash([40, 30]); g.beginPath(); g.moveTo(40, 128); g.lineTo(990, 128); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = '#ffd23f'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(60, 200); g.lineTo(700, 70); g.stroke();
    g.beginPath(); g.moveTo(60, 230); g.lineTo(700, 100); g.stroke();
    g.fillStyle = '#3a4048'; g.fillRect(560, 160, 90, 70); g.fillRect(250, 20, 80, 60);
    g.fillStyle = '#ffffff'; g.font = '900 110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(900, 128); g.rotate(PI / 2); g.fillText('77', 0, 0); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    this._flightTex = t;
    return t;
  }

  hullNumberTexture(num) {
    this._numTex ||= {};
    if (this._numTex[num]) return this._numTex[num];
    const t = textTexture(String(num), { size: 64, color: '#ffffff', stroke: '#1c2833', pixel: this.voxel, font: this.font });
    this._numTex[num] = t;
    return t;
  }

  /** Builds a turret group. s = scale, n = barrels. Returns group with userData {gun, tips}. */
  turret(m, s, n, { aft = false, modern = false } = {}) {
    const g = new THREE.Group(), gun = new THREE.Group(), p = new Parts(m), pg = new Parts(m);
    p.add(new THREE.CylinderGeometry(0.17 * s, 0.19 * s, 0.05 * s, 20), 'metal', [0, 0.025 * s, 0]);
    if (modern) {
      p.add(new THREE.SphereGeometry(0.15 * s, 18, 10, 0, PI * 2, 0, PI / 2), 'sup', [0, 0.05 * s, 0], [0, 0, 0], [1.25, 0.9, 1]);
    } else {
      const sh = new THREE.Shape();
      sh.moveTo(-0.17 * s, -0.13 * s); sh.lineTo(0.08 * s, -0.13 * s);
      sh.quadraticCurveTo(0.2 * s, -0.12 * s, 0.2 * s, 0); sh.quadraticCurveTo(0.2 * s, 0.12 * s, 0.08 * s, 0.13 * s);
      sh.lineTo(-0.17 * s, 0.13 * s); sh.lineTo(-0.17 * s, -0.13 * s);
      p.addM(slab(sh, 0.05 * s, 0.12 * s, 0.022 * s, 8), 'hull', xf());
      p.add(new THREE.BoxGeometry(0.05 * s, 0.03 * s, 0.05 * s), 'dark', [-0.1 * s, 0.185 * s, 0.07 * s]);
      p.add(new THREE.CylinderGeometry(0.02 * s, 0.02 * s, 0.03 * s, 8), 'dark', [-0.06 * s, 0.185 * s, -0.07 * s]);
    }
    const tips = [];
    const spacing = 0.075 * s;
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * spacing;
      const len = (modern ? 0.34 : 0.44) * s;
      pg.add(new THREE.CylinderGeometry(0.018 * s, 0.024 * s, len, 10), 'dark', [len / 2, 0, z], [0, 0, -PI / 2]);
      pg.add(new THREE.CylinderGeometry(0.027 * s, 0.027 * s, 0.04 * s, 10), 'dark', [len - 0.02 * s, 0, z], [0, 0, -PI / 2]);
      const tip = new THREE.Object3D(); tip.position.set(len + 0.02 * s, 0, z); gun.add(tip); tips.push(tip);
    }
    pg.build(gun);
    gun.position.set(0.12 * s, 0.11 * s, 0);
    gun.userData.restX = gun.position.x;
    p.build(g);
    g.add(gun);
    g.rotation.y = aft ? PI : 0;
    g.userData = { gun, tips, restYaw: g.rotation.y };
    return g;
  }

  hull(p, L, B, H, bow = 0.3) {
    p.addM(slab(hullShape(L * 0.97, B * 0.84, bow), -0.22, 0.24, 0.03), 'bottom', xf());
    p.addM(slab(hullShape(L * 0.99, B * 0.95, bow), 0.0, 0.06, 0.012), 'stripe', xf());
    p.addM(slab(hullShape(L, B, bow), 0.05, H - 0.05, 0.03), 'hull', xf());
    p.addM(slab(hullShape(L * 0.955, B * 0.86, bow), H - 0.005, 0.03, 0), 'deck', xf());
  }

  mast(p, ship, m, x, y, h, z = 0) {
    p.add(new THREE.CylinderGeometry(0.012, 0.018, h, 8), 'metal', [x, y + h / 2, z]);
    p.add(new THREE.BoxGeometry(0.02, 0.015, 0.26), 'metal', [x, y + h * 0.72, z]);
    p.add(new THREE.SphereGeometry(0.025, 10, 8), 'white', [x, y + h + 0.01, z]);
    const spin = new THREE.Group();
    const sp = new Parts(m);
    sp.add(new THREE.BoxGeometry(0.035, 0.05, 0.24), 'metal', [0, 0, 0]);
    sp.add(new THREE.BoxGeometry(0.02, 0.02, 0.02), 'dark', [0, -0.035, 0]);
    sp.build(spin);
    spin.position.set(x, y + h * 0.86, z);
    ship.userData.body.add(spin);
    ship.userData.spinners.push(spin);
    // flag
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.11, 8, 1), m.flag);
    flag.geometry.translate(0.085, 0, 0);
    flag.position.set(x, y + h - 0.06, z);
    flag.userData.base = flag.geometry.attributes.position.array.slice();
    ship.userData.body.add(flag);
    this.flags.push(flag);
  }

  funnel(p, x, y, h, r = 0.08) {
    p.add(new THREE.CylinderGeometry(r * 0.9, r, h, 18), 'sup', [x, y + h / 2, 0], [0, 0, 0.12], [1, 1, 1.35]);
    p.add(new THREE.CylinderGeometry(r * 0.94, r * 0.92, 0.05, 18), 'dark', [x - Math.sin(0.12) * h, y + h + 0.01, 0], [0, 0, 0.12], [1, 1, 1.35]);
    p.add(new THREE.TorusGeometry(r * 0.92, 0.012, 6, 18), 'accent', [x - Math.sin(0.12) * h * 0.7, y + h * 0.72, 0], [PI / 2, 0.12, 0], [1, 1.35, 1]);
  }

  block(p, mat, w, h, d, x, y, z = 0, win = true) {
    p.addM(rbox(w, h, d, 0.035), mat, xf([x, y, z]));
    if (win) p.addM(rbox(w + 0.012, h * 0.22, d + 0.012, 0.035, 0), 'window', xf([x, y + h * 0.6, z]));
  }

  lifeboat(p, x, y, z) {
    p.add(new THREE.SphereGeometry(0.04, 10, 6), 'orange', [x, y, z], [0, 0, 0], [2.3, 0.9, 1]);
    p.add(new THREE.BoxGeometry(0.15, 0.012, 0.07), 'white', [x, y + 0.03, z]);
  }

  hullNumbers(ship, L, B, H, num, x) {
    this._numMat ||= {};
    const mat = this._numMat[num] ||= new THREE.MeshBasicMaterial({ map: this.hullNumberTexture(num), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const a = this.hullNumberTexture(num).userData.aspect;
    for (const side of [1, -1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.17 * a, 0.17), mat);
      pl.position.set(x, H * 0.62, side * (B / 2 + 0.035));
      if (side < 0) pl.rotation.y = PI;
      ship.userData.body.add(pl);
    }
  }

  jet(p, x, y, z, yaw, s = 1) {
    const M = xf([x, y, z], [0, yaw, 0], [s, s, s]);
    const add = (geo, mat, pos, rot, scl) => { geo.applyMatrix4(xf(pos, rot, scl)); p.addM(geo, mat, M); };
    add(new THREE.CylinderGeometry(0.022, 0.03, 0.3, 8), 'jet', [0, 0.03, 0], [0, 0, -PI / 2]);
    add(new THREE.ConeGeometry(0.022, 0.09, 8), 'jet', [0.195, 0.03, 0], [0, 0, -PI / 2]);
    add(new THREE.SphereGeometry(0.02, 8, 6), 'glass', [0.09, 0.05, 0], [0, 0, 0], [2, 1, 1]);
    const wing = new THREE.Shape(); wing.moveTo(0.05, 0); wing.lineTo(-0.08, 0.16); wing.lineTo(-0.12, 0.16); wing.lineTo(-0.08, 0); wing.lineTo(-0.12, -0.16); wing.lineTo(-0.08, -0.16); wing.lineTo(0.05, 0);
    const wg = slab(wing, 0.025, 0.01, 0, 2); add(wg, 'jet', [0, 0, 0]);
    add(new THREE.BoxGeometry(0.06, 0.08, 0.008), 'jet', [-0.12, 0.08, 0.025], [0.25, 0, 0]);
    add(new THREE.BoxGeometry(0.06, 0.08, 0.008), 'jet', [-0.12, 0.08, -0.025], [-0.25, 0, 0]);
  }

  /** Detailed cartoon warship. Ship faces +X, centred on its cells. */
  buildShip(type, side) {
    const m = this.materials(side);
    const ship = new THREE.Group();
    const body = new THREE.Group();
    ship.add(body);
    ship.userData = { type, side, body, turrets: [], launchers: [], spinners: [], deckY: 0.3, phase: rand(0, 10) };
    body.userData = { baseY: 0, roll: 0, pitch: 0, sunk: false };
    const p = new Parts(m);
    const n = SHIP_SIZE[type];
    const L = n - 0.12;
    const addTurret = (t, x, y, z = 0) => { t.position.set(x, y, z); body.add(t); ship.userData.turrets.push(t); };

    if (type === 'carrier') {
      const B = 0.82, H = 0.34;
      this.hull(p, L, B, H, 0.22);
      ship.userData.deckY = H + 0.1;
      p.add(new THREE.BoxGeometry(L * 1.0, 0.07, B * 1.42), 'flight', [0.02, H + 0.06, -0.06]);
      p.add(new THREE.BoxGeometry(L * 0.96, 0.05, B * 1.32), 'hull', [0, H + 0.0, -0.06]);
      // island
      const iz = B * 0.52;
      this.block(p, 'sup', 0.72, 0.2, 0.2, 0.35, H + 0.095, iz);
      this.block(p, 'sup', 0.46, 0.18, 0.17, 0.42, H + 0.29, iz);
      this.block(p, 'sup', 0.3, 0.12, 0.15, 0.48, H + 0.46, iz);
      this.funnel(p, 0.18, H + 0.29, 0.22, 0.06);
      this.mast(p, ship, m, 0.5, H + 0.58, 0.42, iz);
      const dish = new THREE.Group(); const dp = new Parts(m);
      dp.add(new THREE.SphereGeometry(0.08, 14, 8, 0, PI * 2, 0, PI / 2.6), 'white', [0, 0, 0], [0, 0, PI / 2]);
      dp.build(dish); dish.position.set(0.3, H + 0.62, iz); body.add(dish); ship.userData.spinners.push(dish);
      // aircraft on deck
      this.jet(p, -1.7, H + 0.1, -0.35, 0.5); this.jet(p, -1.35, H + 0.1, -0.35, 0.5);
      this.jet(p, -1.0, H + 0.1, -0.35, 0.5); this.jet(p, 1.6, H + 0.1, -0.12, 0);
      this.jet(p, -0.2, H + 0.1, 0.18, PI * 0.95);
      // helicopter with spinning rotor
      p.add(new THREE.SphereGeometry(0.06, 10, 8), 'accent', [-2.05, H + 0.15, 0.2], [0, 0, 0], [1.6, 1, 1]);
      p.add(new THREE.CylinderGeometry(0.012, 0.02, 0.18, 6), 'accent', [-2.2, H + 0.16, 0.2], [0, 0, -PI / 2]);
      const rotor = new THREE.Group(); const rp = new Parts(m);
      rp.add(new THREE.BoxGeometry(0.34, 0.006, 0.025), 'dark'); rp.add(new THREE.BoxGeometry(0.025, 0.006, 0.34), 'dark');
      rp.build(rotor); rotor.position.set(-2.05, H + 0.23, 0.2); body.add(rotor); ship.userData.spinners.push(rotor);
      rotor.userData.fast = true;
      const launcher = new THREE.Object3D(); launcher.position.set(1.9, H + 0.2, 0.2); body.add(launcher);
      ship.userData.launchers.push(launcher);
      this.hullNumbers(ship, L, B, H, 77, 1.3);
      // small deck guns
      addTurret(this.turret(m, 0.5, 1, { modern: true }), -2.15, H + 0.1, -0.42);
    } else if (type === 'battleship') {
      const B = 0.7, H = 0.29;
      this.hull(p, L, B, H, 0.32);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 1, 3), 1.08, H + 0.03);
      p.add(new THREE.CylinderGeometry(0.17, 0.19, 0.09, 20), 'hull', [0.64, H + 0.045, 0]);
      addTurret(this.turret(m, 1, 3), 0.64, H + 0.1);
      addTurret(this.turret(m, 1, 3, { aft: true }), -1.15, H + 0.03);
      // pagoda superstructure
      this.block(p, 'sup', 0.95, 0.13, 0.48, -0.08, H + 0.02);
      this.block(p, 'sup', 0.58, 0.13, 0.38, 0.02, H + 0.15);
      this.block(p, 'sup', 0.36, 0.14, 0.32, 0.12, H + 0.28);
      this.block(p, 'sup', 0.22, 0.12, 0.24, 0.16, H + 0.42);
      p.add(new THREE.BoxGeometry(0.06, 0.03, 0.4), 'metal', [0.2, H + 0.48, 0]);
      this.funnel(p, -0.32, H + 0.14, 0.3, 0.09);
      this.mast(p, ship, m, 0.12, H + 0.54, 0.45);
      this.mast(p, ship, m, -0.7, H + 0.02, 0.5);
      for (const z of [0.28, -0.28]) {
        addTurret(this.turret(m, 0.42, 2), 0.2, H + 0.03, z);
        addTurret(this.turret(m, 0.42, 2, { aft: true }), -0.45, H + 0.03, z);
        this.lifeboat(p, -0.12, H + 0.2, z * 0.95);
      }
      this.hullNumbers(ship, L, B, H, 63, 1.35);
    } else if (type === 'cruiser') {
      const B = 0.6, H = 0.26;
      this.hull(p, L, B, H, 0.32);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 0.85, 2), 0.85, H + 0.03);
      addTurret(this.turret(m, 0.85, 2, { aft: true }), -0.88, H + 0.03);
      this.block(p, 'sup', 0.8, 0.13, 0.4, 0.0, H + 0.02);
      this.block(p, 'sup', 0.42, 0.14, 0.3, 0.12, H + 0.15);
      this.block(p, 'sup', 0.22, 0.1, 0.22, 0.16, H + 0.29);
      this.funnel(p, -0.22, H + 0.14, 0.24, 0.075);
      this.mast(p, ship, m, 0.14, H + 0.38, 0.4);
      // missile launcher boxes
      for (const z of [0.15, -0.15]) {
        p.add(new THREE.BoxGeometry(0.16, 0.07, 0.11), 'metal', [-0.5, H + 0.06, z], [0, 0, 0.3]);
        p.add(new THREE.BoxGeometry(0.02, 0.06, 0.09), 'accent', [-0.42, H + 0.08, z], [0, 0, 0.3]);
        this.lifeboat(p, -0.25, H + 0.18, z * 1.45);
      }
      const l = new THREE.Object3D(); l.position.set(-0.45, H + 0.15, 0); body.add(l); ship.userData.launchers.push(l);
      this.hullNumbers(ship, L, B, H, 42, 0.95);
    } else if (type === 'submarine') {
      const R = 0.2;
      const pts = [new THREE.Vector2(0, -L / 2)];
      const N = 30;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        let r;
        if (t < 0.28) r = R * (0.15 + 0.85 * Math.sin((t / 0.28) * PI / 2));
        else if (t > 0.86) r = R * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2)));
        else r = R;
        pts.push(new THREE.Vector2(Math.max(r, 0.0005), -L / 2 + t * L));
      }
      const hullGeo = new THREE.LatheGeometry(pts, 24);
      hullGeo.rotateZ(-PI / 2);
      p.addM(hullGeo, 'sub', xf([0, 0.03, 0], [0, 0, 0], [1, 1, 1.1]));
      p.add(new THREE.BoxGeometry(L * 0.62, 0.03, 0.12), 'sub', [0.1, 0.23, 0]);
      p.add(new THREE.BoxGeometry(L * 0.5, 0.008, 0.02), 'accent', [0.1, 0.25, 0]);
      p.addM(slab(roundRectShape(0.46, 0.13, 0.065), 0.2, 0.28, 0.025), 'sub', xf([0.4, 0, 0]));
      p.add(new THREE.BoxGeometry(0.09, 0.012, 0.38), 'sub', [0.45, 0.38, 0]);
      p.add(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 8), 'metal', [0.48, 0.55, 0.02]);
      p.add(new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8), 'metal', [0.38, 0.52, -0.02]);
      p.add(new THREE.BoxGeometry(0.04, 0.02, 0.012), 'metal', [0.5, 0.64, 0.02]);
      p.add(new THREE.BoxGeometry(0.17, 0.26, 0.016), 'sub', [-L / 2 + 0.16, 0.06, 0]);
      p.add(new THREE.BoxGeometry(0.17, 0.016, 0.34), 'sub', [-L / 2 + 0.16, 0.04, 0]);
      for (let i = 0; i < 4; i++) p.add(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 12), 'dark', [0.95 - i * 0.18, 0.25, 0]);
      ship.userData.deckY = 0.25;
      const l = new THREE.Object3D(); l.position.set(0.42, 0.5, 0); body.add(l); ship.userData.launchers.push(l);
      // sail window glow
      p.add(new THREE.BoxGeometry(0.1, 0.03, 0.135), 'window', [0.58, 0.42, 0]);
      body.userData.baseY = -0.04;
    } else { // destroyer
      const B = 0.48, H = 0.23;
      this.hull(p, L, B, H, 0.36);
      ship.userData.deckY = H + 0.05;
      addTurret(this.turret(m, 0.7, 1, { modern: true }), 0.52, H + 0.03);
      this.block(p, 'sup', 0.6, 0.13, 0.34, -0.04, H + 0.02);
      this.block(p, 'sup', 0.3, 0.13, 0.27, 0.06, H + 0.15);
      this.funnel(p, -0.22, H + 0.14, 0.18, 0.06);
      this.mast(p, ship, m, 0.06, H + 0.28, 0.36);
      p.add(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 12), 'white', [-0.55, H + 0.06, 0]);
      p.add(new THREE.SphereGeometry(0.045, 12, 8), 'white', [-0.55, H + 0.1, 0]);
      p.add(new THREE.RingGeometry(0.1, 0.12, 24).rotateX(-PI / 2), 'white', [-0.72, H + 0.03, 0]);
      this.hullNumbers(ship, L, B, H, 21, 0.4);
      this.lifeboat(p, -0.2, H + 0.18, 0.2); this.lifeboat(p, -0.2, H + 0.18, -0.2);
    }
    p.build(body);
    if (!ship.userData.launchers.length && ship.userData.turrets.length) {
      const l = new THREE.Object3D(); l.position.set(0, ship.userData.deckY + 0.1, 0); body.add(l); ship.userData.launchers.push(l);
    }
    return ship;
  }

  makeMissile() {
    const g = new THREE.Group();
    const m = this.materials('own');
    const p = new Parts({ ...m, red: this._missileRed ||= new THREE.MeshStandardMaterial({ color: 0xe8202a, roughness: 0.4 }) });
    p.add(new THREE.CylinderGeometry(0.065, 0.065, 0.5, 14), 'white', [0, 0, 0]);
    p.add(new THREE.ConeGeometry(0.065, 0.2, 14), 'red', [0, 0.35, 0]);
    p.add(new THREE.CylinderGeometry(0.067, 0.067, 0.05, 14), 'red', [0, 0.12, 0]);
    p.add(new THREE.CylinderGeometry(0.05, 0.06, 0.06, 12), 'dark', [0, -0.28, 0]);
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2;
      p.add(new THREE.BoxGeometry(0.008, 0.14, 0.11), 'red', [Math.cos(a) * 0.09, -0.18, Math.sin(a) * 0.09], [0, -a, 0]);
    }
    p.build(g, false);
    g.scale.setScalar(1.25);
    return g;
  }

  makeMissMarker() {
    const g = new THREE.Group();
    const m = this.materials('own');
    const p = new Parts(m);
    p.add(new THREE.SphereGeometry(0.13, 14, 10), 'white', [0, 0.08, 0], [0, 0, 0], [1, 0.8, 1]);
    p.add(new THREE.TorusGeometry(0.13, 0.025, 8, 20), 'accent', [0, 0.08, 0], [PI / 2, 0, 0]);
    p.add(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), 'white', [0, 0.22, 0]);
    p.build(g);
    return g;
  }

  makeHitMarker() {
    const g = new THREE.Group();
    const red = this._pegRed ||= new THREE.MeshStandardMaterial({ color: 0xff2e2e, emissive: 0x7a0000, roughness: 0.35 });
    const p = new Parts({ red, dark: this.materials('own').dark });
    p.add(new THREE.CylinderGeometry(0.07, 0.09, 0.32, 12), 'red', [0, 0.16, 0]);
    p.add(new THREE.SphereGeometry(0.09, 12, 8), 'red', [0, 0.33, 0]);
    p.add(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 16), 'dark', [0, 0.06, 0]);
    p.build(g);
    return g;
  }

  scorch() {
    if (!this._scorchMat) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(10,10,10,0.95)'); gr.addColorStop(0.6, 'rgba(30,25,20,0.7)'); gr.addColorStop(1, 'rgba(30,25,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      this._scorchMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    }
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-PI / 2), this._scorchMat);
    return s;
  }

  // ---------------- board content ----------------
  cellLocal(r, c, y = 0) { return new V3(-4.5 + c, y, -4.5 + r); }
  cellWorld(board, r, c, y = 0) { return new V3(BOARD_X[board] - 4.5 + c, y, -4.5 + r); }

  placeShipGroup(g, ship) {
    const n = SHIP_SIZE[ship.type];
    const cells = shipCells(ship);
    const r = (cells[0][0] + cells[n - 1][0]) / 2, c = (cells[0][1] + cells[n - 1][1]) / 2;
    g.position.set(-4.5 + c, 0, -4.5 + r);
    g.rotation.y = ship.dir === 'H' ? 0 : -PI / 2;
  }

  addShip(board, ship, { reveal = false } = {}) {
    const b = this.boards[board];
    const side = board === 'own' ? 'own' : 'enemy';
    const g = this.buildShip(ship.type, side);
    this.placeShipGroup(g, ship);
    g.userData.def = { ...ship };
    b.ships.add(g);
    b.shipMap.set(ship.type, g);
    if (reveal) g.userData.body.userData.baseY = -0.8;
    return g;
  }

  removeShip(board, type) {
    const b = this.boards[board];
    const g = b.shipMap.get(type);
    if (!g) return;
    b.ships.remove(g);
    b.shipMap.delete(type);
    this.disposeObject(g);
  }

  clearBoard(board) {
    const b = this.boards[board];
    for (const type of [...b.shipMap.keys()]) this.removeShip(board, type);
    for (const mk of b.markers.values()) { b.marks.remove(mk.obj); this.disposeObject(mk.obj, true); if (mk.anchor) mk.anchor.removeFromParent(); }
    b.markers.clear();
    b.sunk.clear();
    this.fires = this.fires.filter(f => f.board !== board);
  }

  shipCovering(board, r, c) {
    for (const g of this.boards[board].shipMap.values()) {
      const def = g.userData.def;
      const cells = shipCells(def);
      const i = cells.findIndex(([a, b]) => a === r && b === c);
      if (i >= 0) return { g, i, n: cells.length };
    }
    return null;
  }

  addFire(board, anchor, strength = 1) { this.fires.push({ board, anchor, acc: 0, strength }); }

  addMarker(board, shot) {
    const b = this.boards[board];
    const k = shot.r * SIZE + shot.c;
    if (b.markers.has(k)) return;
    const mk = { r: shot.r, c: shot.c, hit: shot.hit, obj: null, anchor: null };
    const onShip = shot.hit ? this.shipCovering(board, shot.r, shot.c) : null;
    if (shot.hit && onShip) {
      const { g, i, n } = onShip;
      const body = g.userData.body;
      const lx = i - (n - 1) / 2;
      const sc = this.scorch();
      sc.position.set(lx, g.userData.deckY + 0.02, rand(-0.08, 0.08));
      body.add(sc);
      mk.obj = new THREE.Group(); // placeholder (scorch lives on the ship)
      mk.extra = sc;
      const a = new THREE.Object3D(); a.position.set(lx, g.userData.deckY + 0.08, rand(-0.06, 0.06)); body.add(a);
      mk.anchor = a;
      this.addFire(board, a, 1);
    } else if (shot.hit) {
      mk.obj = this.makeHitMarker();
      mk.obj.position.copy(this.cellLocal(shot.r, shot.c, 0));
      const a = new THREE.Object3D(); a.position.set(0, 0.42, 0); mk.obj.add(a);
      mk.anchor = a;
      this.addFire(board, a, 0.8);
    } else {
      mk.obj = this.makeMissMarker();
      mk.obj.position.copy(this.cellLocal(shot.r, shot.c, 0));
      mk.obj.userData.bob = rand(0, 10);
      this.bobbers.push(mk.obj);
    }
    b.marks.add(mk.obj);
    b.markers.set(k, mk);
  }

  /** Reveal (enemy) and sink a ship. animate=false → final wreck pose immediately. */
  sinkShip(board, ship, animate = true) {
    const b = this.boards[board];
    if (b.sunk.has(ship.type)) return Promise.resolve();
    b.sunk.add(ship.type);
    let g = b.shipMap.get(ship.type);
    const reveal = !g;
    if (reveal) {
      g = this.addShip(board, ship, { reveal: animate });
      // hide pegs under the wreck and move their fires onto the ship
      shipCells(ship).forEach(([r, c], i) => {
        const mk = b.markers.get(r * SIZE + c);
        if (!mk) return;
        if (mk.anchor) { this.fires = this.fires.filter(f => f.anchor !== mk.anchor); }
        b.marks.remove(mk.obj);
        this.disposeObject(mk.obj, true);
        const a = new THREE.Object3D();
        a.position.set(i - (shipCells(ship).length - 1) / 2, g.userData.deckY + 0.08, 0);
        g.userData.body.add(a);
        mk.obj = new THREE.Group(); mk.anchor = a;
        this.addFire(board, a, 1);
        const sc = this.scorch(); sc.position.set(a.position.x, g.userData.deckY + 0.02, 0); g.userData.body.add(sc);
      });
    }
    const body = g.userData.body;
    const bd = body.userData;
    const sub = ship.type === 'submarine';
    const target = { baseY: sub ? -0.22 : -0.3, roll: (Math.random() < 0.5 ? -1 : 1) * rand(0.22, 0.34), pitch: rand(-0.14, 0.14) };
    bd.sunk = true;
    if (!animate) { Object.assign(bd, target); return Promise.resolve(); }
    const start = { baseY: bd.baseY, roll: bd.roll, pitch: bd.pitch };
    const run = async () => {
      if (reveal) {
        this.splash(this.cellWorld(board, ...this.shipCenterCell(ship), 0), 0.6, true);
        await this.tween(0.45, k => { bd.baseY = lerp(-0.8, 0.02, k); }, 'back');
        start.baseY = 0.02;
      }
      const wp = new V3();
      await this.tween(2.4, k => {
        bd.baseY = lerp(start.baseY, target.baseY, k);
        bd.roll = lerp(start.roll, target.roll, k);
        bd.pitch = lerp(start.pitch, target.pitch, k);
        if (Math.random() < 0.5 * this.fxSmoke.rate) {
          g.getWorldPosition(wp);
          const n = SHIP_SIZE[ship.type];
          const off = rand(-n / 2, n / 2);
          const along = ship.dir === 'H' ? [off, 0] : [0, off];
          this.fxSmoke.spawn({ p: [wp.x + along[0] + rand(-0.3, 0.3), 0.05, wp.z + along[1] + rand(-0.3, 0.3)], v: [0, rand(0.6, 1.4), 0], life: rand(0.5, 1), s0: rand(0.08, 0.18), s1: 0.25, a0: 0.9, a1: 0, c0: [0.85, 0.95, 1] });
        }
      }, 'inOut');
    };
    return run();
  }

  shipCenterCell(ship) {
    const cells = shipCells(ship);
    const n = cells.length;
    return [(cells[0][0] + cells[n - 1][0]) / 2, (cells[0][1] + cells[n - 1][1]) / 2];
  }

  // ---------------- public API ----------------
  /** Full rebuild from a game view (no animations). */
  sync(view) {
    if (!this.renderer) return;
    this.setDemo(false);
    this.clearBoard('own'); this.clearBoard('enemy');
    this.hideGhost();
    if (view.me && view.me.fleet) view.me.fleet.forEach(s => this.addShip('own', s));
    const shots = view.shots || [];
    for (const s of shots) this.addMarker(s.by === 'opp' ? 'own' : 'enemy', s);
    for (const s of shots) if (s.sunk) this.sinkShip(s.by === 'opp' ? 'own' : 'enemy', s.sunk, false);
  }

  /** Placement phase: show the ships placed so far + a ghost preview. */
  setPlacement(fleet, ghost) {
    if (!this.renderer) return;
    this.setDemo(false);
    const b = this.boards.own;
    const want = new Map(fleet.map(s => [s.type, s]));
    for (const [type, g] of [...b.shipMap]) {
      const s = want.get(type), d = g.userData.def;
      if (!s || s.r !== d.r || s.c !== d.c || s.dir !== d.dir) this.removeShip('own', type);
    }
    for (const s of fleet) if (!b.shipMap.has(s.type)) {
      const g = this.addShip('own', s);
      g.scale.setScalar(0.01);
      this.tween(0.35, k => g.scale.setScalar(Math.max(0.01, k)), 'back');
    }
    if (!ghost) { this.hideGhost(); return; }
    const cells = shipCells(ghost);
    this.ghostCells.forEach((m, i) => {
      const cell = cells[i];
      if (!cell || cell[0] < 0 || cell[1] < 0 || cell[0] >= SIZE || cell[1] >= SIZE) { m.visible = false; return; }
      m.visible = true;
      m.material = ghost.valid ? this.ghostMats.cellOk : this.ghostMats.cellBad;
      m.position.set(-4.5 + cell[1], 0.12, -4.5 + cell[0]);
    });
    let gm = this.ghostModels[ghost.type];
    if (!gm) {
      gm = this.buildShip(ghost.type, 'own');
      this.boards.own.group.add(gm);
      this.ghostModels[ghost.type] = gm;
    }
    for (const t in this.ghostModels) this.ghostModels[t].visible = t === ghost.type;
    const mat = ghost.valid ? this.ghostMats.ok : this.ghostMats.bad;
    gm.traverse(o => { if (o.isMesh) o.material = mat; });
    this.placeShipGroup(gm, ghost);
    gm.position.y = 0.25;
  }

  hideGhost() {
    if (!this.ghostCells) return;
    this.ghostCells.forEach(m => { m.visible = false; });
    for (const t in this.ghostModels) this.ghostModels[t].visible = false;
  }

  focus(mode) { this.focusMode = mode; }

  isWide() { return this.width / this.height >= 1.3; }

  /** Converts a screen point to {board, r, c} or null. */
  pick(clientX, clientY) {
    if (!this.renderer) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new V3();
    if (!this.raycaster.ray.intersectPlane(this.pickPlane, hit)) return null;
    for (const name of ['own', 'enemy']) {
      const lx = hit.x - BOARD_X[name] + 5, lz = hit.z + 5;
      if (lx >= 0 && lx < SIZE && lz >= 0 && lz < SIZE) return { board: name, r: Math.floor(lz), c: Math.floor(lx) };
    }
    return null;
  }

  setDemo(on) {
    if (on === this.demo) return;
    this.demo = on;
    this.demoTimer = 2;
    if (on) {
      this.clearBoard('own'); this.clearBoard('enemy'); this.hideGhost(); this.setAim(null);
      randomFleet().forEach(s => this.addShip('own', s));
      randomFleet().forEach(s => this.addShip('enemy', s));
    } else {
      this.clearBoard('own'); this.clearBoard('enemy');
    }
  }

  /** Plays one shot: turret aim → launch → flight → explosion or splash → maybe sinking. */
  async playShot(shot, { silent = false } = {}) {
    const board = shot.by === 'me' ? 'enemy' : 'own';
    const fromBoard = board === 'own' ? 'enemy' : 'own';
    const target = this.cellWorld(board, shot.r, shot.c, 0.15);
    const hook = (name, ...a) => { if (!silent) this.hooks[name](...a); };
    let origin;
    const fb = this.boards[fromBoard];
    const afloat = [...fb.shipMap.values()].filter(g => !fb.sunk.has(g.userData.type) && g.visible);
    if (afloat.length) {
      const withGuns = afloat.filter(g => g.userData.turrets.length);
      const pool = withGuns.length && Math.random() < 0.8 ? withGuns : afloat;
      const ship = pool[Math.floor(Math.random() * pool.length)];
      origin = await this.fireFrom(ship, target, hook);
    } else {
      origin = this.cellWorld(fromBoard, Math.floor(rand(1, 9)), Math.floor(rand(1, 9)), 0.3);
      this.muzzleFlash(origin, new V3(0, 1, 0));
      hook('onFire');
    }
    if (shot.hit && board === 'own') {
      const cov = this.shipCovering('own', shot.r, shot.c);
      if (cov) target.y = cov.g.userData.deckY + 0.05;
    }
    const dur = await this.flyMissile(origin, target, hook);
    void dur;
    if (shot.hit) {
      this.explode(target, !!shot.sunk);
      hook('onImpact', true, !!shot.sunk, shot);
    } else {
      this.splash(target);
      hook('onImpact', false, false, shot);
    }
    if (!silent) this.addMarker(board, shot);
    if (shot.sunk && !silent) {
      await sleep(450);
      hook('onSunk', shot.sunk, board);
      await this.sinkShip(board, shot.sunk, true);
      await sleep(250);
    } else {
      await sleep(silent ? 0 : 650);
    }
  }

  async fireFrom(ship, target, hook) {
    const turrets = ship.userData.turrets;
    const body = ship.userData.body;
    ship.updateMatrixWorld(true);
    if (turrets.length) {
      const anims = turrets.map(t => {
        const lt = body.worldToLocal(target.clone());
        const yaw = Math.atan2(-(lt.z - t.position.z), lt.x - t.position.x);
        let from = t.rotation.y;
        let d = yaw - from;
        while (d > PI) d -= PI * 2;
        while (d < -PI) d += PI * 2;
        const gun = t.userData.gun;
        return { t, from, d, gun };
      });
      await this.tween(0.5, k => anims.forEach(a => { a.t.rotation.y = a.from + a.d * k; a.gun.rotation.z = 0.45 * k; }), 'inOut');
      const main = anims.reduce((best, a) => (a.t.userData.tips.length > best.t.userData.tips.length ? a : best), anims[0]);
      const tip = main.t.userData.tips[Math.floor(main.t.userData.tips.length / 2)];
      const origin = new V3();
      main.t.updateMatrixWorld(true);
      tip.getWorldPosition(origin);
      main.t.userData.tips.forEach(tp => {
        const w = new V3(); tp.getWorldPosition(w);
        const dir = w.clone().sub(main.t.getWorldPosition(new V3())).setY(0.4).normalize();
        this.muzzleFlash(w, dir);
      });
      hook('onFire');
      this.shake = Math.max(this.shake, 0.12);
      // recoil + return to rest later
      const g = main.gun;
      this.tween(0.18, k => { g.position.x = g.userData.restX - 0.05 * Math.sin(k * PI); });
      setTimeout(() => this.tween(1.0, k => anims.forEach(a => {
        a.t.rotation.y = a.from + a.d * (1 - k);
        a.gun.rotation.z = 0.45 * (1 - k);
      }), 'inOut'), 1600);
      return origin;
    }
    const l = ship.userData.launchers[0];
    const origin = new V3();
    if (l) l.getWorldPosition(origin); else ship.getWorldPosition(origin);
    this.muzzleFlash(origin, new V3(0, 1, 0));
    hook('onFire');
    return origin;
  }

  muzzleFlash(pos, dir) {
    const A = this.fxAdd, S = this.fxSmoke;
    for (let i = 0; i < 14; i++) {
      const sp = rand(1.5, 4);
      A.spawn({ p: [pos.x, pos.y, pos.z], v: [dir.x * sp + rand(-0.5, 0.5), dir.y * sp + rand(-0.3, 0.6), dir.z * sp + rand(-0.5, 0.5)], life: rand(0.12, 0.25), s0: rand(0.3, 0.5), s1: 0.05, a0: 1, a1: 0, c0: [1, 0.95, 0.6], c1: [1, 0.4, 0.1], drag: 4 });
    }
    for (let i = 0; i < 10 * S.rate; i++) {
      S.spawn({ p: [pos.x, pos.y, pos.z], v: [dir.x * rand(0.5, 1.5) + rand(-0.3, 0.3), rand(0.3, 0.9), dir.z * rand(0.5, 1.5) + rand(-0.3, 0.3)], life: rand(1, 1.8), s0: 0.2, s1: rand(0.6, 0.9), a0: 0.7, a1: 0, c0: [0.95, 0.95, 0.95], c1: [0.75, 0.75, 0.78], drag: 1.5 });
    }
    this.pulseLight(pos, 0xffcc66, 30, 0.15);
  }

  pulseLight(pos, color, peak, dur) {
    this.flash.position.copy(pos).add(new V3(0, 0.6, 0));
    this.flash.color.set(color);
    this.tween(dur, k => { this.flash.intensity = peak * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8); });
  }

  async flyMissile(from, to, hook) {
    const m = this.makeMissile();
    this.scene.add(m);
    const dist = from.distanceTo(to);
    const apex = Math.max(from.y, to.y) + 2.5 + dist * 0.38;
    const ctrl = new V3((from.x + to.x) / 2, apex, (from.z + to.z) / 2);
    const dur = 0.85 + dist * 0.05;
    hook('onLaunch', dur);
    const pos = new V3(), tan = new V3(), prev = from.clone(), tail = new V3();
    let acc = 0;
    const S = this.fxSmoke, A = this.fxAdd;
    await this.tween(dur, k => {
      const t = k * 0.8 + k * k * 0.2;
      const u = 1 - t;
      pos.set(u * u * from.x + 2 * u * t * ctrl.x + t * t * to.x, u * u * from.y + 2 * u * t * ctrl.y + t * t * to.y, u * u * from.z + 2 * u * t * ctrl.z + t * t * to.z);
      tan.set(2 * u * (ctrl.x - from.x) + 2 * t * (to.x - ctrl.x), 2 * u * (ctrl.y - from.y) + 2 * t * (to.y - ctrl.y), 2 * u * (ctrl.z - from.z) + 2 * t * (to.z - ctrl.z)).normalize();
      m.position.copy(pos);
      m.quaternion.setFromUnitVectors(UP, tan);
      acc += pos.distanceTo(prev);
      prev.copy(pos);
      tail.copy(pos).addScaledVector(tan, -0.42);
      const step = 0.09 / Math.max(0.3, S.rate);
      while (acc > step) {
        acc -= step;
        S.spawn({ p: [tail.x + rand(-0.03, 0.03), tail.y + rand(-0.03, 0.03), tail.z + rand(-0.03, 0.03)], v: [rand(-0.15, 0.15), rand(0.05, 0.3), rand(-0.15, 0.15)], life: rand(0.9, 1.5), s0: 0.22, s1: rand(0.75, 1.1), a0: 0.75, a1: 0, c0: [1, 1, 1], c1: [0.78, 0.8, 0.85], drag: 0.8 });
        A.spawn({ p: [tail.x, tail.y, tail.z], v: [-tan.x * 1.5, -tan.y * 1.5, -tan.z * 1.5], life: 0.14, s0: 0.45, s1: 0.08, a0: 1, a1: 0, c0: [1, 0.95, 0.6], c1: [1, 0.35, 0.05] });
      }
    }, 'linear');
    this.scene.remove(m);
    this.disposeObject(m);
    return dur;
  }

  explode(pos, big = false) {
    const A = this.fxAdd, S = this.fxSmoke, R = A.rate;
    const n = (big ? 70 : 42) * R;
    for (let i = 0; i < n; i++) {
      const th = rand(0, PI * 2), ph = rand(0, PI * 0.5), sp = rand(1.5, big ? 5 : 3.6);
      A.spawn({ p: [pos.x, pos.y + 0.1, pos.z], v: [Math.cos(th) * Math.cos(ph) * sp, Math.sin(ph) * sp * 1.2 + 0.8, Math.sin(th) * Math.cos(ph) * sp], life: rand(0.45, 0.9), s0: rand(0.6, 1), s1: rand(1.6, big ? 2.8 : 2.2), a0: 1, a1: 0, c0: [1, 0.96, 0.7], c1: [1, 0.28, 0.05], drag: 3.2, grav: 1.5 });
    }
    for (let i = 0; i < (big ? 60 : 36) * R; i++) {
      const th = rand(0, PI * 2), sp = rand(4, 10);
      A.spawn({ p: [pos.x, pos.y + 0.15, pos.z], v: [Math.cos(th) * sp * 0.6, rand(3, 9), Math.sin(th) * sp * 0.6], life: rand(0.6, 1.3), s0: 0.16, s1: 0.04, a0: 1, a1: 0.2, c0: [1, 0.9, 0.4], c1: [1, 0.4, 0.1], drag: 0.6, grav: -14 });
    }
    for (let i = 0; i < (big ? 40 : 24) * S.rate; i++) {
      S.spawn({ p: [pos.x + rand(-0.3, 0.3), pos.y + rand(0, 0.4), pos.z + rand(-0.3, 0.3)], v: [rand(-0.9, 0.9), rand(1, 2.6), rand(-0.9, 0.9)], life: rand(2, 3.6), s0: rand(0.6, 1), s1: rand(2.4, big ? 4 : 3.2), a0: 0.85, a1: 0, c0: [0.28, 0.26, 0.26], c1: [0.55, 0.55, 0.58], drag: 1.2, delay: rand(0.05, 0.3) });
    }
    for (let i = 0; i < 18 * S.rate; i++) {
      const th = rand(0, PI * 2);
      S.spawn({ p: [pos.x, 0.05, pos.z], v: [Math.cos(th) * rand(1, 3), rand(2, 5), Math.sin(th) * rand(1, 3)], life: rand(0.7, 1.2), s0: 0.25, s1: 0.5, a0: 0.9, a1: 0, c0: [0.9, 0.97, 1], drag: 0.5, grav: -10 });
    }
    // debris chunks
    const dm = this.materials('own').dark;
    for (let i = 0; i < (big ? 12 : 7); i++) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(rand(0.06, 0.14), rand(0.03, 0.08), rand(0.05, 0.12)), dm);
      d.position.copy(pos).add(new V3(0, 0.2, 0));
      d.userData.v = new V3(rand(-3, 3), rand(3, 7), rand(-3, 3));
      d.userData.spin = new V3(rand(-10, 10), rand(-10, 10), rand(-10, 10));
      d.castShadow = true;
      this.scene.add(d);
      this.debris.push(d);
    }
    this.ring(pos, 0xffb347, big ? 5 : 3.5, 0.6, THREE.AdditiveBlending);
    this.pulseLight(pos, 0xff8833, big ? 140 : 90, big ? 0.7 : 0.45);
    this.shake = Math.max(this.shake, big ? 0.75 : 0.45);
  }

  splash(pos, scale = 1, quiet = false) {
    const S = this.fxSmoke, A = this.fxAdd;
    for (let i = 0; i < 60 * S.rate * scale; i++) {
      const th = rand(0, PI * 2), rr = rand(0, 0.25);
      S.spawn({ p: [pos.x + Math.cos(th) * rr, 0.05, pos.z + Math.sin(th) * rr], v: [Math.cos(th) * rand(0.2, 1.1), rand(4, 8.5) * scale, Math.sin(th) * rand(0.2, 1.1)], life: rand(0.9, 1.4), s0: rand(0.22, 0.38), s1: rand(0.4, 0.7), a0: 1, a1: 0.1, c0: [1, 1, 1], c1: [0.7, 0.88, 1], drag: 0.6, grav: -13 });
    }
    for (let i = 0; i < 30 * S.rate * scale; i++) {
      const th = rand(0, PI * 2);
      S.spawn({ p: [pos.x, 0.1, pos.z], v: [Math.cos(th) * rand(2, 4), rand(1.5, 3.5), Math.sin(th) * rand(2, 4)], life: rand(0.5, 0.9), s0: 0.12, s1: 0.06, a0: 1, a1: 0, c0: [0.95, 1, 1], grav: -12 });
    }
    for (let i = 0; i < 14 * S.rate * scale; i++) {
      S.spawn({ p: [pos.x + rand(-0.3, 0.3), rand(0.2, 1.2), pos.z + rand(-0.3, 0.3)], v: [rand(-0.4, 0.4), rand(0.2, 0.8), rand(-0.4, 0.4)], life: rand(1.2, 1.9), s0: 0.6, s1: rand(1.6, 2.4), a0: 0.45, a1: 0, c0: [0.92, 0.97, 1], drag: 1, delay: rand(0.1, 0.4) });
    }
    for (let i = 0; i < 6; i++) A.spawn({ p: [pos.x + rand(-0.4, 0.4), rand(0.3, 1.5), pos.z + rand(-0.4, 0.4)], v: [0, rand(0.2, 0.6), 0], life: rand(0.3, 0.6), s0: 0.25, s1: 0, a0: 1, a1: 0, c0: [1, 1, 1], delay: rand(0.2, 0.6) });
    [0, 0.18, 0.4].forEach((d, i) => setTimeout(() => this.ring(pos, 0xffffff, (2.4 - i * 0.4) * scale, 1.0, THREE.NormalBlending), d * 1000));
    if (!quiet) this.shake = Math.max(this.shake, 0.08);
  }

  ring(pos, color, size, dur, blending) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending }));
    m.position.set(pos.x, 0.11, pos.z);
    m.scale.setScalar(0.1);
    this.scene.add(m);
    this.tween(dur, k => { m.scale.setScalar(0.1 + size * ease.out(k)); m.material.opacity = 0.85 * (1 - k); }).then(() => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
  }

  /** Fireworks for a win. */
  celebrate(win) {
    if (!win) return;
    let count = 0;
    const burst = () => {
      if (!this.running || count++ > 12) return;
      const x = rand(-12, 12), y = rand(6, 11), z = rand(-6, 2);
      const hue = [[1, 0.3, 0.3], [0.3, 1, 0.5], [0.4, 0.6, 1], [1, 0.9, 0.3], [1, 0.4, 1]][Math.floor(rand(0, 5))];
      for (let i = 0; i < 90 * this.fxAdd.rate; i++) {
        const th = rand(0, PI * 2), ph = Math.acos(rand(-1, 1)), sp = rand(3, 5);
        this.fxAdd.spawn({ p: [x, y, z], v: [Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp], life: rand(1, 1.8), s0: 0.3, s1: 0.05, a0: 1, a1: 0, c0: [1, 1, 1], c1: hue, drag: 1.3, grav: -2.5 });
      }
      setTimeout(burst, rand(200, 450));
    };
    burst();
  }

  // ---------------- animation core ----------------
  tween(dur, fn, easing = 'linear') {
    if (this.disposed) { try { fn(1); } catch { /* ignore */ } return Promise.resolve(); }
    return new Promise(resolve => this.tweens.push({ t: 0, dur, fn, ease: ease[easing] || ease.linear, resolve }));
  }

  cameraFor(mode) {
    const aspect = this.width / this.height;
    const vf = this.camera.fov * PI / 180;
    const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    const dir = new V3(0, 0.86, 0.52).normalize();
    let cx = 0, W = 27.8;
    if (mode === 'own' || mode === 'enemy') { cx = BOARD_X[mode]; W = 12.8; }
    const D = 14;
    const availH = Math.max(this.height * 0.35, this.height - this.insets.top - this.insets.bottom);
    const vfEff = 2 * Math.atan(Math.tan(vf / 2) * availH / this.height);
    const dW = (W / 2) / Math.tan(hf / 2);
    const dH = (D * 0.88 / 2) / Math.tan(vfEff / 2);
    const portrait = aspect < 1;
    const d = Math.max(dW, dH) * (portrait ? 1.1 : 1.04) + 1;
    const look = new V3(cx, 0, 0.3);
    return { pos: look.clone().addScaledVector(dir, d), look };
  }

  loop() {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const t = this.time;
    this.fpsFrames++; this.fpsTime += dt;
    if (this.fpsTime > 1) { this.fps = this.fpsFrames / this.fpsTime; this.fpsFrames = 0; this.fpsTime = 0; }

    this.oceanMat.uniforms.uTime.value = t;
    for (const c of this.clouds.children) { c.position.x += c.userData.speed * dt; if (c.position.x > 340) c.position.x = -340; }

    // tweens
    for (let i = 0; i < this.tweens.length; i++) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k));
      if (k >= 1) { this.tweens.splice(i, 1); i--; tw.resolve(); }
    }

    // ships bob, radars spin
    for (const name of ['own', 'enemy']) {
      for (const g of this.boards[name].shipMap.values()) {
        const b = g.userData.body, bd = b.userData, ph = g.userData.phase;
        const amp = bd.sunk ? 0.3 : 1;
        b.position.y = bd.baseY + Math.sin(t * 1.3 + ph) * 0.022 * amp;
        b.rotation.x = bd.roll + Math.sin(t * 1.05 + ph) * 0.03 * amp;
        b.rotation.z = bd.pitch + Math.sin(t * 0.85 + ph * 1.3) * 0.012 * amp;
        if (!bd.sunk) for (const s of g.userData.spinners) s.rotation.y += dt * (s.userData.fast ? 18 : 1.6);
      }
    }
    for (const gm of Object.values(this.ghostModels || {})) if (gm.visible) gm.position.y = 0.25 + Math.sin(t * 3) * 0.04;
    for (const f of this.flags) {
      const pos = f.geometry.attributes.position, base = f.userData.base;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        pos.array[i * 3 + 2] = Math.sin(x * 30 - t * 7) * 0.025 * (x / 0.17);
      }
      pos.needsUpdate = true;
    }
    for (const m of this.bobbers) if (m.parent) m.position.y = Math.sin(t * 1.6 + m.userData.bob) * 0.03;
    if (this.bobbers.length > 300) this.bobbers = this.bobbers.filter(m => m.parent);

    // aim reticle
    if (this.aim.group.visible) {
      const a = this.aim;
      a.ticks.rotation.y = t * (a.locked ? 3 : 1.2);
      const s = 1 + Math.sin(t * (a.locked ? 10 : 5)) * 0.07;
      a.group.scale.set(s, 1, s);
      a.beam.material.opacity = 0.25 + Math.sin(t * 12) * 0.1;
    }

    // fires on hit cells
    const wp = new V3();
    this.fires = this.fires.filter(f => f.anchor.parent);
    for (const f of this.fires) {
      f.acc += dt * 16 * f.strength * this.fxAdd.rate;
      if (f.acc < 1) continue;
      f.anchor.getWorldPosition(wp);
      while (f.acc >= 1) {
        f.acc -= 1;
        this.fxAdd.spawn({ p: [wp.x + rand(-0.12, 0.12), wp.y + rand(0, 0.05), wp.z + rand(-0.12, 0.12)], v: [rand(-0.15, 0.15), rand(0.7, 1.4), rand(-0.15, 0.15)], life: rand(0.35, 0.65), s0: rand(0.38, 0.55), s1: 0.06, a0: 0.95, a1: 0, c0: [1, 0.85, 0.35], c1: [1, 0.25, 0.05], drag: 0.8 });
        if (Math.random() < 0.3) this.fxSmoke.spawn({ p: [wp.x + rand(-0.1, 0.1), wp.y + 0.3, wp.z + rand(-0.1, 0.1)], v: [rand(-0.1, 0.25), rand(0.5, 0.9), rand(-0.1, 0.1)], life: rand(2, 3.2), s0: 0.35, s1: rand(1.3, 1.9), a0: 0.5, a1: 0, c0: [0.25, 0.24, 0.24], c1: [0.5, 0.5, 0.52], drag: 0.3 });
      }
    }

    // debris
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      d.userData.v.y -= 14 * dt;
      d.position.addScaledVector(d.userData.v, dt);
      d.rotation.x += d.userData.spin.x * dt; d.rotation.y += d.userData.spin.y * dt;
      if (d.position.y < 0) {
        for (let j = 0; j < 6 * this.fxSmoke.rate; j++) this.fxSmoke.spawn({ p: [d.position.x, 0.05, d.position.z], v: [rand(-0.6, 0.6), rand(1, 2.5), rand(-0.6, 0.6)], life: 0.6, s0: 0.12, s1: 0.2, a0: 1, a1: 0, c0: [1, 1, 1], grav: -9 });
        this.scene.remove(d); d.geometry.dispose();
        this.debris.splice(i, 1); i--;
      }
    }

    this.fxAdd.update(dt);
    this.fxSmoke.update(dt);

    // demo / attract mode
    if (this.demo) {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0 && !this.demoBusy) {
        this.demoTimer = rand(2.5, 4.5);
        this.demoBusy = true;
        const by = Math.random() < 0.5 ? 'me' : 'opp';
        const board = by === 'me' ? 'enemy' : 'own';
        const r = Math.floor(rand(0, 10)), c = Math.floor(rand(0, 10));
        const hit = !!this.shipCovering(board, r, c);
        this.playShot({ by, r, c, hit, sunk: null }, { silent: true }).finally(() => { this.demoBusy = false; });
      }
      const a = t * 0.07;
      this.camTargetLook.set(0, 0, 0);
      this.camTargetPos.set(Math.sin(a) * 30, 13 + Math.sin(t * 0.2) * 2, Math.cos(a) * 30);
    } else {
      const mode = this.isWide() ? 'both' : this.focusMode;
      const cam = this.cameraFor(mode);
      this.camTargetPos.copy(cam.pos);
      this.camTargetLook.copy(cam.look);
    }
    const off = this.demo ? 0 : Math.round((this.insets.bottom - this.insets.top) / 2);
    if (off !== this._viewOff) {
      this._viewOff = off;
      if (off) this.camera.setViewOffset(this.width, this.height, 0, off, this.width, this.height);
      else this.camera.clearViewOffset();
    }
    const kk = 1 - Math.exp(-dt * (this.demo ? 1.5 : 3.2));
    this.camPos.lerp(this.camTargetPos, kk);
    this.camLook.lerp(this.camTargetLook, kk);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.001) {
      this.camera.position.x += rand(-1, 1) * this.shake * 0.35;
      this.camera.position.y += rand(-1, 1) * this.shake * 0.35;
      this.shake *= Math.exp(-dt * 6);
    }
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 50 : 42;
    if (this._viewOff) this.camera.setViewOffset(w, h, 0, this._viewOff, w, h);
    this.camera.updateProjectionMatrix();
    const scale = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(this.camera.fov * PI / 360));
    this.fxAdd.mat.uniforms.uScale.value = scale;
    this.fxSmoke.mat.uniforms.uScale.value = scale;
  }

  pause() { this.running = false; cancelAnimationFrame(this.raf); }
  resume() { if (this.running || !this.renderer) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this._loop); }
  getFps() { return this.fps; }

  disposeObject(obj, deep = false) {
    obj.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (deep && o.material && !Array.isArray(o.material) && o.material.userData?.temp) o.material.dispose();
    });
    obj.removeFromParent();
  }

  dispose() {
    this.disposed = true;
    this.pause();
    window.removeEventListener('resize', this._onResize);
    this.tweens.forEach(t => t.resolve());
    this.tweens = [];
    const textures = new Set(), materials = new Set();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach(m => { materials.add(m); for (const k in m) if (m[k] && m[k].isTexture) textures.add(m[k]); if (m.uniforms) for (const u in m.uniforms) if (m.uniforms[u].value?.isTexture) textures.add(m.uniforms[u].value); });
    });
    for (const side in this.mats) for (const k in this.mats[side]) materials.add(this.mats[side][k]);
    for (const m of materials) { for (const k in m) if (m[k] && m[k].isTexture) textures.add(m[k]); m.dispose(); }
    textures.forEach(t => t.dispose());
    this.renderer.dispose();
    if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    this.canvas.remove();
    this.renderer = null;
  }
}
