// =====================================================================
//  Marble Race — tracks.js
//  Every track (built-in map or kid-made) is a list of PIECES, like a
//  real marble-run kit: straight, curves, helix, drops, pegs, spinners,
//  whirlpools... A "turtle" lays the pieces one after another, always
//  going downhill, so every track a kid builds is guaranteed to work.
// =====================================================================
import { buildPath, funnelY } from './game.js';

export const WIDTHS = {
  normal: { R: 0.9, label: 'Normal', icon: '▭', cols: 2 },
  wide:   { R: 1.5, label: 'Wide', icon: '▬', cols: 3 },
  xwide:  { R: 2.2, label: 'Extra Wide', icon: '⬛', cols: 4 },
};
export const DEFAULT_WIDTH = 'wide';

/** Piece catalogue — used by the builder and the editor buttons. */
export const PIECES = {
  straight: { name: 'Straight',     icon: '⬆️', len: 8 },
  left:     { name: 'Curve Left',   icon: '↰' },
  right:    { name: 'Curve Right',  icon: '↱' },
  uleft:    { name: 'U-Turn Left',  icon: '↶' },
  uright:   { name: 'U-Turn Right', icon: '↷' },
  zigzag:   { name: 'Wiggle',       icon: '〰️', len: 14 },
  drop:     { name: 'Steep Drop',   icon: '⤵️', len: 6 },
  helixL:   { name: 'Spiral Left',  icon: '🌀' },
  helixR:   { name: 'Spiral Right', icon: '🌪️' },
  pegs:     { name: 'Peg Field',    icon: '📍', len: 9 },
  spinners: { name: 'Spinners',     icon: '✳️', len: 10 },
  whirlpool:{ name: 'Whirlpool',    icon: '🌊' },
};
export const PIECE_ORDER = Object.keys(PIECES);

const SLOPE = 0.08;            // normal downhill slope of the track

/**
 * Build a playable track from a definition { pieces:[{t, len?}], theme? }.
 * @param width 'normal' | 'wide' | 'xwide'
 */
