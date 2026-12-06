// =====================================================================
//  Bingo Party — Blocky Voxel renderer (Three.js, original art).
//  A cube world: grass-block island, a glass cube "ball box" full of
//  bouncing number cubes, an original block buddy ("Cubby") who catches
//  each new number block, pixel clouds and block particles.
//  All 16×16 textures are drawn in code with NearestFilter — no files.
// =====================================================================

const PAL = ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff'];

export default class RendererVoxel {
  constructor(container, { quality = 'medium' } = {}) {
    this.container = container;
    this.quality = quality;
    this.view = null;
    this.paused = false;
    this.time = 0;
    this.tray = [];
    this.current = null;
    this.parts = [];
    this.mood = 'idle';
    this.moodT = 0;
    this.texCache = new Map();
  }

  async init() {
    const THREE = this.THREE = await import('../lib/three.module.js');
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
    this.renderer.domElement.className = 'stage-canvas pixelated';
    this.container.prepend(this.renderer.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8fd3ff);
    scene.fog = new THREE.Fog(0x8fd3ff, 20, 42);
    this.camera = new THREE.PerspectiveCamera(40, 2, 0.1, 100);
    this.camera.position.set(0, 4, 12);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.5));
    const sun = this.sun = new THREE.DirectionalLight(0xfff4dd, 2.4);
    sun.position.set(-6, 12, 8);
    sun.shadow.camera.left = -10; sun.shadow.camera.right = 10; sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
    scene.add(sun);

    this._buildIsland();
    this._buildBox();
    this._buildCubby();
    this._buildClouds();
    this._applyQuality();

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);
    this.resize();
    this._last = performance.now();
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  // ------------------------------------------------------------ pixel textures
  _pixTex(key, draw, size = 16) {
    if (this.texCache.has(key)) return this.texCache.get(key);
    const THREE = this.THREE;
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const x = cv.getContext('2d');
    x.imageSmoothingEnabled = false;
    draw(x, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    this.texCache.set(key, tex);
    return tex;
  }

  _noise(x, base, vary, size, seed = 1) {
    let s = seed;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      const c = base[Math.floor(rnd() * base.length)];
      x.fillStyle = c; x.fillRect(i, j, 1, 1);
      if (rnd() < vary) { x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(i, j, 1, 1); }
    }
  }

  _grassTop() { return this._pixTex('grassTop', (x, n) => this._noise(x, ['#5fc94b', '#6ad457', '#57b844', '#74de5f'], 0.15, n, 7)); }
  _grassSide() {
    return this._pixTex('grassSide', (x, n) => {
      this._noise(x, ['#9b6b43', '#8a5d38', '#a8774c'], 0.2, n, 11);
      for (let i = 0; i < n; i++) { const d = 3 + ((i * 7) % 3); x.fillStyle = i % 2 ? '#5fc94b' : '#57b844'; x.fillRect(i, 0, 1, d); }
    });
  }
  _dirt() { return this._pixTex('dirt', (x, n) => this._noise(x, ['#9b6b43', '#8a5d38', '#a8774c'], 0.2, n, 3)); }
  _plank(col) { return this._pixTex('plank' + col, (x, n) => { this._noise(x, [col], 0.25, n, 5); x.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 3; y < n; y += 4) x.fillRect(0, y, n, 1); }); }

  /** A number block face: chunky pixel digits on a coloured tile. */
  _numTex(num, label, color) {
    return this._pixTex(`n${num}${label}${color}`, (x, n) => {
      x.fillStyle = color; x.fillRect(0, 0, n, n);
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, n - 2, n, 2); x.fillRect(n - 2, 0, 2, n);
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, 0, n, 2); x.fillRect(0, 0, 2, n);
      x.fillStyle = '#fff'; x.fillRect(4, 4, n - 8, n - 8);
      x.fillStyle = '#2a1b3d'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `bold ${n * 0.14}px monospace`; x.fillText(label, n / 2, n * 0.24);
      x.font = `bold ${n * (num > 9 ? 0.34 : 0.42)}px monospace`; x.fillText(String(num), n / 2, n * 0.58);
    }, 40);
  }

  _box(w, h, d, mat) { return new this.THREE.Mesh(new this.THREE.BoxGeometry(w, h, d), mat); }
  _lam(opts) { return new this.THREE.MeshLambertMaterial(opts); }

  // ------------------------------------------------------------ building
  _buildIsland() {
    const THREE = this.THREE;
    const top = this._lam({ map: this._grassTop() }), side = this._lam({ map: this._grassSide() }), dirt = this._lam({ map: this._dirt() });
    const mats = [side, side, top, dirt, side, side];
    const g = new THREE.BoxGeometry(1, 1, 1);
    const count = 15 * 7;
    const inst = new THREE.InstancedMesh(g, mats, count);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let x = -7; x <= 7; x++) for (let z = -4; z <= 2; z++) {
      const edge = Math.abs(x) === 7 || z === -4 || z === 2;
      m.makeTranslation(x, edge ? -0.65 : -0.5, z);
      inst.setMatrixAt(k++, m);
    }
    inst.receiveShadow = true;
    this.scene.add(inst);
    // a couple of decoration blocks: flowers
    for (const [fx, fz, c] of [[-6, 1, '#ff5d8f'], [6, -3, '#ffe14d'], [5, 1, '#a66bff']]) {
      const stem = this._box(0.12, 0.5, 0.12, this._lam({ color: 0x3a9a32 }));
      stem.position.set(fx, 0.25, fz);
      const head = this._box(0.32, 0.32, 0.32, this._lam({ color: c }));
      head.position.set(fx, 0.6, fz);
      head.castShadow = true;
      this.scene.add(stem, head);
    }
  }

  _buildBox() {
    const THREE = this.THREE;
    const box = this.box = new THREE.Group();
    box.position.set(-3.8, 2.3, -0.5);
    const glass = this._box(2.6, 2.6, 2.6, new THREE.MeshLambertMaterial({ color: 0xcff0ff, transparent: true, opacity: 0.22, depthWrite: false }));
    box.add(glass);
    const frameM = this._lam({ map: this._plank('#c98b4f') });
    const e = 1.35, t = 0.18;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = this._box(t, 2.9, t, frameM); p.position.set(sx * e, 0, sz * e); p.castShadow = true; box.add(p); }
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const p = this._box(2.9, t, t, frameM); p.position.set(0, sy * e, sz * e); box.add(p); }
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) { const p = this._box(t, t, 2.9, frameM); p.position.set(sx * e, sy * e, 0); box.add(p); }
    this.cubes = [];
    for (let i = 0; i < 12; i++) {
      const c = this._box(0.42, 0.42, 0.42, this._lam({ color: PAL[i % 5] }));
      c.castShadow = true;
      c.position.set((Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 1.8);
      c.userData.v = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3);
      box.add(c); this.cubes.push(c);
    }
    const stand = this._box(1.6, 1.0, 1.6, this._lam({ map: this._plank('#8f6a4a') }));
    stand.position.set(-3.8, 0.5, -0.5); stand.castShadow = true; stand.receiveShadow = true;
    this.scene.add(stand, box);
  }

  _buildCubby() {
    const THREE = this.THREE;
    const g = this.cubby = new THREE.Group();
    const skin = this._lam({ color: 0xffcfa8 });
    const shirt = this._lam({ map: this._pixTex('shirt', (x, n) => { this._noise(x, ['#36a3ff', '#2f96ef'], 0.1, n, 9); x.fillStyle = '#ffe14d'; x.fillRect(6, 5, 4, 4); }) });
    const pants = this._lam({ color: 0x3b3f8f });
    const face = this._pixTex('face', (x, n) => {
      x.fillStyle = '#ffcfa8'; x.fillRect(0, 0, n, n);
      x.fillStyle = '#6b3b1f'; x.fillRect(0, 0, n, 4); x.fillRect(0, 4, 2, 3); x.fillRect(n - 2, 4, 2, 3);
      x.fillStyle = '#fff'; x.fillRect(3, 7, 3, 3); x.fillRect(10, 7, 3, 3);
      x.fillStyle = '#2a1b3d'; x.fillRect(4, 8, 2, 2); x.fillRect(11, 8, 2, 2);
      x.fillStyle = '#ff8fb0'; x.fillRect(2, 11, 2, 1); x.fillRect(12, 11, 2, 1);
      x.fillStyle = '#b5413f'; x.fillRect(6, 12, 4, 1); x.fillRect(5, 11, 1, 1); x.fillRect(10, 11, 1, 1);
    });
    const hair = this._lam({ color: 0x6b3b1f });
    const headMats = [this._lam({ map: this._pixTex('headSide', (x, n) => { x.fillStyle = '#ffcfa8'; x.fillRect(0, 0, n, n); x.fillStyle = '#6b3b1f'; x.fillRect(0, 0, n, 5); x.fillRect(0, 5, 5, 4); }) }), null, hair, skin, this._lam({ map: face }), hair];
    headMats[1] = headMats[0];
    this.head = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), headMats);
    this.head.position.y = 2.25; this.head.castShadow = true;
    const body = this._box(1, 1.2, 0.55, shirt); body.position.y = 1.15; body.castShadow = true;
    g.add(this.head, body);
    this.limbs = [];
    const mk = (x, y, mat, h) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
      const m = this._box(0.45, h, 0.45, mat); m.position.y = -h / 2; m.castShadow = true;
      pivot.add(m); g.add(pivot); this.limbs.push(pivot); return pivot;
    };
    this.armL = mk(-0.73, 1.7, skin, 1.1); this.armR = mk(0.73, 1.7, skin, 1.1);
    this.legL = mk(-0.25, 0.55, pants, 0.55); this.legR = mk(0.25, 0.55, pants, 0.55);
    g.position.set(3.9, 0, 0.3);
    g.rotation.y = -0.4;
    this.scene.add(g);
  }

  _buildClouds() {
    const THREE = this.THREE;
    this.clouds = [];
    const mat = this._lam({ color: 0xffffff, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Group();
      const w = 3 + Math.random() * 3;
      const a = this._box(w, 0.7, 1.6, mat); c.add(a);
      const b = this._box(w * 0.5, 0.6, 1.2, mat); b.position.set(-w * 0.15, 0.6, 0); c.add(b);
      c.position.set(-16 + i * 9, 7 + Math.random() * 2, -10 - Math.random() * 5);
      c.userData.v = 0.4 + Math.random() * 0.4;
      this.scene.add(c); this.clouds.push(c);
    }
  }

  _makeCube(num, label, color, size) {
    const mat = this._lam({ map: this._numTex(num, label, color) });
    const m = this._box(size, size, size, mat);
    m.castShadow = true;
    m.userData = { num, label, color };
    return m;
  }

  _particles(pos, color, n) {
    const THREE = this.THREE;
    n = Math.round(n * (this.quality === 'low' ? 0.4 : this.quality === 'medium' ? 0.7 : 1));
    for (let i = 0; i < n; i++) {
      const p = this._box(0.14, 0.14, 0.14, this._lam({ color }));
      p.position.copy(pos);
      p.userData.v = new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 5 + 1, (Math.random() - 0.5) * 5);
      p.userData.life = 0.8 + Math.random() * 0.6;
      this.scene.add(p); this.parts.push(p);
    }
  }

  // ------------------------------------------------------------ interface
  setView(view) {
    const first = !this.view || this.view.round !== view.round;
    this.view = view;
    if (first) {
      for (const b of [...this.tray, this.current].filter(Boolean)) this._remove(b);
      this.tray = []; this.current = null;
      view.called.slice(-5, -1).reverse().forEach(n => this._toTray(this._makeCube(n, this._label(n), this._color(n), 0.7), true));
      const last = view.called[view.called.length - 1];
      if (last) { const c = this._makeCube(last, this._label(last), this._color(last), 1.6); c.userData.t = 9; this.scene.add(c); this.current = c; }
    }
  }
  _label(n) { const mini = this.view.settings.cardType === 'mini'; return (mini ? 'FUN' : 'BINGO')[Math.floor((n - 1) / (mini ? 10 : 15))] || ''; }
  _color(n) { const mini = this.view.settings.cardType === 'mini'; return PAL[Math.floor((n - 1) / (mini ? 10 : 15)) % 5]; }

  onBall(num, label, color) {
    if (this.current) { const o = this.current.userData; this._remove(this.current); this._toTray(this._makeCube(o.num, o.label, o.color, 0.7)); }
    const c = this._makeCube(num, label, color, 1.6);
    c.userData.t = 0;
    c.position.copy(this.box.position);
    this.scene.add(c);
    this.current = c;
    this._particles(this.box.position.clone().add(new this.THREE.Vector3(0, 1.4, 0)), color, 18);
    this.mood = 'surprised'; this.moodT = 0;
    for (const k of this.cubes) k.userData.v.multiplyScalar(2.5);
  }

  _toTray(cube, instant = false) {
    this.tray.unshift(cube); this.scene.add(cube);
    while (this.tray.length > 4) this._remove(this.tray.pop());
    this.tray.forEach((b, i) => { b.userData.target = new this.THREE.Vector3(-1.4 + i * 1.0, 0.36, 1.6); if (instant) b.position.copy(b.userData.target); });
  }

  _remove(o) {
    this.scene.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.material && !Array.isArray(o.material)) o.material.dispose(); // textures are cached and freed in dispose()
  }

  onDaub() { this.nod = 1; }
  onCountdown(n) { this.mood = n > 0 ? 'idle' : 'happy'; this.moodT = 0; }
  celebrate(kind) {
    this.mood = kind === 'me' ? 'cheer' : 'happy'; this.moodT = 0;
    for (let i = 0; i < 5; i++) setTimeout(() => this.scene && this._particles(new this.THREE.Vector3((Math.random() - 0.5) * 8, 4 + Math.random() * 2, 0), PAL[i % 5], 26), i * 250);
  }

  setQuality(q) { this.quality = q; this._applyQuality(); this.resize(); }
  _applyQuality() {
    const q = this.quality;
    // Chunky pixels on purpose: render a little lower than screen resolution.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 0.75 : q === 'medium' ? 1 : 1.5));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.type = this.THREE.PCFShadowMap;
    this.sun.castShadow = q !== 'low';
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    const s = q === 'high' ? 2048 : 1024; this.sun.shadow.mapSize.set(s, s);
    if (this.clouds) this.clouds.forEach((c, i) => { c.visible = q !== 'low' || i < 2; });
  }

  resize() {
    if (!this.renderer) return;
    const r = this.container.getBoundingClientRect();
    const w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    const narrow = w / h < 1.6;
    this.camera.fov = narrow ? 40 + (1.6 - w / h) * 22 : 40;
    this.camera.position.z = narrow ? 12 + (1.6 - w / h) * 3 : 12;
    this.camera.updateProjectionMatrix();
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; this._last = performance.now(); }

  _loop(t) {
    this._raf = requestAnimationFrame(tt => this._loop(tt));
    if (this.paused) return;
    const dt = Math.min(0.05, (t - this._last) / 1000);
    this._last = t;
    this.time += dt; this.moodT += dt;
    const T = this.time;
    if (this.mood === 'surprised' && this.moodT > 1) { this.mood = 'happy'; this.moodT = 0; }
    if (this.mood === 'happy' && this.moodT > 2.5 && this.view?.status === 'playing') this.mood = 'idle';

    // cubes bounce in the glass box (axis-aligned walls, very blocky)
    const fast = this.current && this.current.userData.t < 1;
    this.box.rotation.y = Math.sin(T * (fast ? 6 : 0.6)) * (fast ? 0.15 : 0.08);
    for (const k of this.cubes) {
      const v = k.userData.v;
      v.y -= 6 * dt;
      k.position.addScaledVector(v, dt);
      for (const ax of ['x', 'y', 'z']) {
        if (k.position[ax] > 1.0) { k.position[ax] = 1.0; v[ax] = -Math.abs(v[ax]) * 0.9; }
        if (k.position[ax] < -1.0) { k.position[ax] = -1.0; v[ax] = Math.abs(v[ax]) * 0.9 + (ax === 'y' ? 2 + Math.random() * 2 : 0); }
      }
      v.clampLength(0, fast ? 9 : 5);
      k.rotation.x += v.z * dt; k.rotation.z -= v.x * dt;
    }

    // current number block: hops out of the box, lands in front, spins in steps
    if (this.current) {
      const c = this.current, u = c.userData;
      u.t += dt;
      const k = Math.min(1, u.t / 0.75), e = 1 - Math.pow(1 - k, 2);
      const from = this.box.position, to = { x: 0.1, y: 3.0, z: 0.8 };
      c.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + Math.sin(e * Math.PI) * 2.4, from.z + (to.z - from.z) * e);
      const s = 0.3 + 0.7 * e;
      c.scale.setScalar(s);
      // blocky "stepped" rotation while flying, then a calm wobble facing the camera
      c.rotation.y = k < 1 ? Math.round((1 - e) * 8) * (Math.PI / 2) : Math.sin(T * 1.5) * 0.2;
      c.rotation.x = k < 1 ? Math.round((1 - e) * 4) * (Math.PI / 2) : 0;
      if (k >= 1) c.position.y += Math.round(Math.sin(T * 3) * 2) * 0.04;
    }
    for (const b of this.tray) if (b.userData.target) { b.position.lerp(b.userData.target, Math.min(1, dt * 6)); b.scale.setScalar(1); }

    // Cubby animation
    const mood = this.mood;
    const walk = Math.sin(T * (mood === 'cheer' ? 12 : 3));
    const jump = mood === 'cheer' ? Math.abs(Math.sin(T * 6)) * 0.9 : mood === 'surprised' ? Math.max(0, 1 - this.moodT * 2) * 0.6 : 0;
    this.cubby.position.y = jump;
    this.legL.rotation.x = mood === 'idle' ? walk * 0.15 : walk * 0.5;
    this.legR.rotation.x = -this.legL.rotation.x;
    if (mood === 'cheer' || mood === 'happy') { this.armL.rotation.z = -2.6 + walk * 0.3; this.armR.rotation.z = 2.6 - walk * 0.3; this.armL.rotation.x = this.armR.rotation.x = 0; }
    else if (mood === 'surprised') { this.armL.rotation.z = -0.4; this.armR.rotation.z = 0.4; this.armL.rotation.x = this.armR.rotation.x = -1.4; }
    else { this.armL.rotation.z = -0.08; this.armR.rotation.z = 0.08; this.armL.rotation.x = walk * 0.2; this.armR.rotation.x = -walk * 0.2; }
    this.nod = Math.max(0, (this.nod || 0) - dt * 3);
    this.head.rotation.x = Math.sin(this.nod * Math.PI) * 0.3;
    if (this.current) this.head.rotation.y = Math.atan2(this.current.position.x - this.cubby.position.x, 4) * 0.5 + 0.4;

    // clouds
    for (const c of this.clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 18) c.position.x = -18; }

    // block particles
    this.parts = this.parts.filter(p => {
      p.userData.life -= dt;
      p.userData.v.y -= 9 * dt;
      p.position.addScaledVector(p.userData.v, dt);
      if (p.position.y < 0.07) { p.position.y = 0.07; p.userData.v.multiplyScalar(0.4); p.userData.v.y = Math.abs(p.userData.v.y) * 0.3; }
      p.scale.setScalar(Math.max(0.01, Math.min(1, p.userData.life * 2)));
      if (p.userData.life <= 0) { this._remove(p); return false; }
      return true;
    });

    this.camera.position.x = Math.sin(T * 0.2) * 0.5;
    this.camera.lookAt(0, 1.8, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
    if (this.scene) this.scene.traverse(n => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => m && m.dispose());
    });
    this.texCache.forEach(t => t.dispose());
    this.texCache.clear();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
    this.scene = null; this.renderer = null;
  }
}
