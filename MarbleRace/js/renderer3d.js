// =====================================================================
//  Marble Race — renderer3d.js  ("3D Realistic" style, Three.js)
//  Glass marbles, glossy toy track, whirlpool funnels, themed rooms,
//  name tags over every marble, follow / leader / TV / top / overview cams.
//  rendererVoxel.js extends this class and swaps the builders.
// =====================================================================
import * as THREE from '../lib/three.module.js';
import { frameAt, newFrame, channelPoint, funnelY } from './game.js';
export { THREE };

const TW = 1.74;          // channel wall angle (radians from the bottom)
const THICK = 0.075;      // channel wall thickness
const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---------------------------------------------------------------- textures
export function canvasTex(w, h, draw, srgb = true, aniso = 8) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export function shade(hex, k) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l * k))); return '#' + c.getHexString(); }
export function hueShift(hex, d) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL((hsl.h + d + 1) % 1, Math.max(.5, hsl.s), Math.min(.65, Math.max(.35, hsl.l))); return '#' + c.getHexString(); }

/** Draw a marble's pattern into an equirectangular canvas (also used by the voxel style). */
export function drawMarblePattern(g, w, h, design, color) {
  if (design === 'swirl') {
    g.fillStyle = '#f2f6ff'; g.fillRect(0, 0, w, h);
    const c2 = hueShift(color, .12);
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = [color, c2, shade(color, .7), '#ffffff'][k % 4]; g.lineWidth = rnd(12, 30) * w / 512; g.lineCap = 'round';
      g.beginPath(); const ph = rnd(0, 6), amp = rnd(30, 80) * h / 256, y0 = rnd(.12, .88) * h;
      for (let x = -20; x <= w + 20; x += 6) { const y = y0 + Math.sin(x / w * Math.PI * 4 + ph) * amp; x < -10 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
    }
  } else if (design === 'galaxy') {
    g.fillStyle = '#070a24'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 14; k++) {
      const x = rnd(0, w), y = rnd(.08, .92) * h, r = rnd(30, 90) * w / 512;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = [color, hueShift(color, .15), hueShift(color, -.12), '#ff5fd2'][k % 4];
      gr.addColorStop(0, c + 'cc'); gr.addColorStop(1, c + '00');
      g.fillStyle = gr; for (const o of [-w, 0, w]) g.fillRect(x - r + o, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(255,255,255,${rnd(.4, 1)})`; const s = Math.random() < .08 ? 3 : 1.4; g.fillRect(rnd(0, w), rnd(0, h), s, s); }
  } else if (design === 'candy') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = color; const st = 64 * w / 512;
    for (let i = -h; i < w + h; i += st) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + st / 2, 0); g.lineTo(i + st / 2 + h * .6, h); g.lineTo(i + h * .6, h); g.fill(); }
  } else if (design === 'rainbow') {
    const cols = ['#ff3b3b', '#ff9a1f', '#ffe11f', '#3ccf5a', '#2fa8ff', '#6a4dff', '#d24dff'], bw = h / cols.length;
    cols.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * bw, w, bw + 1); });
    g.globalAlpha = .35; g.fillStyle = color; g.fillRect(0, h * .42, w, h * .16); g.globalAlpha = 1;
  } else if (design === 'cateye') {
    g.fillStyle = '#e8f4ff'; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.fillRect(0, h * .4, w, h * .2);
    g.fillStyle = shade(color, .6); g.fillRect(0, h * .47, w, h * .06);
  } else { g.fillStyle = color; g.fillRect(0, 0, w, h); }
}

function floorTexture(kind, aniso) {
  if (kind === 'grass') return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5fae3e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${rnd(85, 120)},${rnd(40, 65)}%,${rnd(28, 50)}%)`; g.fillRect(rnd(0, w), rnd(0, h), 1.5, rnd(2, 6)); }
  }, true, aniso);
  if (kind === 'snow') return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#eef6ff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${rnd(170, 210)},${rnd(200, 230)},255,${rnd(.1, .35)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(1, 6), 0, 7); g.fill(); }
    for (let i = 0; i < 400; i++) { g.fillStyle = '#fff'; g.fillRect(rnd(0, w), rnd(0, h), 1.5, 1.5); }
  }, true, aniso);
  if (kind === 'candy') return canvasTex(512, 512, (g, w, h) => {
    const s = 64; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x + y) / s) % 2 ? '#ffd1e8' : '#fff4fa'; g.fillRect(x, y, s, s); }
    const sp = ['#ff6fb5', '#a66bff', '#7ff0d4', '#ffe36b', '#5fb8ff'];
    for (let i = 0; i < 260; i++) { g.save(); g.translate(rnd(0, w), rnd(0, h)); g.rotate(rnd(0, 3)); g.fillStyle = sp[i % sp.length]; g.fillRect(-5, -1.5, 10, 3); g.restore(); }
  }, true, aniso);
  return canvasTex(1024, 1024, (g, w, h) => {       // wood planks
    const planks = 6, ph = h / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = ['#c08a58', '#b97f4d', '#c99463', '#b07646', '#c48d5a', '#ba8250'][i]; g.fillRect(0, i * ph, w, ph);
      for (let k = 0; k < 70; k++) {
        g.strokeStyle = `rgba(${rnd(60, 110) | 0},${rnd(35, 60) | 0},20,${rnd(.05, .16)})`; g.lineWidth = rnd(1, 3);
        g.beginPath(); const y = i * ph + rnd(2, ph - 2); g.moveTo(0, y);
        for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * .01 + k) * rnd(1, 4));
        g.stroke();
      }
      g.fillStyle = 'rgba(60,35,15,.55)'; g.fillRect(0, i * ph, w, 3);
      g.fillRect(((i % 2) * w / 2 + rnd(-40, 40) + w) % w, i * ph, 3, ph);
    }
  }, true, aniso);
}

