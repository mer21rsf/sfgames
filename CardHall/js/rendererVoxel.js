// Blocky voxel renderer: an original cube world with 16x16 pixel-art textures made in code.
// (Original art — no logos, names, characters or textures from any other game.)
import { Renderer3D, loadThree } from './renderer3d.js?v=20261206b';

let T = null;

function pixelTexture(draw, size = 16) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new T.CanvasTexture(cv);
  t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false;
  if ('colorSpace' in t) t.colorSpace = T.SRGBColorSpace;
  return t;
}
function noisy(base, vary, seed) {
  let s = seed;
  return (g, n) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      g.fillStyle = vary[s % vary.length] || base; g.fillRect(x, y, 1, 1);
    }
  };
}

export class RendererVoxel extends Renderer3D {
  constructor(host, opts) { super(host, opts); this.cardStyle = 'voxel'; this.bob = []; }
  get name() { return 'voxel'; }

  async init() { T = await loadThree(); return super.init(); }

  buildEnvironment() {
    this.scene.background = new T.Color('#8fd3ff');
    this.scene.fog = new T.Fog('#8fd3ff', 28, 60);
    this.scene.add(new T.HemisphereLight('#ffffff', '#6f9b4f', 1.05));
    const sun = new T.DirectionalLight('#fff4d6', 1.5);
    sun.position.set(6, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 });
    sun.shadow.bias = -0.0008;
    this.sun = sun; this.scene.add(sun);
    this.tex = {
      grass: pixelTexture(noisy('#5fb34a', ['#5fb34a', '#56a843', '#6cc456', '#4f9d3c', '#5fb34a'], 3)),
      plank: pixelTexture((g, n) => {
        noisy('#b07a45', ['#b07a45', '#a56f3c', '#bb8650', '#b07a45'], 9)(g, n);
        g.fillStyle = '#7d5129'; for (let y = 3; y < n; y += 4) g.fillRect(0, y, n, 1);
        for (let y = 0; y < n; y += 4) g.fillRect(((y / 4) % 2) * 8 + 3, y, 1, 3);
      }),
      felt: pixelTexture(noisy('#2f9e6a', ['#2f9e6a', '#2a925f', '#36aa74', '#2f9e6a', '#2f9e6a'], 21)),
      stone: pixelTexture(noisy('#9aa0a6', ['#9aa0a6', '#8b9197', '#a9afb5'], 5))
    };
    // ground made of grass blocks
    const ground = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial({ map: this.tex.grass }), 40 * 40);
    const m4 = new T.Matrix4(); let i = 0;
    for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) { m4.makeTranslation(x + 0.5, -2.2 - ((x * 7 + z * 13) % 5 === 0 ? 0.0 : 0), z + 0.5); ground.setMatrixAt(i++, m4); }
    ground.receiveShadow = true; this.scene.add(ground);
    // a few blocky trees for fun
    const trunkMat = new T.MeshLambertMaterial({ map: this.tex.plank, color: '#8a5a33' });
    const leafMat = new T.MeshLambertMaterial({ color: '#3f9b3a', map: this.tex.grass });
    [[-15, -9], [14, -11], [-13, 10], [16, 8], [-18, 0], [18, -2]].forEach(([x, z]) => {
      for (let h = 0; h < 3; h++) { const b = new T.Mesh(new T.BoxGeometry(1, 1, 1), trunkMat); b.position.set(x, -1.2 + h, z); b.castShadow = true; this.scene.add(b); }
      const leaves = new T.Mesh(new T.BoxGeometry(3, 2, 3), leafMat); leaves.position.set(x, 2.3, z); leaves.castShadow = true; this.scene.add(leaves);
    });
    // floating blocky clouds
    this.clouds = [];
    for (let k = 0; k < 5; k++) {
      const c = new T.Mesh(new T.BoxGeometry(4 + k % 3, 0.8, 2.5), new T.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }));
      c.position.set(-25 + k * 12, 12 + (k % 2) * 2, -20 - k * 2); this.scene.add(c); this.clouds.push(c);
    }
    this.tableGroup = new T.Group(); this.scene.add(this.tableGroup);
  }

  buildTable(W, D) {
    this.tableGroup.children.slice().forEach(c => { this.tableGroup.remove(c); c.geometry && c.geometry.dispose(); });
    const w = Math.ceil(W) + 2, d = Math.ceil(D) + 2;
    const plankMat = new T.MeshLambertMaterial({ map: this.tex.plank });
    const feltMat = new T.MeshLambertMaterial({ map: this.tex.felt });
    // rim of plank blocks around a felt top
    const rimGeo = new T.BoxGeometry(1, 0.6, 1);
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
      const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1;
      if (!edge) continue;
      const b = new T.Mesh(rimGeo, plankMat);
      b.position.set(x - w / 2 + 0.5, -0.15, z - d / 2 + 0.5); b.castShadow = true; b.receiveShadow = true;
      this.tableGroup.add(b);
    }
    const top = new T.Mesh(new T.BoxGeometry(w - 2, 0.4, d - 2), [plankMat, plankMat, feltMat, plankMat, plankMat, plankMat]);
    feltMat.map = this.tex.felt.clone(); feltMat.map.wrapS = feltMat.map.wrapT = T.RepeatWrapping; feltMat.map.repeat.set(w - 2, d - 2); feltMat.map.needsUpdate = true;
    top.position.y = -0.24; top.receiveShadow = true; this.tableGroup.add(top);   // felt surface just below the cards
    const legGeo = new T.BoxGeometry(1, 1.6, 1);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const l = new T.Mesh(legGeo, plankMat); l.position.set(sx * (w / 2 - 0.5), -1.25, sz * (d / 2 - 0.5)); l.castShadow = true; this.tableGroup.add(l);
    });
  }

  tuneTexture(t) { t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; }

  makeCardMesh() {
    // chunky card block: pixel face on top, pixel back below, wooden edges
    const g = new T.Group();
    const geo = this.blockGeo || (this.blockGeo = new T.BoxGeometry(1, 0.05, 1.4));
    const edge = new T.MeshLambertMaterial({ color: '#5a4630', transparent: true });
    const faceMat = new T.MeshLambertMaterial({ transparent: true });
    const backMat = new T.MeshLambertMaterial({ transparent: true });
    const box = new T.Mesh(geo, [edge, edge, faceMat, backMat, edge, edge]);
    box.castShadow = true;
    g.add(box);
    // reuse the parent class' face/back handling by exposing matching objects
    g.userData = { face: { material: faceMat }, back: { material: backMat }, edge };
    return g;
  }

  updateCardMesh(m, sp) {
    super.updateCardMesh(m, sp);
    if (m.userData.edge) m.userData.edge.opacity = Math.max(0, Math.min(1, sp.alpha));
    if (m.userData.back && m.userData.back.material.map) {
      // the bottom face of a box shows the texture mirrored; flip it once
      const t = m.userData.back.material.map;
      if (!t.userData || !t.userData.flipped) { /* back art is symmetric: nothing to do */ }
    }
  }

  animateExtras(dt) { if (this.clouds) this.clouds.forEach((c, i) => { c.position.x += dt * (0.3 + i * 0.05); if (c.position.x > 35) c.position.x = -35; }); }
}
