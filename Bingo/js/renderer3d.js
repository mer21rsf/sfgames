// =====================================================================
//  Bingo Party — 3D Cartoon renderer (Three.js, loaded from ../lib/).
//  Soft toy-like world: a spinning ball cage, a friendly round robot
//  host ("Bobo"), squash-and-stretch balls with numbers, soft shadows,
//  floating clouds and a glow sprite (light-weight, mobile-safe "bloom").
//  If three.module.js is missing, init() throws and main.js falls back to 2D.
// =====================================================================

const COLORS = [0xff5d8f, 0xffb020, 0x3ccf6e, 0x36a3ff, 0xa66bff];

export default class Renderer3D {
  constructor(container, { quality = 'medium' } = {}) {
    this.container = container;
    this.quality = quality;
    this.view = null;
    this.paused = false;
    this.time = 0;
    this.tray = [];
    this.current = null;
    this.confetti = [];
    this.mood = 'idle';
    this.moodT = 0;
  }

  async init() {
    const THREE = this.THREE = await import('../lib/three.module.js');
    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality !== 'low', alpha: false, powerPreference: 'low-power' });
    this.renderer.domElement.className = 'stage-canvas';
    this.container.prepend(this.renderer.domElement);
    this._applyQuality();

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbfe6ff);
    scene.fog = new THREE.Fog(0xbfe6ff, 18, 40);
    this.camera = new THREE.PerspectiveCamera(42, 2, 0.1, 100);
    this.camera.position.set(0, 3.2, 11);
    this.camera.lookAt(0, 1.6, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xffc8e6, 1.6));
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(5, 10, 7);
    sun.shadow.camera.left = -9; sun.shadow.camera.right = 9; sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
    sun.shadow.radius = 4;
    scene.add(sun);

    // ground: soft round toy mat
    const ground = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.4, 0.6, 48), new THREE.MeshStandardMaterial({ color: 0xbff2c9, roughness: 0.9 }));
    ground.position.y = -0.3; ground.receiveShadow = true;
    scene.add(ground);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(9.1, 0.25, 12, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.02;
    scene.add(rim);

    this._buildCage();
    this._buildBobo();
    this._buildClouds();
    this._buildGlow();
    this._applyQuality();

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);
    this.resize();
    this._last = performance.now();
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  // ------------------------------------------------------------ building
  _mat(color, opts = {}) { return new this.THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, ...opts }); }

  _buildCage() {
    const THREE = this.THREE;
    const cage = this.cage = new THREE.Group();
    cage.position.set(-3.6, 2.6, 0);
    const ringMat = this._mat(0xffd23f, { metalness: 0.3, roughness: 0.3 });
    this.rings = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.07, 10, 48), ringMat);
      ring.rotation.y = (i / 3) * Math.PI;
      ring.castShadow = true;
      this.rings.add(ring);
    }
    const eq = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.07, 10, 48), ringMat);
    eq.rotation.x = Math.PI / 2;
    this.rings.add(eq);
    cage.add(this.rings);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1.58, 32, 20), new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.18, roughness: 0.1 }));
    cage.add(glass);
    // tumbling balls
    this.inner = [];
    const g = new THREE.SphereGeometry(0.28, 16, 12);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(g, this._mat(COLORS[i % 5]));
      m.castShadow = true;
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      m.position.set((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5);
      cage.add(m); this.inner.push(m);
    }
    // stand + chute
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, 1.4, 24), this._mat(0xff7eb6));
    stand.position.set(-3.6, 0.7, 0); stand.castShadow = true; stand.receiveShadow = true;
    this.scene.add(stand);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.3, 32), this._mat(0x7b6cff));
    base.position.set(-3.6, 0.15, 0); base.castShadow = true;
    this.scene.add(base);
    this.scene.add(cage);
  }

  _buildBobo() {
    const THREE = this.THREE;
    const bobo = this.bobo = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 32, 24), this._mat(0x9be7ff));
    body.scale.set(1, 0.95, 0.9); body.castShadow = true;
    bobo.add(body);
    this.boboBody = body;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16), this._mat(0xffffff));
    belly.position.set(0, -0.2, 0.62); belly.scale.set(1, 0.9, 0.5);
    bobo.add(belly);
    const eyeW = new THREE.SphereGeometry(0.24, 20, 14), pupil = new THREE.SphereGeometry(0.13, 16, 12), shine = new THREE.SphereGeometry(0.045, 8, 6);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      const w = new THREE.Mesh(eyeW, this._mat(0xffffff, { roughness: 0.2 }));
      const p = new THREE.Mesh(pupil, this._mat(0x2a1b3d, { roughness: 0.2 }));
      p.position.z = 0.15;
      const sh = new THREE.Mesh(shine, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      sh.position.set(-0.05, 0.06, 0.27);
      e.add(w, p, sh);
      e.position.set(s * 0.36, 0.3, 0.8);
      bobo.add(e); this.eyes.push(e);
    }
    const cheekM = this._mat(0xff9ec7, { transparent: true, opacity: 0.8 });
    for (const s of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), cheekM);
      ch.scale.set(1.3, 0.7, 0.4); ch.position.set(s * 0.62, 0.02, 0.78);
      bobo.add(ch);
    }
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16, Math.PI), this._mat(0x2a1b3d));
    this.mouth.rotation.z = Math.PI; this.mouth.position.set(0, 0.02, 0.92);
    bobo.add(this.mouth);
    // antenna with a glowing ball
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), this._mat(0x555577));
    ant.position.y = 1.15; bobo.add(ant);
    this.antBall = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.6 }));
    this.antBall.position.y = 1.45; bobo.add(this.antBall);
    // little arms
    this.arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.16, 0.45, 6, 10) : new THREE.CylinderGeometry(0.16, 0.16, 0.75, 10), this._mat(0x9be7ff));
      arm.geometry.translate(0, -0.3, 0);
      arm.position.set(s * 1.0, 0.15, 0.1); arm.rotation.z = s * 0.5;
      arm.castShadow = true;
      bobo.add(arm); this.arms.push(arm);
    }
    // feet
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10), this._mat(0x7b6cff));
      f.scale.set(1, 0.6, 1.3); f.position.set(s * 0.45, -0.95, 0.15); f.castShadow = true;
      bobo.add(f);
    }
    bobo.position.set(3.8, 1.15, 0.5);
    bobo.rotation.y = -0.35;
    this.scene.add(bobo);
  }

  _buildClouds() {
    const THREE = this.THREE;
    this.clouds = [];
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const g = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const p = new THREE.Mesh(g, m);
        p.position.set(j * 0.9 - 1.3, Math.sin(j * 1.7) * 0.25, 0);
        p.scale.setScalar(0.6 + (j % 2) * 0.35);
        c.add(p);
      }
      c.position.set(-14 + i * 7, 6.5 + Math.random() * 2.5, -9 - Math.random() * 6);
      c.userData.v = 0.25 + Math.random() * 0.3;
      this.scene.add(c); this.clouds.push(c);
    }
  }

  _buildGlow() {
    const THREE = this.THREE;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.35, 'rgba(255,230,150,.55)'); g.addColorStop(1, 'rgba(255,200,120,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.scale.set(5, 5, 1);
    this.glow.position.set(0.2, 3, -0.5);
    this.glow.material.opacity = 0;
    this.scene.add(this.glow);
  }

  /** A numbered ball texture: number + letter on a white band, drawn twice (front and back). */
  _ballTexture(num, label, color) {
    const THREE = this.THREE;
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const x = cv.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, 512, 256);
    for (const cx of [128, 384]) {
      x.fillStyle = '#fff';
      x.beginPath(); x.ellipse(cx, 128, 78, 92, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#2a1b3d'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '900 34px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
      x.fillText(label, cx, 82);
      x.font = `900 ${num > 9 ? 78 : 92}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
      x.fillText(String(num), cx, 145);
    }
    const tex = new THREE.CanvasTexture(cv);
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _makeBall(num, label, color, radius) {
    const THREE = this.THREE;
    const tex = this._ballTexture(num, label, color);
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 28), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.05 }));
    m.castShadow = true;
    m.userData = { num, label, color };
    return m;
  }

  // ------------------------------------------------------------ interface
  setView(view) {
    const first = !this.view || this.view.round !== view.round;
    this.view = view;
    if (first) {
      this._clearBalls();
      const s = view.called;
      s.slice(-5, -1).reverse().forEach(n => this._toTray(this._makeBall(n, this._label(n), this._color(n), 0.45), true));
      const last = s[s.length - 1];
      if (last) {
        const b = this._makeBall(last, this._label(last), this._color(last), 1.05);
        b.position.set(0.2, 3, 0.5); b.userData.t = 9;
        this.scene.add(b); this.current = b;
      }
    }
  }

  _label(n) { const mini = this.view.settings.cardType === 'mini'; return (mini ? 'FUN' : 'BINGO')[Math.floor((n - 1) / (mini ? 10 : 15))] || ''; }
  _color(n) { const mini = this.view.settings.cardType === 'mini'; return ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff'][Math.floor((n - 1) / (mini ? 10 : 15)) % 5]; }

  onBall(num, label, color) {
    if (this.current) {
      const old = this.current;
      this.scene.remove(old);
      this._disposeObj(old);
      this._toTray(this._makeBall(old.userData.num, old.userData.label, old.userData.color, 0.45));
    }
    const b = this._makeBall(num, label, color, 1.05);
    b.userData.t = 0;
    b.position.copy(this.cage.position);
    b.scale.setScalar(0.25);
    this.scene.add(b);
    this.current = b;
    this.mood = 'surprised'; this.moodT = 0;
    for (const m of this.inner) m.userData.v.multiplyScalar(3);
  }

  _toTray(ball, instant = false) {
    this.tray.unshift(ball);
    this.scene.add(ball);
    while (this.tray.length > 4) { const r = this.tray.pop(); this.scene.remove(r); this._disposeObj(r); }
    this.tray.forEach((b, i) => { b.userData.target = new this.THREE.Vector3(-1.6 + i * 1.05, 0.45, 3); if (instant) b.position.copy(b.userData.target); });
  }

  _clearBalls() {
    for (const b of [...this.tray, this.current].filter(Boolean)) { this.scene.remove(b); this._disposeObj(b); }
    this.tray = []; this.current = null;
  }

  onDaub() { this.antPulse = 1; }
  onCountdown(n) { this.mood = n > 0 ? 'idle' : 'happy'; this.moodT = 0; this.antPulse = 1; }

  celebrate(kind) {
    this.mood = kind === 'me' ? 'cheer' : 'happy'; this.moodT = 0;
    const THREE = this.THREE;
    const n = this.quality === 'low' ? 30 : this.quality === 'medium' ? 70 : 120;
    const g = new THREE.PlaneGeometry(0.18, 0.1);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COLORS[i % 5], side: THREE.DoubleSide }));
      m.position.set((Math.random() - 0.5) * 12, 8 + Math.random() * 4, (Math.random() - 0.5) * 6);
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 1, -2 - Math.random() * 2, 0);
      m.userData.r = new THREE.Vector3(Math.random() * 5, Math.random() * 5, 0);
      this.scene.add(m); this.confetti.push(m);
    }
  }

  setQuality(q) { this.quality = q; this._applyQuality(); this.resize(); }

  _applyQuality() {
    if (!this.renderer) return;
    const q = this.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : q === 'medium' ? 1.5 : 2));
    const shadows = q !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    if (this.THREE) this.renderer.shadowMap.type = q === 'high' ? this.THREE.PCFSoftShadowMap : this.THREE.PCFShadowMap;
    if (this.sun) {
      this.sun.castShadow = shadows;
      const s = q === 'high' ? 2048 : 1024;
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      this.sun.shadow.mapSize.set(s, s);
    }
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
    // Keep the whole scene in view on tall/narrow screens.
    const narrow = w / h < 1.6;
    this.camera.fov = narrow ? 42 + (1.6 - w / h) * 22 : 42;
    this.camera.position.z = narrow ? 11 + (1.6 - w / h) * 3 : 11;
    this.camera.updateProjectionMatrix();
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; this._last = performance.now(); }

  // ------------------------------------------------------------ frame
  _loop(t) {
    this._raf = requestAnimationFrame(tt => this._loop(tt));
    if (this.paused) return;
    const dt = Math.min(0.05, (t - this._last) / 1000);
    this._last = t;
    this.time += dt; this.moodT += dt;
    const T = this.time;
    if (this.mood === 'surprised' && this.moodT > 1) { this.mood = 'happy'; this.moodT = 0; }
    if (this.mood === 'happy' && this.moodT > 2.5 && this.view?.status === 'playing') this.mood = 'idle';

    // cage spin + tumbling balls
    const fast = this.current && this.current.userData.t < 1;
    this.rings.rotation.y += dt * (fast ? 4 : 0.8);
    this.rings.rotation.x = Math.sin(T * 0.7) * 0.2;
    for (const m of this.inner) {
      const v = m.userData.v;
      v.y -= 3 * dt;
      m.position.addScaledVector(v, dt);
      const d = m.position.length();
      if (d > 1.25) { const n = m.position.clone().normalize(); v.addScaledVector(n, -1.9 * v.dot(n)); m.position.setLength(1.25); v.add(new this.THREE.Vector3((Math.random() - 0.5), Math.random() * 1.5, (Math.random() - 0.5))); }
      v.clampLength(0, fast ? 8 : 4);
    }

    // current ball: arc from the cage to the front with squash & stretch
    if (this.current) {
      const b = this.current, u = b.userData;
      u.t += dt;
      const k = Math.min(1, u.t / 0.8), e = 1 - Math.pow(1 - k, 3);
      const from = this.cage.position, to = { x: 0.2, y: 3, z: 0.5 };
      b.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + Math.sin(e * Math.PI) * 2.2, from.z + (to.z - from.z) * e);
      const settle = k >= 1 ? Math.sin(Math.min(1, (u.t - 0.8) / 0.5) * Math.PI) * 0.12 * Math.max(0, 1 - (u.t - 0.8) / 0.5) : 0;
      const sq = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.2 : 1 - settle;
      const s = 0.25 + 0.75 * e;
      b.scale.set(s / Math.sqrt(sq), s * sq, s / Math.sqrt(sq));
      b.rotation.y = k < 1 ? (1 - e) * Math.PI * 4 : Math.sin(T * 1.5) * 0.25;
      if (k >= 1) b.position.y += Math.sin(T * 2) * 0.08;
      this.glow.material.opacity = 0.35 + Math.sin(T * 3) * 0.1 + (k < 1 ? 0.3 : 0);
    } else this.glow.material.opacity = 0;

    // tray balls slide into place
    for (const b of this.tray) if (b.userData.target) { b.position.lerp(b.userData.target, Math.min(1, dt * 6)); b.scale.setScalar(1); b.rotation.y = Math.sin(T + b.position.x) * 0.2; }

    // Bobo the host
    const mood = this.mood;
    const hop = mood === 'cheer' ? Math.abs(Math.sin(T * 7)) * 0.8 : mood === 'surprised' ? Math.max(0, 1 - this.moodT * 2) * 0.6 : Math.abs(Math.sin(T * 2)) * 0.08;
    this.bobo.position.y = 1.15 + hop;
    const squish = 1 + Math.sin(T * (mood === 'cheer' ? 14 : 4)) * (mood === 'cheer' ? 0.06 : 0.02);
    this.boboBody.scale.set(squish, 0.95 / squish, 0.9);
    this.arms[0].rotation.z = mood === 'cheer' || mood === 'happy' ? -2.4 + Math.sin(T * 12) * 0.4 : -0.5 - Math.sin(T * 2) * 0.1;
    this.arms[1].rotation.z = mood === 'cheer' ? 2.4 - Math.sin(T * 12) * 0.4 : mood === 'surprised' ? 1.8 : 0.5 + Math.sin(T * 2) * 0.1;
    const blink = (T % 3.5) < 0.12;
    const eyeScale = mood === 'surprised' ? 1.25 : 1;
    this.eyes.forEach(e => { e.scale.set(eyeScale, blink ? 0.1 : eyeScale, eyeScale); });
    if (this.current) this.eyes.forEach(e => e.lookAt(this.current.position));
    this.mouth.scale.set(mood === 'idle' ? 1 : 1.5, mood === 'surprised' ? 2 : mood === 'idle' ? 1 : 1.4, 1);
    this.antPulse = Math.max(0, (this.antPulse || 0) - dt * 2);
    this.antBall.scale.setScalar(1 + this.antPulse * 0.6 + Math.sin(T * 5) * 0.05);
    this.antBall.material.emissiveIntensity = 0.5 + this.antPulse;

    // clouds drift
    for (const c of this.clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 16) c.position.x = -16; }

    // confetti
    this.confetti = this.confetti.filter(m => {
      m.position.addScaledVector(m.userData.v, dt);
      m.position.x += Math.sin(T * 3 + m.position.y) * dt * 0.5;
      m.rotation.x += m.userData.r.x * dt; m.rotation.y += m.userData.r.y * dt;
      if (m.position.y < -0.2) { this.scene.remove(m); m.material.dispose(); return false; }
      return true;
    });

    // gentle camera sway
    this.camera.position.x = Math.sin(T * 0.25) * 0.4;
    this.camera.lookAt(0, 1.8, 0);
    this.renderer.render(this.scene, this.camera);
  }

  _disposeObj(o) {
    o.traverse(n => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) {
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
    if (this.scene) this._disposeObj(this.scene);
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
    this.scene = null; this.renderer = null;
  }
}