// ---------------------------------------------------------------- renderer
export class Renderer3D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.quality = opts.quality || 'high'; this.style = 'real';
    this.fr = newFrame(); this.marbleObjs = []; this.labels = []; this.tk = null;
    this.look = new THREE.Vector3(0, 6, 0); this.tvSpot = 0; this.tvTimer = 0; this.tvSpots = [];
    this.disposables = [];
  }

  async init() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
    this.camera.position.set(-20, 40, -40);

    this.skyMat = this.makeSkyMaterial();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), this.skyMat));
    scene.fog = new THREE.Fog('#cfe6ff', 120, 420);

    this.hemi = new THREE.HemisphereLight('#dceeff', '#8a6a4a', 0.55); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight('#fff1dc', 2.6);
    sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 140;
    scene.add(sun); scene.add(sun.target);

    this.worldGroup = new THREE.Group(); scene.add(this.worldGroup);
    this.trackGroup = new THREE.Group(); scene.add(this.trackGroup);
    this.marbleGroup = new THREE.Group(); scene.add(this.marbleGroup);
    this.labelGroup = new THREE.Group(); scene.add(this.labelGroup);
    this.checkerTex = this.makeChecker();
    this.startTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#ff4d4d'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff';
      for (let i = -h; i < w; i += 48) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 24, 0); g.lineTo(i + 24 + h, h); g.lineTo(i + h, h); g.fill(); }
    }, true, this.aniso);
    this.makeConfetti();
    this.applyQuality();
  }

  makeSkyMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5d9cff') }, mid: { value: new THREE.Color('#bfe1ff') }, bot: { value: new THREE.Color('#ffe7c4') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top, mid, bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, pow(h, .6)) : mix(mid, bot, pow(-h, .5)); gl_FragColor = vec4(c, 1.); }',
    });
  }

  makeChecker() {
    return canvasTex(512, 128, (g, w, h) => {
      const s = 32;
      for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#fff'; g.fillRect(x, y, s, s); }
      g.fillStyle = 'rgba(255,215,64,.92)'; g.fillRect(w * .2, h * .18, w * .6, h * .64);
      g.fillStyle = '#c0141c'; g.font = 'bold 64px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('FINISH', w / 2, h / 2 + 3);
    }, true, this.aniso);
  }

  setTheme(theme) {
    this.theme = theme;
    const [top, mid, bot] = theme.sky;
    this.skyMat.uniforms.top.value.set(top); this.skyMat.uniforms.mid.value.set(mid); this.skyMat.uniforms.bot.value.set(bot);
    this.scene.fog.color.set(mid);
    // environment map (studio softboxes + this theme's sky) for reflections
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.skyMat));
    const box = (w, h, x, y, z, k, col = '#ffffff') => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    box(30, 10, 0, 40, 0, 4); box(12, 20, 40, 15, 10, 3, '#fff3dc'); box(12, 20, -40, 12, -10, 2.2, '#dcecff');
    box(20, 6, 0, 10, 45, 1.6); box(20, 6, 10, 8, -45, 1.4, '#ffe0f0');
    const pm = new THREE.PMREMGenerator(this.renderer);
    if (this.envTex) this.envTex.dispose();
    this.envTex = pm.fromScene(env, 0.035).texture; pm.dispose();
    this.scene.environment = this.envTex;
    env.traverse(o => { if (o.isMesh && o.material !== this.skyMat) { o.geometry.dispose(); o.material.dispose(); } });
  }

  // ------------------------------------------------------------ track
  setTrack(tk) {
    this.tk = tk;
    this.clearGroup(this.trackGroup); this.clearGroup(this.worldGroup);
    this.setTheme(tk.theme);
    this.samples = this.trackSamples(tk);
    this.buildTrackMeshes(tk, this.trackGroup);
    this.buildWorld(tk, this.worldGroup);
    this.makeTvSpots(tk);
  }

  clearGroup(g) {
    g.traverse(o => {
      if (o.isMesh || o.isSprite || o.isInstancedMesh) {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && !m.userData.shared) { if (m.map && !m.map.userData.shared) m.map.dispose(); m.dispose(); }
      }
    });
    while (g.children.length) g.remove(g.children[0]);
  }

  trackSamples(tk) {
    const S = [], fr = this.fr;
    tk.paths.forEach((P, pi) => { for (let s = 0; s < P.len; s += 1) { frameAt(P, s, fr); S.push({ pi, s, x: fr.p[0], y: fr.p[1], z: fr.p[2] }); } });
    return S;
  }

  detail() { return this.quality === 'high' ? { step: 0.12, na: 24 } : this.quality === 'medium' ? { step: 0.2, na: 18 } : { step: 0.3, na: 12 }; }

  channelGeometry(P, s0, s1, colorOffset, palette) {
    const tk = this.tk, { step, na } = this.detail(), prof = [];
    for (let i = 0; i <= na; i++) prof.push([-TW + 2 * TW * i / na, tk.R]);
    for (let i = na; i >= 0; i--) prof.push([-TW + 2 * TW * i / na, tk.R + THICK]);
    const M = prof.length, rings = Math.ceil((s1 - s0) / step) + 1;
    const pos = new Float32Array(rings * M * 3), col = new Float32Array(rings * M * 3), uv = new Float32Array(rings * M * 2);
    const c = new THREE.Color(), p = [0, 0, 0], fr = this.fr;
    for (let r = 0; r < rings; r++) {
      const s = Math.min(s1, s0 + r * step);
      c.set(palette[Math.floor(s / 7 + colorOffset) % palette.length]);
      const edge = (s / 7 + colorOffset) % 1, k = (edge < 0.012 || edge > 0.988) ? 0.45 : 1;
      for (let j = 0; j < M; j++) {
        channelPoint(P, s, prof[j][0], prof[j][1], tk.R, p, fr);
        const i3 = (r * M + j) * 3;
        pos[i3] = p[0]; pos[i3 + 1] = p[1]; pos[i3 + 2] = p[2];
        col[i3] = c.r * k; col[i3 + 1] = c.g * k; col[i3 + 2] = c.b * k;
        uv[(r * M + j) * 2] = s * .2; uv[(r * M + j) * 2 + 1] = j / (M - 1);
      }
    }
    const idx = [];
    for (let r = 0; r < rings - 1; r++) for (let j = 0; j < M; j++) {
      const j2 = (j + 1) % M, a = r * M + j, b = (r + 1) * M + j, cc = (r + 1) * M + j2, d = r * M + j2;
      idx.push(a, b, d, b, cc, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }

  addMesh(geo, mat, parent, cast = true, recv = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m; }
  basis(fr) { return { S: V3(fr.sd), U: V3(fr.u), T: V3(fr.t), P: V3(fr.p) }; }

  /** Is the vertical column under (x,z) from height y free of other track below? */
  columnFree(x, z, y, R) {
    for (const s of this.samples) if (s.y < y - 1 && Math.hypot(s.x - x, s.z - z) < R + 0.4) return false;
    for (const f of this.tk.funnels) if (Math.hypot(f.x - x, f.z - z) < f.Rf + 0.5 && f.y < y + 0.5) return false;
    return true;
  }

  buildTrackMeshes(tk, group) {
    const pal = tk.theme.palette, fr = this.fr, R = tk.R;
    const plasticMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide });
    const railMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.18, clearcoat: 1, clearcoatRoughness: .05 });
    const poleMat = this.poleMat = new THREE.MeshStandardMaterial({ color: '#dfe6f0', roughness: 0.25, metalness: 0.85 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#ffd76a', roughness: 0.12, metalness: 1 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#dff3ff', roughness: 0.04, transparent: true, opacity: 0.22, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const last = tk.paths.length - 1;

    tk.paths.forEach((P, i) => this.buildChannel(P, i < last ? P.len - (R + 0.15) : P.len, i, pal, group, plasticMat, railMat));

    // supports (skip where a lower track or funnel is under the spot)
    const poleGeo = new THREE.CylinderGeometry(0.065, 0.065, 1, 10), baseGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.08, 18);
    const cradleGeo = new THREE.TorusGeometry(R + THICK + 0.02, 0.04, 8, 24, Math.PI);
    this.poleGeo = poleGeo; this.baseGeo = baseGeo;
    tk.paths.forEach(P => {
      for (let s = 1.2; s < P.len - 0.5; s += 3.6) {
        frameAt(P, s, fr);
        const bx = fr.p[0], by = fr.p[1] - THICK, bz = fr.p[2];
        if (by < 0.35 || !this.columnFree(bx, bz, by, R)) continue;
        const pole = this.addMesh(poleGeo, poleMat, group); pole.scale.y = by; pole.position.set(bx, by / 2, bz);
        const base = this.addMesh(baseGeo, poleMat, group); base.position.set(bx, 0.04, bz);
        const { S, U, T } = this.basis(fr);
        const cr = this.addMesh(cradleGeo, poleMat, group);
        cr.position.copy(V3(fr.p).addScaledVector(U, R));
        cr.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U.clone().negate(), T));
      }
    });

    // start block, flag and gate
    frameAt(tk.paths[0], 0, fr);
    {
      const { S, U, T, P } = this.basis(fr);
      const blk = this.addMesh(new THREE.BoxGeometry(2 * R + 0.8, 2 * R + 0.8, 0.5), new THREE.MeshPhysicalMaterial({ map: this.startTex, roughness: .35, clearcoat: 1 }), group);
      blk.position.copy(P).addScaledVector(U, R).addScaledVector(T, -0.25);
      blk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U, T.clone().negate()));
      const flagPole = this.addMesh(new THREE.CylinderGeometry(.04, .04, 3, 8), poleMat, group);
      flagPole.position.copy(blk.position).addScaledVector(U, R + 1.9);
      const flag = this.addMesh(new THREE.PlaneGeometry(1.2, .75), new THREE.MeshStandardMaterial({ map: this.checkerTex, side: THREE.DoubleSide }), group);
      flag.position.copy(flagPole.position).add(new THREE.Vector3(0.6, 1.1, 0));
      this.flag = flag;
    }
    frameAt(tk.paths[0], tk.gateS + 0.15, fr);
    {
      const { S, U, T, P } = this.basis(fr);
      const gate = new THREE.Group();
      const bar = this.addMesh(new THREE.BoxGeometry(2 * R + 0.5, 0.18, 0.14), new THREE.MeshPhysicalMaterial({ map: this.startTex, roughness: .3, clearcoat: 1 }), gate);
      bar.position.y = 0.32;
      gate.position.copy(P); gate.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U, T.clone().negate()));
      gate.userData = { base: P.clone(), up: U.clone() };
      group.add(gate); this.gate = gate;
    }
    // end wall
    frameAt(tk.paths[last], tk.paths[last].len, fr);
    {
      const { S, U, T, P } = this.basis(fr);
      const w = this.addMesh(new THREE.BoxGeometry(2 * R + 0.5, 2 * R, 0.3), new THREE.MeshPhysicalMaterial({ color: pal[2 % pal.length], roughness: .3, clearcoat: 1 }), group);
      w.position.copy(P).addScaledVector(U, R * .8).addScaledVector(T, 0.15);
      w.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U, T.clone().negate()));
    }

    // pegs
    const pegGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.42, 14); pegGeo.translate(0, 0.21, 0);
    const capGeo = new THREE.SphereGeometry(0.12, 14, 10), capMat = new THREE.MeshPhysicalMaterial({ color: '#ff3b6b', roughness: .2, clearcoat: 1 });
    const Y = new THREE.Vector3(0, 1, 0), Rc = R - tk.rm;
    for (const pg of tk.pegs) {
      const P = tk.paths[pg.seg], th = pg.lat / Rc, a = [0, 0, 0], b = [0, 0, 0];
      channelPoint(P, pg.s, th, R, R, a, fr); channelPoint(P, pg.s, th, 0, R, b, fr);
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const m = this.addMesh(pegGeo, chromeMat, group); m.position.set(...a); m.quaternion.setFromUnitVectors(Y, dir);
      const cap = this.addMesh(capGeo, capMat, group); cap.position.set(...a).addScaledVector(dir, 0.44);
    }
    // spinners
    this.spinners = [];
    const barMat = new THREE.MeshPhysicalMaterial({ color: pal[5 % pal.length], roughness: .25, clearcoat: 1 });
    for (const sp of tk.spinners) {
      const a = [0, 0, 0];
      channelPoint(tk.paths[sp.seg], sp.s, sp.lat / Rc, R - 0.02, R, a, fr);
      const { S, U, T } = this.basis(fr);
      const g = new THREE.Group(); g.position.set(...a); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(T, U, S));
      const hub = this.addMesh(new THREE.CylinderGeometry(0.07, 0.1, 0.34, 12), chromeMat, g); hub.position.y = 0.17;
      const rot = new THREE.Group(); rot.position.y = 0.26; g.add(rot);
      this.addMesh(new THREE.BoxGeometry(sp.half * 2, 0.1, 0.12), barMat, rot);
      for (const e of [-1, 1]) { const k = this.addMesh(new THREE.SphereGeometry(0.075, 10, 8), chromeMat, rot); k.position.x = e * sp.half; }
      group.add(g); this.spinners.push({ rot, sp });
    }

    // whirlpools
    this.whirlTexs = [];
    tk.funnels.forEach((F, i) => {
      const wc = tk.theme.whirl;
      const whirlTex = canvasTex(1024, 512, (g, w, h) => {
        const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, wc[0]); grd.addColorStop(.5, wc[1]); grd.addColorStop(1, wc[2]);
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 18; k++) for (const o of [0, w]) {
          g.strokeStyle = `rgba(255,255,255,${rnd(.18, .55)})`; g.lineWidth = rnd(4, 16); g.beginPath();
          const x0 = (k / 18) * w * 2 - w * .3 + o;
          for (let y = 0; y <= h; y += 8) { const x = x0 - y * 1.6 + Math.sin(y * .05 + k) * 10; y === 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
          g.stroke();
        }
      }, true, this.aniso);
      this.whirlTexs.push(whirlTex);
      this.buildFunnelSurface(F, whirlTex, group);
      const rim = this.addMesh(new THREE.TorusGeometry(F.Rf + 0.18, 0.1, 10, 96), railMat, group); rim.rotation.x = Math.PI / 2; rim.position.set(F.x, F.y + 0.03, F.z);
      const holeY = funnelY(F, F.hole);
      const ring = this.addMesh(new THREE.TorusGeometry(F.hole + 0.02, 0.05, 10, 40), chromeMat, group); ring.rotation.x = Math.PI / 2; ring.position.set(F.x, holeY - 0.03, F.z);
      const tubeH = Math.max(0.3, holeY - (tk.paths[i + 1].pos[1] + 0.55));
      const tube = this.addMesh(new THREE.CylinderGeometry(F.hole + 0.03, F.hole + 0.03, tubeH, 24, 1, true), glassMat, group, false, false);
      tube.position.set(F.x, holeY - tubeH / 2 - 0.03, F.z);
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * Math.PI / 2, x = F.x + Math.cos(a) * (F.Rf + 0.1), z = F.z + Math.sin(a) * (F.Rf + 0.1);
        if (!this.columnFree(x, z, F.y, 0.1)) continue;
        const leg = this.addMesh(poleGeo, poleMat, group); leg.scale.y = F.y; leg.position.set(x, F.y / 2, z);
        const base = this.addMesh(baseGeo, poleMat, group); base.position.set(x, 0.04, z);
      }
    });

    // finish arch
    frameAt(tk.paths[last], tk.finishS, fr);
    {
      const S = V3(fr.sd), U = new THREE.Vector3(0, 1, 0), T = V3(fr.t), base = V3(fr.p);
      const archMat = new THREE.MeshPhysicalMaterial({ color: '#ff3b3b', roughness: .3, clearcoat: 1 });
      const H = base.y + 2 * R + 0.8;
      for (const e of [-1, 1]) {
        const post = this.addMesh(new THREE.CylinderGeometry(0.1, 0.12, H, 12), archMat, group);
        post.position.copy(base).addScaledVector(S, e * (R + 0.45)); post.position.y = H / 2;
      }
      const ckMat = new THREE.MeshStandardMaterial({ map: this.checkerTex });
      const banner = this.addMesh(new THREE.BoxGeometry(2 * R + 1.1, 0.75, 0.06), [archMat, archMat, archMat, archMat, ckMat, ckMat], group);
      banner.position.copy(base); banner.position.y = H - 0.2;
      banner.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U, S.clone().cross(U)));
      const strip = this.addMesh(new THREE.PlaneGeometry(2 * R, 0.5), new THREE.MeshStandardMaterial({ map: this.checkerTex, polygonOffset: true, polygonOffsetFactor: -2 }), group, false, true);
      strip.position.copy(base).addScaledVector(V3(fr.u), 0.012);
      strip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, T, V3(fr.u)));
      this.finishPos = base.clone().add(new THREE.Vector3(0, 1.4, 0));
    }
  }

  buildChannel(P, end, i, pal, group, plasticMat, railMat) {
    const R = this.tk.R, fr = this.fr;
    this.addMesh(this.channelGeometry(P, 0, end, i * 2.3, pal), plasticMat, group);
    for (const sgn of [-1, 1]) {   // lip rails
      const pts = [], p = [0, 0, 0];
      for (let s = 0; s <= end + 0.01; s += 0.5) { channelPoint(P, Math.min(s, end), sgn * TW, R + THICK * .5, R, p, fr); pts.push(V3(p)); }
      if (pts.length > 1) this.addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.ceil(end / 0.3), 0.055, this.quality === 'low' ? 5 : 8, false), railMat, group);
    }
  }

  buildFunnelSurface(F, whirlTex, group) {
    const prof = [];
    for (let k = 0; k <= 60; k++) { const r = F.hole + (F.Rf - F.hole) * Math.pow(k / 60, 1.6); prof.push(new THREE.Vector2(r, funnelY(F, r) - F.y - 0.03)); }
    prof.push(new THREE.Vector2(F.Rf + 0.18, 0.02));
    const fun = this.addMesh(new THREE.LatheGeometry(prof, this.quality === 'low' ? 64 : 128),
      new THREE.MeshPhysicalMaterial({ map: whirlTex, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide }), group);
    fun.position.set(F.x, F.y, F.z);
  }

  floorTex(kind) { return floorTexture(kind, this.aniso); }

  // ------------------------------------------------------------ room / decorations
  buildWorld(tk, group) {
    const th = tk.theme, b = tk.bounds;
    const ftex = this.floorTex(th.floor);
    const rp = ftex.userData.repeat || (th.floor === 'wood' ? 22 : 60); ftex.repeat.set(rp, rp);
    const floor = this.addMesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: ftex, roughness: th.floor === 'snow' ? 0.8 : 0.55 }), group, false, true);
    floor.rotation.x = -Math.PI / 2; floor.position.set(b.cx, 0, b.cz);
    if (th.rug) {
      const rugTex = canvasTex(1024, 1024, (g, w, h) => {
        for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(w / 2, h / 2, w / 2 - i * (w / 30), 0, Math.PI * 2); g.fillStyle = th.rug[i % th.rug.length]; g.fill(); }
        const id = g.getImageData(0, 0, w, h), d = id.data;
        for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        g.putImageData(id, 0, 0);
      }, true, this.aniso);
      const rug = this.addMesh(new THREE.CircleGeometry(b.size * 0.62, 96), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }), group, false, true);
      rug.rotation.x = -Math.PI / 2; rug.position.set(b.cx, 0.01, b.cz);
    }
    // decorations around the track (seeded so every device looks the same)
    let seed = 12345; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const clear = (x, z, rad) => !this.samples.some(s => Math.hypot(s.x - x, s.z - z) < tk.R + rad + 1.5) && !tk.funnels.some(f => Math.hypot(f.x - x, f.z - z) < f.Rf + rad + 1);
    const n = this.quality === 'low' ? 14 : 30;
    for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
      const a = r() * Math.PI * 2, d = b.size * (0.35 + r() * 0.5);
      const x = b.cx + Math.cos(a) * d, z = b.cz + Math.sin(a) * d;
      if (!clear(x, z, 2)) continue;
      this.decoration(th.id, x, z, r, group); i++;
    }
  }

  decoration(kind, x, z, r, group) {
    const add = (geo, mat, px, py, pz) => { const m = this.addMesh(geo, mat, group); m.position.set(px, py, pz); return m; };
    const phys = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .45, clearcoat: .4, ...o });
    const s = 0.8 + r() * 0.9;
    if (kind === 'jungle') {
      add(new THREE.CylinderGeometry(0.25 * s, 0.4 * s, 4 * s, 8), phys('#7a4d2a', { clearcoat: 0 }), x, 2 * s, z);
      for (let k = 0; k < 3; k++) add(new THREE.SphereGeometry((1.6 - k * 0.3) * s, 12, 10), phys(['#2e9e4f', '#3fb85c', '#1f7a3f'][k], { clearcoat: 0 }), x + (r() - .5), (4 + k * 1.1) * s, z + (r() - .5));
    } else if (kind === 'ice') {
      add(new THREE.CylinderGeometry(0.2 * s, 0.25 * s, 1.2 * s, 6), phys('#6b4a2e', { clearcoat: 0 }), x, 0.6 * s, z);
      for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry((1.7 - k * 0.45) * s, 1.8 * s, 10), phys(k % 2 ? '#e9f6ff' : '#2f7a5a'), x, (1.6 + k * 1.1) * s, z);
      if (r() < .5) add(new THREE.OctahedronGeometry(0.7 * s), phys('#bfe9ff', { transparent: true, opacity: .8, roughness: .05 }), x + 2, 0.7 * s, z + 1);
    } else if (kind === 'candy') {
      add(new THREE.CylinderGeometry(0.08 * s, 0.08 * s, 3 * s, 8), phys('#ffffff'), x, 1.5 * s, z);
      const pop = add(new THREE.CylinderGeometry(1 * s, 1 * s, 0.3 * s, 28), phys(['#ff6fb5', '#a66bff', '#7ff0d4', '#ffe36b'][(r() * 4) | 0]), x, 3.2 * s, z);
      pop.rotation.x = Math.PI / 2; pop.rotation.z = r() * 3;
      add(new THREE.SphereGeometry(0.6 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), phys(['#ff6fb5', '#7ff0d4', '#ffe36b'][(r() * 3) | 0], { roughness: .2 }), x + 1.6, 0, z + 0.8);
    } else {
      const letters = 'MARBLEFUN★', ch = letters[(r() * letters.length) | 0], col = ['#ff4b4b', '#2fa8ff', '#4fd35a', '#ffb020', '#7a5cff', '#ff5cc8'][(r() * 6) | 0];
      const tex = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = col; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 14; g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = '#fff'; g.font = 'bold 170px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, w / 2, h / 2 + 10);
      }, true, this.aniso);
      const blk = add(new THREE.BoxGeometry(1.4 * s, 1.4 * s, 1.4 * s), new THREE.MeshPhysicalMaterial({ map: tex, roughness: .4, clearcoat: .6 }), x, 0.7 * s, z);
      blk.rotation.y = r() * 3;
    }
  }

  makeTvSpots(tk) {
    // broadcast cameras placed beside the track every ~22 units
    this.tvSpots = [];
    const fr = this.fr;
    tk.paths.forEach(P => {
      for (let s = 3; s < P.len; s += 22) {
        frameAt(P, s, fr);
        const side = (this.tvSpots.length % 2 ? 1 : -1) * (tk.R + 5.5);
        this.tvSpots.push([fr.p[0] + fr.sd[0] * side, fr.p[1] + 4 + tk.R, fr.p[2] + fr.sd[2] * side]);
      }
    });
    for (const f of tk.funnels) this.tvSpots.push([f.x + f.Rf + 4, f.y + 6, f.z + f.Rf + 4]);
  }

  // ------------------------------------------------------------ marbles
  sphereGeo(r, detail) {
    this.geoCache = this.geoCache || {};
    const k = r + detail;
    if (!this.geoCache[k]) { const g = new THREE.SphereGeometry(r, detail === 'high' ? 64 : detail === 'medium' ? 40 : 24, detail === 'high' ? 40 : detail === 'medium' ? 26 : 16); g.userData.shared = true; this.geoCache[k] = g; }
    return this.geoCache[k];
  }

  makeMarbleMesh(meta) {
    const rm = this.tk.rm, g = new THREE.Group(), q = this.quality, disp = [];
    const mat = (m) => { disp.push(m); if (m.map) disp.push(m.map); return m; };
    if (meta.design === 'pearl') {
      g.add(new THREE.Mesh(this.sphereGeo(rm, q), mat(new THREE.MeshPhysicalMaterial({ color: meta.color, roughness: 0.16, metalness: 0.25, clearcoat: 1, clearcoatRoughness: .03, iridescence: 1, iridescenceIOR: 1.35, sheen: .5, sheenColor: new THREE.Color('#ffffff') }))));
    } else if (meta.design === 'chrome') {
      g.add(new THREE.Mesh(this.sphereGeo(rm, q), mat(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(meta.color).lerp(new THREE.Color('#ffffff'), .35), roughness: 0.05, metalness: 1, clearcoat: 1 }))));
    } else if (q === 'high') {
      // real glass shell with the pattern visible inside
      g.add(new THREE.Mesh(this.sphereGeo(rm, q), mat(new THREE.MeshPhysicalMaterial({
        color: '#ffffff', roughness: 0.02, transmission: 1, thickness: rm * 1.6, ior: 1.52,
        attenuationColor: new THREE.Color(meta.color).lerp(new THREE.Color('#ffffff'), .55), attenuationDistance: 1.4,
        clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.4,
      }))));
      if (meta.design === 'cateye') {
        const vm = mat(new THREE.MeshPhysicalMaterial({ color: meta.color, roughness: .25, clearcoat: 1, emissive: meta.color, emissiveIntensity: .12 }));
        for (let k = 0; k < 3; k++) { const v = new THREE.Mesh(this.sphereGeo(rm, 'medium'), vm); v.scale.set(0.74, 0.74, 0.1); v.rotation.y = k * Math.PI / 3; v.rotation.x = 0.25 * k; g.add(v); }
      } else {
        g.add(new THREE.Mesh(this.sphereGeo(rm * 0.8, q), mat(new THREE.MeshPhysicalMaterial({ map: canvasTex(512, 256, (c, w, h) => drawMarblePattern(c, w, h, meta.design, meta.color), true, this.aniso), roughness: .35, clearcoat: .5 }))));
      }
    } else {
      g.add(new THREE.Mesh(this.sphereGeo(rm, q), mat(new THREE.MeshPhysicalMaterial({ map: canvasTex(q === 'low' ? 256 : 512, q === 'low' ? 128 : 256, (c, w, h) => drawMarblePattern(c, w, h, meta.design, meta.color), true, this.aniso), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }))));
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = q !== 'low'; } });
    g.quaternion.setFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)));
    g.userData.dispose = () => disp.forEach(d => d.dispose());
    return g;
  }

  makeLabel(meta, me) {
    const tex = canvasTex(512, 128, (g, w, h) => {
      const name = meta.name; g.font = 'bold 54px Trebuchet MS, sans-serif';
      const tw = Math.min(w - 120, g.measureText(name).width), bw = tw + 110, x0 = (w - bw) / 2;
      g.fillStyle = me ? '#ffd54a' : 'rgba(20,26,52,.82)'; g.beginPath(); g.roundRect(x0, 14, bw, 84, 42); g.fill();
      g.strokeStyle = me ? '#fff' : meta.color; g.lineWidth = 6; g.stroke();
      g.beginPath(); g.moveTo(w / 2 - 14, 96); g.lineTo(w / 2 + 14, 96); g.lineTo(w / 2, 120); g.fillStyle = me ? '#ffd54a' : 'rgba(20,26,52,.82)'; g.fill();
      g.beginPath(); g.arc(x0 + 44, 56, 22, 0, 7); g.fillStyle = meta.color; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = me ? '#4a2500' : '#fff'; g.textBaseline = 'middle'; g.fillText(name, x0 + 78, 58, tw);
    }, true, 1);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.renderOrder = me ? 21 : 20; s.center.set(0.5, 0);
    return s;
  }

  setRacers(view, playerId) {
    for (const o of this.marbleObjs) { this.marbleGroup.remove(o); o.userData.dispose(); }
    this.clearGroup(this.labelGroup);
    this.marbleObjs = []; this.labels = []; this.playerId = playerId;
    for (const m of view.marbles) {
      const o = this.makeMarbleMesh(m.meta); this.marbleGroup.add(o); this.marbleObjs.push(o);
      const l = this.makeLabel(m.meta, m.id === playerId); this.labelGroup.add(l); this.labels.push(l);
    }
    this.syncMarbles(view, 0);
  }

  refreshRacer(view, id) {
    const old = this.marbleObjs[id], q = old.quaternion.clone();
    this.marbleGroup.remove(old); old.userData.dispose();
    const o = this.makeMarbleMesh(view.marbles[id].meta); o.quaternion.copy(q); this.marbleGroup.add(o); this.marbleObjs[id] = o;
    const l = this.labels[id]; this.labelGroup.remove(l); l.material.map.dispose(); l.material.dispose();
    this.labels[id] = this.makeLabel(view.marbles[id].meta, id === this.playerId); this.labelGroup.add(this.labels[id]);
  }

  syncMarbles(view, dt) {
    const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), rm = this.tk.rm;
    const cam = this.camera.position;
    for (const m of view.marbles) {
      const o = this.marbleObjs[m.id]; if (!o) continue;
      o.position.set(m.pos[0], m.pos[1], m.pos[2]);
      if (dt > 0) {
        if (m.mode !== 'drop') { _v.set(m.vel[0], m.vel[1], m.vel[2]); o.userData.w = new THREE.Vector3(m.nrm[0], m.nrm[1], m.nrm[2]).cross(_v).divideScalar(rm); }
        const w = o.userData.w;
        if (w) { const ang = w.length() * dt; if (ang > 1e-5) { _q.setFromAxisAngle(_w.copy(w).normalize(), ang); o.quaternion.premultiply(_q); } }
      }
      const l = this.labels[m.id]; if (!l) continue;
      l.position.set(m.pos[0], m.pos[1] + rm + 0.12, m.pos[2]);
      const d = cam.distanceTo(o.position), k = Math.min(30, Math.max(0.6, d * 0.12 * (this.camera.fov / 50)));
      l.scale.set(k, k / 4, 1);
      l.visible = this.labelsOn !== false && (d < 140 || m.id === this.playerId);
    }
  }

  // ------------------------------------------------------------ confetti
  makeConfetti() {
    const N = 220, geo = new THREE.PlaneGeometry(0.12, 0.07);
    const mesh = this.confMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .5 }), N);
    mesh.frustumCulled = false; mesh.count = 0; this.scene.add(mesh);
    this.confParts = [];
  }
  confetti(pos) {
    const p0 = pos ? V3(pos) : this.finishPos || new THREE.Vector3(), N = 220, c = new THREE.Color(), pal = this.tk.theme.palette;
    this.confParts = [];
    for (let i = 0; i < N; i++) {
      this.confParts.push({ p: p0.clone(), v: new THREE.Vector3(rnd(-3, 3), rnd(3, 7), rnd(-3, 3)), r: new THREE.Vector3(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new THREE.Vector3(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)) });
      this.confMesh.setColorAt(i, c.set(pal[i % pal.length]));
    }
    this.confMesh.instanceColor.needsUpdate = true; this.confMesh.count = N; this.confT = 0;
  }
  updateConfetti(dt) {
    const mesh = this.confMesh; if (!mesh.count) return; this.confT += dt;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    this.confParts.forEach((p, i) => {
      p.v.y -= 6 * dt; p.v.multiplyScalar(1 - 1.4 * dt); p.p.addScaledVector(p.v, dt); p.r.addScaledVector(p.w, dt);
      if (p.p.y < 0.02) { p.p.y = 0.02; p.v.set(0, 0, 0); p.w.set(0, 0, 0); }
      m4.compose(p.p, q.setFromEuler(e.set(p.r.x, p.r.y, p.r.z)), one); mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (this.confT > 9) mesh.count = 0;
  }

  // ------------------------------------------------------------ camera
  camTarget(m) {
    const tk = this.tk, fr = this.fr, out = { pos: V3(m.pos) };
    if (m.mode === 'track') {
      frameAt(tk.paths[m.seg], Math.max(0, (m.s != null ? m.s : 0) - 1.4), fr);
      // guests don't have s: use velocity direction instead
      const T = m.s != null ? V3(fr.t) : new THREE.Vector3(m.vel[0], m.vel[1], m.vel[2]);
      if (T.lengthSq() < 1e-4) T.set(1, 0, 0);
      T.y *= 0.4; T.normalize();
      const back = 3.4 + tk.R * 1.1;
      out.back = T.clone().multiplyScalar(-back).add(new THREE.Vector3(0, 1.7 + tk.R * 0.6, 0));
      out.ahead = T.clone().multiplyScalar(1.4);
    } else {
      const F = tk.funnels[m.seg], rad = new THREE.Vector3(m.pos[0] - F.x, 0, m.pos[2] - F.z).normalize();
      out.back = rad.multiplyScalar(F.Rf * 0.6 + 1.2).add(new THREE.Vector3(0, 2.4 + F.Rf * 0.4, 0));
      out.ahead = new THREE.Vector3(F.x - m.pos[0], 0, F.z - m.pos[2]).multiplyScalar(0.3);
      if (m.mode === 'drop') out.back.y = 1.6;
    }
    return out;
  }

  updateCamera(view, dt, cam) {
    const camera = this.camera, aspect = this.aspect, tk = this.tk, u = cam.user;
    camera.fov = aspect < 0.8 ? 64 : 50; camera.up.set(0, 1, 0);
    let pos, lk, k = 1 - Math.exp(-3.2 * dt), shadowBox = 20;
    const rank = view.ranking();
    if (cam.state === 'pick') {
      const me = view.marbles[cam.followId]; frameAt(tk.paths[0], me.s != null ? me.s : tk.gateS - 1, this.fr);
      const p = V3(me.pos), T = V3(this.fr.t), S = V3(this.fr.sd), a = performance.now() * 0.00025 + u.yaw;
      pos = p.clone().addScaledVector(T, Math.cos(a) * 1.5 * u.zoom).addScaledVector(S, Math.sin(a) * 1.5 * u.zoom).add(new THREE.Vector3(0, 0.55 + u.pitch * .5, 0));
      lk = p.clone(); lk.y -= aspect < 0.8 ? 0.25 : 0.12; shadowBox = 8;
    } else if (cam.state === 'editor' || cam.mode === 'overview') {
      const b = tk.bounds, a = performance.now() * 0.00005 + u.yaw, R = (b.size * 0.75 + 12) * u.zoom * (aspect < 0.8 ? 1.5 : 1);
      pos = new THREE.Vector3(b.cx + Math.cos(a) * R, b.maxY * 0.6 + R * 0.55 + u.pitch * 8, b.cz + Math.sin(a) * R);
      lk = new THREE.Vector3(b.cx, b.maxY * 0.35, b.cz); k = cam.state === 'editor' ? 1 - Math.exp(-4 * dt) : 1 - Math.exp(-1.5 * dt);
      shadowBox = b.size * 0.65 + 10;
    } else if (cam.mode === 'tv') {
      const lead = rank[0];
      this.tvTimer -= dt;
      if (this.tvTimer <= 0) {
        let best = this.tvSpot, bd = 1e9;
        this.tvSpots.forEach((s, i) => { const d = Math.hypot(s[0] - lead.pos[0], (s[1] - lead.pos[1]) * 1.5, s[2] - lead.pos[2]); if (d < bd) { bd = d; best = i; } });
        if (best !== this.tvSpot) { this.tvSpot = best; camera.position.set(...this.tvSpots[best]); this.look.set(...lead.pos); }
        this.tvTimer = 1.2;
      }
      pos = V3(this.tvSpots[this.tvSpot] || [0, 20, 20]); lk = V3(lead.pos); k = 1;
      const d = pos.distanceTo(lk); camera.fov = THREE.MathUtils.clamp(900 / (d + 6) / (aspect < .8 ? .75 : 1), 18, 60);
    } else if (cam.mode === 'top') {
      const id = cam.followId, m = view.marbles[id];
      const h = (9 + tk.R * 3) * u.zoom;
      pos = new THREE.Vector3(m.pos[0], m.pos[1] + h, m.pos[2] + 0.01); lk = V3(m.pos);
      camera.up.set(0, 0, -1); k = 1 - Math.exp(-5 * dt); shadowBox = h * 1.2 + 4;
    } else {
      const id = cam.mode === 'leader' ? rank[0].id : cam.followId;
      const m = view.marbles[id], t = this.camTarget(m);
      const off = t.back.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), u.yaw).multiplyScalar(u.zoom); off.y += u.pitch * 2;
      pos = t.pos.clone().add(off); lk = t.pos.clone().add(t.ahead);
    }
    camera.updateProjectionMatrix();
    camera.position.lerp(pos, k);
    this.look.lerp(lk, cam.mode === 'tv' ? 1 - Math.exp(-6 * dt) : 1 - Math.exp(-7 * dt));
    if (camera.position.y < 0.4) camera.position.y = 0.4;
    camera.lookAt(this.look);
    // shadows follow what we look at
    const sun = this.sun, sc = sun.shadow.camera;
    sun.target.position.copy(this.look);
    sun.position.copy(this.look).add(new THREE.Vector3(18, 34, 14).normalize().multiplyScalar(Math.max(50, shadowBox * 1.6)));
    if (sc.right !== shadowBox) { sc.left = -shadowBox; sc.right = shadowBox; sc.top = shadowBox; sc.bottom = -shadowBox; sc.far = Math.max(140, shadowBox * 4); sc.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------ frame
  frame(view, dt, now, cam) {
    if (!this.tk) return;
    this.syncMarbles(view, cam.state === 'race' ? dt : 0);
    for (const s of this.spinners) s.rot.rotation.y = -view.time * s.sp.w;
    for (const t of this.whirlTexs) t.offset.x = (t.offset.x + dt * 0.12 * (cam.speed || 1)) % 1;
    const g = this.gate;
    if (g) { const target = view.started ? 1.6 : 0; const cur = g.position.distanceTo(g.userData.base); const nv = cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), dt * 3); g.position.copy(g.userData.base).addScaledVector(g.userData.up, nv); }
    if (this.flag) this.flag.rotation.y = Math.sin(now * 0.003) * 0.25;
    this.updateConfetti(dt);
    this.updateCamera(view, dt, cam);
    this.renderer.render(this.scene, this.camera);
  }

  listenerPos() { const p = this.camera.position; return [p.x, p.y, p.z]; }

  resize(w, h) { this.aspect = w / h; this.renderer.setSize(w, h, false); this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix(); }

  applyQuality() {
    const dpr = window.devicePixelRatio || 1, q = this.quality;
    this.renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'medium' ? Math.min(dpr, 1.5) : 1);
    const size = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); if (sh.map) { sh.map.dispose(); sh.map = null; } }
  }

  /** Change quality; rebuilds track detail and marbles. */
  setQuality(q, view) {
    if (q === this.quality) return;
    this.quality = q; this.applyQuality();
    if (this.tk) { this.setTrack(this.tk); if (view) this.setRacers(view, this.playerId); }
  }

  dispose() {
    this.clearGroup(this.trackGroup); this.clearGroup(this.worldGroup); this.clearGroup(this.labelGroup);
    for (const o of this.marbleObjs) o.userData.dispose();
    for (const d of this.disposables) d.dispose();
    if (this.geoCache) Object.values(this.geoCache).forEach(g => g.dispose());
    if (this.envTex) this.envTex.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss && this.renderer.forceContextLoss();
  }
}
