// =====================================================================
//  Marble Race — rendererVoxel.js  ("Blocky Voxel" style)
//  Same scene logic as the 3D renderer, but everything is made of
//  cubes with 16x16 pixel-art textures drawn in code (NearestFilter).
//  Original blocky look — no logos, names or textures from other games.
// =====================================================================
import { THREE, Renderer3D, drawMarblePattern } from './renderer3d.js';
import { frameAt, channelPoint, funnelY } from './game.js';

const B = 0.3;                         // block size

function pixelTex(draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.userData.repeat = repeat;
  return t;
}
function noiseBlock(base, vary = 26, seed = 1) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return pixelTex(g => {
    const c = new THREE.Color(base);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const k = 1 + (r() - .5) * vary / 100;
      g.fillStyle = `rgb(${Math.min(255, c.r * 255 * k) | 0},${Math.min(255, c.g * 255 * k) | 0},${Math.min(255, c.b * 255 * k) | 0})`;
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);   // block edges
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  });
}

export class RendererVoxel extends Renderer3D {
  constructor(canvas, opts) { super(canvas, opts); this.style = 'voxel'; }

  async init() {
    await super.init();
    this.renderer.toneMappingExposure = 1.1;
    this.blockTex = noiseBlock('#ffffff', 30, 7);
    this.blockGeo = new THREE.BoxGeometry(B, B, B); this.blockGeo.userData.shared = true;
    this.blockMat = new THREE.MeshStandardMaterial({ map: this.blockTex, roughness: 0.85 }); this.blockMat.userData.shared = true;
  }

  floorTex(kind) {
    const base = kind === 'grass' ? '#5fae3e' : kind === 'snow' ? '#f2f8ff' : kind === 'candy' ? '#ffc4e1' : '#b98250';
    const t = noiseBlock(base, kind === 'snow' ? 10 : 30, 3);
    t.userData.repeat = 600;           // one tile = one 1x1 block on the floor
    return t;
  }

  /** Collect snapped block positions + colors, then make one InstancedMesh. */
  blocks(list, group, cast = true) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(this.blockGeo, this.blockMat, list.length);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    list.forEach((b, i) => { m4.makeTranslation(b[0], b[1], b[2]); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, c.set(b[3])); });
    mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh);
  }

  buildChannel(P, end, i, pal, group) {
    const R = this.tk.R, fr = this.fr, seen = new Set(), list = [], p = [0, 0, 0];
    const step = this.quality === 'low' ? B * 1.3 : B * 0.7, n = Math.ceil(R * 2 * 1.74 / (B * 0.8));
    for (let s = 0; s <= end; s += step) {
      const col = pal[Math.floor(s / 7 + i * 2.3) % pal.length];
      for (let j = 0; j <= n; j++) {
        const a = -1.74 + 3.48 * j / n;
        channelPoint(P, s, a, R + B * 0.55, R, p, fr);
        const gx = Math.round(p[0] / B), gy = Math.round(p[1] / B), gz = Math.round(p[2] / B), key = gx + ',' + gy + ',' + gz;
        if (seen.has(key)) continue; seen.add(key);
        list.push([gx * B, gy * B, gz * B, (j === 0 || j === n) ? '#ffffff' : col]);
      }
    }
    this.blocks(list, group);
  }

  buildFunnelSurface(F, whirlTex, group) {
    const list = [], seen = new Set(), wc = this.tk.theme.whirl;
    for (let r = F.hole + 0.1; r <= F.Rf + 0.2; r += B * 0.7) {
      const n = Math.ceil(2 * Math.PI * r / (B * 0.8));
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r, y = funnelY(F, Math.min(r, F.Rf)) - B * 0.5;
        const gx = Math.round(x / B), gy = Math.round(y / B), gz = Math.round(z / B), key = gx + ',' + gy + ',' + gz;
        if (seen.has(key)) continue; seen.add(key);
        // spiral stripes of foam
        const stripe = Math.sin(a * 3 + r * 2.2) > 0.55;
        list.push([gx * B, gy * B, gz * B, r > F.Rf ? '#ffffff' : stripe ? '#ffffff' : wc[Math.min(2, Math.floor((r / F.Rf) * 3))]]);
      }
    }
    this.blocks(list, group);
  }

  sphereVoxelGeo(meta) {
    // a blocky sphere: 6x6x6 voxels inside the marble radius, colored from the pattern
    const rm = this.tk.rm, N = 6, v = (2 * rm) / N, pos = [], nor = [], col = [], idx = [];
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32; const g = cv.getContext('2d');
    drawMarblePattern(g, 64, 32, meta.design, meta.color);
    const img = g.getImageData(0, 0, 64, 32).data;
    const box = new THREE.BoxGeometry(v, v, v), bp = box.attributes.position.array, bn = box.attributes.normal.array, bi = box.index.array;
    const c = new THREE.Color();
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
      const cx = -rm + (x + .5) * v, cy = -rm + (y + .5) * v, cz = -rm + (z + .5) * v, d = Math.hypot(cx, cy, cz);
      if (d > rm * 1.02) continue;
      const u = (Math.atan2(cz, cx) / (2 * Math.PI) + 1) % 1, t = Math.acos(Math.max(-1, Math.min(1, cy / (d || 1)))) / Math.PI;
      const pi = ((Math.min(31, t * 32 | 0)) * 64 + Math.min(63, u * 64 | 0)) * 4;
      c.setRGB(img[pi] / 255, img[pi + 1] / 255, img[pi + 2] / 255, THREE.SRGBColorSpace);
      if (meta.design === 'chrome' || meta.design === 'pearl') c.set(meta.color).lerp(new THREE.Color('#ffffff'), d / rm * .4);
      const base = pos.length / 3;
      for (let k = 0; k < bp.length; k += 3) { pos.push(bp[k] + cx, bp[k + 1] + cy, bp[k + 2] + cz); nor.push(bn[k], bn[k + 1], bn[k + 2]); col.push(c.r, c.g, c.b); }
      for (const k of bi) idx.push(base + k);
    }
    box.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  makeMarbleMesh(meta) {
    const geo = this.sphereVoxelGeo(meta);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: meta.design === 'chrome' ? 0.2 : 0.6, metalness: meta.design === 'chrome' ? 0.6 : 0 });
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    g.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0));
    g.userData.dispose = () => { geo.dispose(); mat.dispose(); };
    return g;
  }

  decoration(kind, x, z, r, group) {
    const list = [], gx = Math.round(x), gz = Math.round(z), S = 1;
    const add = (dx, dy, dz, col) => list.push([gx + dx, dy + 0.5, gz + dz, col]);
    if (kind === 'candy') {
      for (let y = 0; y < 3; y++) add(0, y, 0, '#ffffff');
      const c = ['#ff6fb5', '#a66bff', '#7ff0d4'][(r() * 3) | 0];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) add(a, 3 + b + 1, 0, (a + b) % 2 ? c : '#ffffff');
    } else {
      const h = 3 + ((r() * 2) | 0), leaf = kind === 'ice' ? '#e9f6ff' : kind === 'jungle' ? '#2e9e4f' : '#4fbf5a';
      for (let y = 0; y < h; y++) add(0, y, 0, '#7a4d2a');
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = 0; c < 2; c++) if (!(c === 1 && Math.abs(a) + Math.abs(b) === 2)) add(a, h + c, b, leaf);
      add(0, h + 2, 0, leaf);
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(S, S, S), new THREE.MeshStandardMaterial({ map: this.blockTex, roughness: .9 }), list.length);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    list.forEach((b, i) => { m4.makeTranslation(b[0], b[1], b[2]); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, c.set(b[3])); });
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
}