export function buildTrack(def, width = DEFAULT_WIDTH) {
  const W = WIDTHS[width] || WIDTHS[DEFAULT_WIDTH];
  const R = W.R, rm = 0.25, Rc = R - rm;
  const turnR = 4 + R * 2.2, helixR = 4.2 + R * 1.6;
  const Rf = 2.8 * Math.max(1, (R + 1.2) / 2.1), A = 0.7 * Rf / 2.8, hole = 0.45;

  // turtle state
  let x = 0, y = 0, z = 0, h = 0;
  let seg = [[x, y, z]];
  const segs = [seg], funnels = [], pegsRaw = [], spinRaw = [], ribbons = [];
  let segLen = 0;                                       // approx. length along current segment
  const dir = () => [Math.cos(h), Math.sin(h)];
  const push = (dl) => { seg.push([x, y, z]); segLen += dl; };

  function straight(len, slope = SLOPE, stepL = 2) {
    const n = Math.max(1, Math.round(len / stepL)), dl = len / n;
    for (let i = 0; i < n; i++) { const [dx, dz] = dir(); x += dx * dl; z += dz * dl; y -= dl * slope; push(dl); }
  }
  function arc(angleDeg, radius, slope = SLOPE) {
    const sgn = Math.sign(angleDeg), total = Math.abs(angleDeg) * Math.PI / 180;
    const n = Math.max(2, Math.ceil(total / (Math.PI / 9))), da = total / n, dl = radius * da;
    // left normal of heading (dx,dz) is (dz,-dx); turn center sits left (sgn>0) or right
    const [dx, dz] = dir();
    const cx = x + dz * radius * sgn, cz = z - dx * radius * sgn;
    let a = Math.atan2(z - cz, x - cx);
    for (let i = 0; i < n; i++) {
      a -= da * sgn;
      x = cx + Math.cos(a) * radius; z = cz + Math.sin(a) * radius; y -= dl * slope;
      h -= da * sgn; push(dl);
    }
  }

  // automatic start piece (holds the starting grid + gate)
  straight(9.5, 0.06, 1.9);
  const gateS = 6.6;                 // room for 16 marbles behind the gate

  for (const p of def.pieces || []) {
    const t = p.t;
    if (t === 'straight') straight(p.len || 8);
    else if (t === 'left') arc(90, turnR);
    else if (t === 'right') arc(-90, turnR);
    else if (t === 'uleft') arc(180, turnR * 0.85);
    else if (t === 'uright') arc(-180, turnR * 0.85);
    else if (t === 'zigzag') { arc(-40, turnR); arc(80, turnR); arc(-40, turnR); }
    else if (t === 'drop') { straight(1.5, 0.12, 1.5); straight(p.len || 6, 0.3, 1.5); straight(1.5, 0.12, 1.5); }
    else if (t === 'helixL' || t === 'helixR') {
      const turns = p.turns || 1, sl = Math.max(0.1, (R * 1.35 + 1.1) / (2 * Math.PI * helixR));
      arc((t === 'helixL' ? 360 : -360) * turns, helixR, sl);
    }
    else if (t === 'pegs') {
      const L = p.len || 9, s0 = segLen + 1.5;
      straight(L, SLOPE * 1.15);
      const rows = Math.floor((L - 3) / 0.9), maxLat = Rc * 1.05;
      for (let r = 0; r < rows; r++) {
        // staggered rows, gaps always wider than a marble
        const off = r % 2 ? 0.5 : 0, spacing = 0.95;
        for (let lat = -maxLat + spacing * (0.5 + off); lat < maxLat - 0.3; lat += spacing)
          pegsRaw.push({ seg: segs.length - 1, sApprox: s0 + r * 0.9, lat });
      }
    }
    else if (t === 'spinners') {
      // three spinning paddles on alternating sides: they knock marbles around
      // but always leave a wide free gap on the other side
      const L = p.len || 10, s0 = segLen + 2.2;
      straight(L, SLOPE * 1.1);
      for (let k = 0; k < 3; k++) {
        const sideSign = k % 2 ? 1 : -1, lat = sideSign * Math.max(0.36, Rc * 0.5);
        spinRaw.push({ seg: segs.length - 1, sApprox: s0 + k * 2.6, lat, half: 0.3, w: k % 2 ? 2.6 : -2.6 });
      }
    }
    else if (t === 'whirlpool') {
      // lead-in, then the funnel sits to the left of the heading
      straight(3, SLOPE, 1.5);
      const [dx, dz] = dir();
      const rin = Rf - R - 0.15;
      const f = { x: x + dz * rin, y, z: z - dx * rin, Rf, A, hole, mu: 0.21 * Math.sqrt(2.8 / Rf) };
      funnels.push(f);
      // next segment starts under the hole, safely below the funnel
      const ny = Math.min(funnelY(f, hole) - 1.2, funnelY(f, R + 0.25) - R * 1.3 - 0.35);
      x = f.x; z = f.z; y = ny;
      seg = [[x, y, z]]; segs.push(seg); segLen = 0;
      straight(2.5, 0.06, 1.25);
    }
  }
  // automatic finish run-out: finish line, flat-ish catch area, uphill stop
  const finishApprox = segLen + 2;
  straight(16, 0.035, 2);
  straight(5, -0.3, 1.25);

  // lift everything so the lowest point sits just above the floor
  let minY = Infinity;
  for (const s of segs) for (const p of s) minY = Math.min(minY, p[1]);
  for (const f of funnels) minY = Math.min(minY, f.y - 3);
  const lift = 0.7 - minY;
  for (const s of segs) for (const p of s) p[1] += lift;
  for (const f of funnels) f.y += lift;

  const paths = segs.map(s => buildPath(s));
  // map approximate distances (from the turtle) to real arc length
  const realS = (P, pts, sApprox) => {
    // turtle lengths are close to real arc length; rescale and clamp to the path
    return Math.max(0.5, Math.min(P.len - 0.5, sApprox * (P.len / Math.max(1e-6, approxLen(pts)))));
  };
  const pegs = pegsRaw.map(p => ({ seg: p.seg, s: realS(paths[p.seg], segs[p.seg], p.sApprox), lat: p.lat, r: 0.09 }));
  const spinners = spinRaw.map(p => ({ seg: p.seg, s: realS(paths[p.seg], segs[p.seg], p.sApprox), lat: p.lat, half: p.half, w: p.w }));
  const last = paths.length - 1;
  const finishS = realS(paths[last], segs[last], finishApprox);

  const offsets = [0];
  for (let i = 1; i < paths.length; i++) offsets.push(offsets[i - 1] + paths[i - 1].len + funnels[i - 1].Rf * 2 + 1);
  const totalLen = offsets[last] + finishS;

  // bounds (for camera / shadows / 2D view)
  const bb = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: 0 };
  for (const P of paths) for (let i = 0; i < P.N; i += 10) {
    bb.minX = Math.min(bb.minX, P.pos[i * 3]); bb.maxX = Math.max(bb.maxX, P.pos[i * 3]);
    bb.minZ = Math.min(bb.minZ, P.pos[i * 3 + 2]); bb.maxZ = Math.max(bb.maxZ, P.pos[i * 3 + 2]);
    bb.maxY = Math.max(bb.maxY, P.pos[i * 3 + 1]);
  }
  for (const f of funnels) { bb.minX = Math.min(bb.minX, f.x - f.Rf); bb.maxX = Math.max(bb.maxX, f.x + f.Rf); bb.minZ = Math.min(bb.minZ, f.z - f.Rf); bb.maxZ = Math.max(bb.maxZ, f.z + f.Rf); }
  bb.cx = (bb.minX + bb.maxX) / 2; bb.cz = (bb.minZ + bb.maxZ) / 2; bb.size = Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ);

  return {
    def, width, R, rm, paths, funnels, pegs, spinners, finishS, gateS, offsets, totalLen,
    gridCols: W.cols, bounds: bb, theme: THEMES[typeof def.theme === 'string' ? def.theme : def.theme && def.theme.id] || THEMES.rainbow,
  };
}

function approxLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return L; }

/** Clean & validate a custom track definition (from editor, storage or network). */
export function sanitizeDef(d) {
  const pieces = Array.isArray(d && d.pieces) ? d.pieces.filter(p => p && PIECES[p.t]).slice(0, 80).map(p => ({ t: p.t })) : [];
  const name = String((d && d.name) || 'My Track').replace(/[^\p{L}\p{N} '!.-]/gu, '').slice(0, 24) || 'My Track';
  const tid = d && (typeof d.theme === 'string' ? d.theme : d.theme && d.theme.id);
  const theme = THEMES[tid] || THEMES.rainbow;
  return { id: (d && d.id) || 'custom', name, theme, pieces, custom: true };
}

/** Visual themes (palette, sky, floor). Maps reference these by id. */
export const THEMES = {
  rainbow: { id: 'rainbow', name: 'Rainbow Room', palette: ['#ff4b4b', '#ff9a26', '#ffd726', '#4fd35a', '#2fa8ff', '#7a5cff', '#ff5cc8'], sky: ['#5d9cff', '#bfe1ff', '#ffe7c4'], floor: 'wood', rug: ['#ff6b6b', '#ffb84d', '#ffe66b', '#7ddc6f', '#4dc3ff', '#9a7bff', '#ff8ad8'], whirl: ['#06306e', '#1677c9', '#5fd0ff'] },
  jungle:  { id: 'jungle', name: 'Jungle', palette: ['#2e9e4f', '#8bd346', '#c98a3e', '#f2c14e', '#1f7a55', '#e06c3c'], sky: ['#4da8ff', '#c9f0d0', '#fff2c0'], floor: 'grass', rug: null, whirl: ['#0b3d2e', '#1f8a6a', '#7fe0b8'] },
  ice:     { id: 'ice', name: 'Ice Mountain', palette: ['#7fd4ff', '#ffffff', '#4aa3ff', '#b8e6ff', '#2f6fd6', '#d9f3ff'], sky: ['#6aa9ff', '#e2f1ff', '#ffffff'], floor: 'snow', rug: null, whirl: ['#0d2c5c', '#3f8fe0', '#c8ecff'] },
  candy:   { id: 'candy', name: 'Candy Factory', palette: ['#ff6fb5', '#ffd1e8', '#a66bff', '#7ff0d4', '#ffe36b', '#ff9a8a'], sky: ['#ff9ad5', '#ffe3f4', '#fff6d8'], floor: 'candy', rug: ['#ff6fb5', '#ffffff', '#a66bff', '#ffffff', '#7ff0d4', '#ffffff'], whirl: ['#5a1a6e', '#c040a8', '#ffb3e6'] },
};
