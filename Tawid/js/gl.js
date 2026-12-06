// Tiny voxel WebGL renderer for Tawid! — boxes with baked face shading, fog, day/night light.
export const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

// Mesh builder: x0..x1, y0..y1, z0..z1 boxes. Camera looks toward -z, so +z faces are the "front".
export class B {
  constructor() { this.v = []; }
  box(x0, y0, z0, x1, y1, z1, c, bottom = false) {
    c = typeof c === 'string' ? hex(c) : c;
    const F = [
      [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 1.0],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], .8],
      [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], .66],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], .6],
      [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], .55]];
    if (bottom) F.push([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], .4]);
    for (const [a, b, d, e, s] of F) for (const p of [a, b, d, a, d, e]) this.v.push(p[0], p[1], p[2], c[0] * s, c[1] * s, c[2] * s);
    return this;
  }
}

// 4x4 matrices (column-major)
export const M = {
  I: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  T: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  S: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  Ry: a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  Rx: a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  Rz: a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  chain(...m) { return m.reduce((a, b) => M.mul(a, b)); },
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
  look(e, t) {
    const z = [e[0] - t[0], e[1] - t[1], e[2] - t[2]], l = Math.hypot(...z); z.forEach((v, i) => z[i] = v / l);
    let x = [z[2], 0, -z[0]]; const lx = Math.hypot(...x); x = x.map(v => v / lx);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
  }
};

const VS = `attribute vec3 p;attribute vec3 c;uniform mat4 uVP,uM;uniform vec3 uEye;varying vec3 vc;varying float vd;
void main(){vec4 w=uM*vec4(p,1.);gl_Position=uVP*w;vc=c;vd=distance(w.xyz,uEye);}`;
const FS = `precision mediump float;varying vec3 vc;varying float vd;uniform vec3 uTint,uFog;uniform float uLight,uA,uNear,uFar;
void main(){vec3 col=vc*uTint*uLight;float f=clamp((vd-uNear)/(uFar-uNear),0.,1.);gl_FragColor=vec4(mix(col,uFog,f*f),uA);}`;

export class R {
  constructor(cv, keep = false) {
    this.cv = cv;
    const gl = this.gl = cv.getContext('webgl', {antialias: true, alpha: keep, preserveDrawingBuffer: keep}) || cv.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL not available');
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = this.pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    this.ap = gl.getAttribLocation(pr, 'p'); this.ac = gl.getAttribLocation(pr, 'c');
    this.u = {}; for (const n of ['uVP', 'uM', 'uEye', 'uTint', 'uFog', 'uLight', 'uA', 'uNear', 'uFar']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.enableVertexAttribArray(this.ap); gl.enableVertexAttribArray(this.ac); gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.scale = 1;
  }
  mesh(b) { const gl = this.gl, buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.v), gl.STATIC_DRAW); return {buf, n: b.v.length / 6}; }
  free(m) { if (m && m.buf) this.gl.deleteBuffer(m.buf); }
  resize() { const d = Math.min(devicePixelRatio || 1, 2) * this.scale, w = Math.round(this.cv.clientWidth * d), h = Math.round(this.cv.clientHeight * d); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
  begin(eye, target, fog, light, fov = .78) {
    const gl = this.gl; this.resize(); gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(fog[0], fog[1], fog[2], this.clearA ?? 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const VP = M.mul(M.persp(fov, this.cv.width / this.cv.height, .5, 120), M.look(eye, target));
    gl.uniformMatrix4fv(this.u.uVP, false, VP); gl.uniform3fv(this.u.uEye, eye); gl.uniform3fv(this.u.uFog, fog); gl.uniform1f(this.u.uLight, light);
    gl.uniform1f(this.u.uNear, 16); gl.uniform1f(this.u.uFar, 34);
  }
  draw(m, Mx, tint = [1, 1, 1], a = 1) {
    const gl = this.gl; if (!m) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.vertexAttribPointer(this.ap, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(this.ac, 3, gl.FLOAT, false, 24, 12);
    gl.uniformMatrix4fv(this.u.uM, false, Mx); gl.uniform3fv(this.u.uTint, tint); gl.uniform1f(this.u.uA, a);
    if (a < 1) { gl.enable(gl.BLEND); gl.depthMask(false); }
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
    if (a < 1) { gl.disable(gl.BLEND); gl.depthMask(true); }
  }
}
