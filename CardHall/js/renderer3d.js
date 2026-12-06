// 3D Cartoon renderer (Three.js): bright, soft, toy-like table with animated cards.
// three.module.js must be in CardHall/lib/ (no CDN). If it is missing, main.js falls back to 2D.
import { SpriteSet, tableBox } from './layout.js?v=20261206b';
import { cardCanvas } from './cardArt.js?v=20261206b';

let THREE = null;
export async function loadThree() {
  if (THREE) return THREE;
  THREE = await import('../lib/three.module.js');
  return THREE;
}

export class Renderer3D {
  constructor(host, opts = {}) {
    this.host = host; this.opts = opts; this.sprites = new SpriteSet();
    this.quality = opts.quality || 'high'; this.cardStyle = 'cartoon';
    this.meshes = new Map(); this.textures = new Map(); this.particles = []; this.time = 0;
    this.sprites.onRemove = sp => this.removeMesh(sp.key);
  }
  get name() { return '3d'; }

  async init() {
    await loadThree();
    const T = THREE;
    this.renderer = new T.WebGLRenderer({ antialias: this.quality !== 'low', powerPreference: 'high-performance' });
    if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.domElement.className = 'gl';
    this.host.appendChild(this.renderer.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(38, 1, 0.1, 200);
    this.raycaster = new T.Raycaster();
    this.buildEnvironment();
    this.cardGeo = new T.PlaneGeometry(1, 1.4); this.cardGeo.rotateX(-Math.PI / 2);
    this.applyQuality();
    this.resize();
    this.running = true; this.last = performance.now();
    const loop = t => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(t); };
    this.raf = requestAnimationFrame(loop);
    return true;
  }

  // ---------- environment ----------
  buildEnvironment() {
    const T = THREE;
    this.scene.background = new T.Color('#9fdcff');
    this.scene.fog = new T.Fog('#9fdcff', 30, 70);
    const hemi = new T.HemisphereLight('#fff6e8', '#7a8cff', 1.0);
    this.scene.add(hemi);
    const sun = new T.DirectionalLight('#ffffff', 1.6);
    sun.position.set(5, 14, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
    sun.shadow.bias = -0.0005; sun.shadow.radius = 4;
    this.sun = sun; this.scene.add(sun);
    // soft floor
    const floor = new T.Mesh(new T.CircleGeometry(60, 48), new T.MeshStandardMaterial({ color: '#ffd8a8', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -1.6; floor.receiveShadow = true;
    this.scene.add(floor);
    this.tableGroup = new T.Group(); this.scene.add(this.tableGroup);
  }

  buildTable(W, D) {
    const T = THREE;
    this.tableGroup.children.slice().forEach(c => { this.tableGroup.remove(c); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); });
    const r = Math.min(W, D) * 0.18;
    const shape = (w, d, rr) => {
      const s = new T.Shape(); const x = -w / 2, y = -d / 2;
      s.moveTo(x + rr, y); s.lineTo(x + w - rr, y); s.quadraticCurveTo(x + w, y, x + w, y + rr);
      s.lineTo(x + w, y + d - rr); s.quadraticCurveTo(x + w, y + d, x + w - rr, y + d);
      s.lineTo(x + rr, y + d); s.quadraticCurveTo(x, y + d, x, y + d - rr);
      s.lineTo(x, y + rr); s.quadraticCurveTo(x, y, x + rr, y); return s;
    };
    const rim = new T.Mesh(
      new T.ExtrudeGeometry(shape(W + 1.0, D + 1.0, r + 0.5), { depth: 0.5, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.18, bevelSegments: 4, curveSegments: 16 }),
      new T.MeshStandardMaterial({ color: '#c47f4a', roughness: 0.55 })
    );
    rim.rotation.x = -Math.PI / 2; rim.position.y = -0.74; rim.castShadow = true; rim.receiveShadow = true;   // wood top stays just BELOW the felt so cards are never hidden
    const felt = new T.Mesh(new T.ShapeGeometry(shape(W, D, r), 16), new T.MeshStandardMaterial({ color: '#3fbf86', roughness: 0.95 }));
    felt.rotation.x = -Math.PI / 2; felt.position.y = 0.0; felt.receiveShadow = true;
    // inner stitched ring
    const ringPts = shape(W - 0.7, D - 0.7, Math.max(0.2, r - 0.35)).getPoints(64).map(p => new T.Vector3(p.x, 0.003, -p.y));
    const ring = new T.LineLoop(new T.BufferGeometry().setFromPoints(ringPts), new T.LineDashedMaterial({ color: '#ffffff', dashSize: 0.25, gapSize: 0.2, transparent: true, opacity: 0.55 }));
    ring.computeLineDistances();
    // legs
    const legMat = new T.MeshStandardMaterial({ color: '#a8673a', roughness: 0.6 });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const leg = new T.Mesh(new T.CylinderGeometry(0.35, 0.45, 1.2, 16), legMat.clone());
      leg.position.set(sx * (W / 2 - 0.6), -1.1, sz * (D / 2 - 0.6)); leg.castShadow = true; this.tableGroup.add(leg);
    });
    this.tableGroup.add(rim, felt, ring);
  }

  // ---------- quality / size ----------
  applyQuality() {
    const q = this.quality;
    this.renderer.setPixelRatio({ low: 1, medium: Math.min(1.5, devicePixelRatio || 1), high: Math.min(2, devicePixelRatio || 1) }[q] || 1);
    this.renderer.shadowMap.enabled = q !== 'low';
    if (THREE.PCFSoftShadowMap !== undefined) this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.sun) this.sun.castShadow = q !== 'low';
    this.texScale = { low: 0.45, medium: 0.7, high: 1 }[q] || 0.7;
  }
  /** Easy view for phones: big corner numbers and a more top-down camera so cards are not squashed. */
  setEasy(on) {
    on = !!on;
    if (this.jumbo === on && this.tilt) return;
    this.jumbo = on; this.tilt = on ? 1.2 : 0.95;
    for (const m of this.meshes.values()) m.userData.faceKey = null;
    if (this.camera) this.fitCamera();
  }
  setQuality(q) {
    this.quality = q; this.applyQuality();
    for (const t of this.textures.values()) t.dispose(); this.textures.clear();
    for (const [key, m] of this.meshes) { m.userData.faceKey = null; m.userData.backKey = null; }
    this.resize();
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height);
    this.renderer.setSize(this.cw, this.ch, false);
    this.renderer.domElement.style.width = this.cw + 'px'; this.renderer.domElement.style.height = this.ch + 'px';
    this.camera.aspect = this.cw / this.ch;
    const box = tableBox(this.cw / this.ch);
    if (!this.box || Math.abs(box.W - this.box.W) > 0.01) { this.box = box; this.buildTable(box.W, box.D); }
    this.fitCamera();
  }

  measurePpu() {   // pixels per table unit at the FAR edge (smallest), so badges always fit
    const { D } = this.box, a = this.project(0, -D / 2), b = this.project(1, -D / 2);
    this.box.ppu = Math.max(8, Math.abs(b.x - a.x));
  }

  fitCamera() {
    const T = THREE, { W, D } = this.box, cam = this.camera;
    const tilt = this.tilt || 0.95; // radians from horizontal (about 54°; easy view looks more from above)
    const target = new T.Vector3(0, 0, 0.35);
    const corners = [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]].map(([x, z]) => new T.Vector3(x, 0.3, z));
    let lo = 4, hi = 120;
    for (let it = 0; it < 30; it++) {
      const dist = (lo + hi) / 2;
      cam.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist + target.z);
      cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const fits = corners.every(c => { const p = c.clone().project(cam); return Math.abs(p.x) <= 0.97 && Math.abs(p.y) <= 0.95; });
      if (fits) hi = dist; else lo = dist;
    }
    const dist = hi;
    cam.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist + target.z);
    cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.measurePpu();
  }

  project(x, z, y = 0) {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (p.x + 1) / 2 * this.cw, y: (1 - p.y) / 2 * this.ch };
  }

  setLayout(layout) { this.layout = layout; this.sprites.sync(layout); }

  // ---------- cards ----------
  texture(key) {
    const k = this.cardStyle + ':' + key + (this.jumbo ? ':j' : '');
    let t = this.textures.get(k);
    if (!t) {
      t = new THREE.CanvasTexture(cardCanvas(key, this.cardStyle, this.texScale, !!this.jumbo));
      if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
      this.tuneTexture(t);
      this.textures.set(k, t);
    }
    return t;
  }
  tuneTexture() { }

  makeCardMesh() {
    const T = THREE;
    const g = new T.Group();
    const faceMat = new T.MeshStandardMaterial({ roughness: 0.55, alphaTest: 0.5, transparent: true });
    const backMat = new T.MeshStandardMaterial({ roughness: 0.55, alphaTest: 0.5, transparent: true });
    const face = new T.Mesh(this.cardGeo, faceMat); face.position.y = 0.004; face.castShadow = true;
    const back = new T.Mesh(this.cardGeo, backMat); back.rotation.z = Math.PI; back.position.y = -0.004; back.castShadow = true;
    g.add(face, back); g.userData = { face, back };
    return g;
  }
  makeSlotMesh() {
    const T = THREE;
    const m = new T.Mesh(this.cardGeo, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18 }));
    const g = new T.Group(); g.add(m); g.userData = { slot: m };
    return g;
  }

  meshFor(sp) {
    let m = this.meshes.get(sp.key);
    if (!m) {
      m = sp.c === 'slot' ? this.makeSlotMesh() : this.makeCardMesh();
      m.userData.sprite = sp;
      m.traverse(o => { o.userData.spriteKey = sp.key; });
      this.scene.add(m); this.meshes.set(sp.key, m);
    }
    return m;
  }
  removeMesh(key) {
    const m = this.meshes.get(key);
    if (!m) return;
    this.scene.remove(m);
    m.traverse(o => { if (o.material) o.material.dispose(); });
    this.meshes.delete(key);
  }

  updateCardMesh(m, sp) {
    m.position.set(sp.x, sp.y + 0.03, sp.z);   // small lift so cards always sit on top of the table
    const travel = Math.min(1, Math.hypot(sp.tx - sp.x, sp.tz - sp.z));
    const squash = 1 + travel * 0.12;
    m.scale.set(sp.s * squash, sp.s / squash, sp.s * squash);
    m.rotation.set(0, sp.rot, 0);
    if (m.userData.slot) { m.userData.slot.material.opacity = 0.18 * sp.alpha; return; }
    // flip around the card's long axis
    m.rotation.z = Math.PI * (1 - Math.max(0, Math.min(1, sp.flip)));
    const face = typeof sp.c === 'number' ? sp.c : sp.lastFace;
    const fk = face !== undefined ? face : 'back';
    const { face: fm, back: bm } = m.userData;
    if (m.userData.faceKey !== fk) { fm.material.map = this.texture(fk); fm.material.needsUpdate = true; m.userData.faceKey = fk; }
    if (m.userData.backKey !== 'back') { bm.material.map = this.texture('back'); bm.material.needsUpdate = true; m.userData.backKey = 'back'; }
    const lift = sp.t && sp.t.lift && !sp.dying, glow = sp.t && sp.t.glow && !sp.dying;
    const e = lift ? 0x664400 : glow ? 0x0e3346 : 0x000000;
    fm.material.emissive.setHex(e);
    fm.material.opacity = bm.material.opacity = Math.max(0, Math.min(1, sp.alpha));
  }

  hit(px, py) {
    const T = THREE;
    const ndc = new T.Vector2(px / this.cw * 2 - 1, -(py / this.ch) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const objs = [];
    for (const m of this.meshes.values()) { const sp = m.userData.sprite; if (sp && sp.t && sp.t.hit && !sp.dying) objs.push(m); }
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const h of hits) {
      const sp = this.sprites.map.get(h.object.userData.spriteKey);
      if (sp && sp.t && sp.t.hit) return sp.t.hit;
    }
    return null;
  }

  // ---------- effects ----------
  burst(kind, x = 0, z = 0) {
    const T = THREE;
    const n = kind === 'confetti' ? ({ low: 40, medium: 90, high: 160 }[this.quality] || 80) : 14;
    const colors = ['#ff5d8f', '#ffcc33', '#5ad1ff', '#7cf08a', '#b28dff', '#ff9c4a'];
    if (!this.confGeo) this.confGeo = new T.PlaneGeometry(0.22, 0.12);
    for (let i = 0; i < n; i++) {
      const mat = new T.MeshBasicMaterial({ color: kind === 'confetti' ? colors[i % colors.length] : '#ffe066', side: T.DoubleSide, transparent: true });
      const m = new T.Mesh(this.confGeo, mat);
      if (kind === 'confetti') {
        m.position.set((Math.random() - 0.5) * this.box.W, 6 + Math.random() * 4, (Math.random() - 0.5) * this.box.D);
        m.userData = { v: new T.Vector3((Math.random() - 0.5) * 1.5, -2 - Math.random() * 2, (Math.random() - 0.5) * 1.5), spin: new T.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), life: 5 };
      } else {
        const a = Math.random() * Math.PI * 2;
        m.position.set(x, 0.4, z);
        m.userData = { v: new T.Vector3(Math.cos(a) * 3, 2 + Math.random() * 2, Math.sin(a) * 3), spin: new T.Vector3(4, 4, 4), life: 0.8, grav: 8 };
      }
      this.scene.add(m); this.particles.push(m);
    }
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; this.time += dt;
    this.sprites.update(dt);
    for (const sp of this.sprites.list()) this.updateCardMesh(this.meshFor(sp), sp);
    this.particles = this.particles.filter(m => {
      const u = m.userData; u.life -= dt;
      if (u.life <= 0 || m.position.y < -1.5) { this.scene.remove(m); m.material.dispose(); return false; }
      if (u.grav) u.v.y -= u.grav * dt;
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.spin.x * dt; m.rotation.y += u.spin.y * dt; m.rotation.z += u.spin.z * dt;
      m.material.opacity = Math.min(1, u.life * 2);
      return true;
    });
    this.animateExtras && this.animateExtras(dt);
    this.renderer.render(this.scene, this.camera);
  }

  pause() { this.running = false; cancelAnimationFrame(this.raf); }
  resume() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = t => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(t); }; this.raf = requestAnimationFrame(loop); }

  dispose() {
    this.pause();
    this.sprites.clear();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear(); this.meshes.clear();
    this.renderer.dispose();
    if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
