// Draws every card face and card back in code (no image files needed).
// Three looks: 'cartoon' (3D Cartoon), 'voxel' (blocky pixel art), 'anime' (2D Anime Classic).
import { rank, suit, isRed, RANK_TXT, SUITS } from './games/cards.js?v=20261206b';

const RED = '#e2334a', BLACK = '#22223a';
const cache = new Map();

export const CARD_W = 320, CARD_H = 448;   // canvas size (ratio 1 : 1.4)

function rounded(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ---------- suit shapes (vector) ----------
function suitPath(g, s, cx, cy, size) {
  const k = size / 100;
  g.save(); g.translate(cx, cy); g.scale(k, k); g.beginPath();
  if (s === 2) { // heart
    g.moveTo(0, 35); g.bezierCurveTo(-60, -5, -45, -60, 0, -28); g.bezierCurveTo(45, -60, 60, -5, 0, 35);
  } else if (s === 3) { // diamond
    g.moveTo(0, -48); g.lineTo(36, 0); g.lineTo(0, 48); g.lineTo(-36, 0); g.closePath();
  } else if (s === 1) { // spade
    g.moveTo(0, -48); g.bezierCurveTo(55, -5, 50, 40, 8, 22); g.lineTo(16, 48); g.lineTo(-16, 48); g.lineTo(-8, 22);
    g.bezierCurveTo(-50, 40, -55, -5, 0, -48);
  } else { // club
    g.arc(0, -22, 22, 0, Math.PI * 2); g.moveTo(0, 10); g.arc(-22, 10, 22, 0, Math.PI * 2);
    g.moveTo(44, 10); g.arc(22, 10, 22, 0, Math.PI * 2);
    g.moveTo(8, 18); g.lineTo(16, 48); g.lineTo(-16, 48); g.lineTo(-8, 18);
  }
  g.restore();
}
function drawSuit(g, s, cx, cy, size, fill, outline) {
  suitPath(g, s, cx, cy, size);
  g.fillStyle = fill; g.fill();
  if (outline) { g.lineWidth = outline; g.strokeStyle = '#1b1b2f'; g.stroke(); }
}

// ---------- 3x5 pixel font for the voxel look ----------
const PIX = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
  'J': '001001001101111', 'Q': '111101101111001', 'K': '101110100110101', 'A': '010101111101101'
};
const PIX_SUIT = [
  '0111001110111111101100100', // club
  '0010001110111111111100100', // spade
  '0101011111111110111000100', // heart
  '0010001110111110111000100'  // diamond
];
function pixText(g, txt, x, y, p, color) {
  g.fillStyle = color;
  [...txt].forEach((ch, k) => {
    const m = PIX[ch]; if (!m) return;
    for (let i = 0; i < 15; i++) if (m[i] === '1') g.fillRect(x + (k * 4 + (i % 3)) * p, y + Math.floor(i / 3) * p, p, p);
  });
}
function pixSuit(g, s, x, y, p, color) {
  g.fillStyle = color;
  const m = PIX_SUIT[s];
  for (let i = 0; i < 25; i++) if (m[i] === '1') g.fillRect(x + (i % 5) * p, y + Math.floor(i / 5) * p, p, p);
}

// ---------- faces (realistic deck layout) ----------
const SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif';
// standard pip positions (x: 0..1 across, y: 0..1 down) — the same layout real decks use
const PIPS = {
  2: [[.5, 0], [.5, 1]], 3: [[.5, 0], [.5, .5], [.5, 1]],
  4: [[0, 0], [1, 0], [0, 1], [1, 1]], 5: [[0, 0], [1, 0], [.5, .5], [0, 1], [1, 1]],
  6: [[0, 0], [1, 0], [0, .5], [1, .5], [0, 1], [1, 1]],
  7: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [0, 1], [1, 1]],
  8: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [.5, .75], [0, 1], [1, 1]],
  9: [[0, 0], [1, 0], [0, 1 / 3], [1, 1 / 3], [.5, .5], [0, 2 / 3], [1, 2 / 3], [0, 1], [1, 1]],
  10: [[0, 0], [1, 0], [.5, 1 / 6], [0, 1 / 3], [1, 1 / 3], [0, 2 / 3], [1, 2 / 3], [.5, 5 / 6], [0, 1], [1, 1]]
};
const CR = { red: '#c8202f', blue: '#1f4fa8', yellow: '#f2c230', black: '#1b1b1b', skin: '#f7d9bd', white: '#fffdf7' };

function pip(g, s, x, y, size, col, flip, outline) {
  g.save(); g.translate(x, y); if (flip) g.rotate(Math.PI);
  drawSuit(g, s, 0, 0, size, col, outline); g.restore();
}

// One half of an original double-headed court figure (drawn twice, mirrored, like a real card).
function courtHalf(g, r, s, w, hh) {
  const col = s >= 2 ? CR.red : CR.black;
  const robeA = s >= 2 ? CR.red : CR.blue, robeB = s >= 2 ? CR.blue : CR.red;
  const cx = w * 0.5, headY = hh * 0.33, hr = w * 0.15;
  g.lineWidth = Math.max(1.5, w * 0.012); g.strokeStyle = CR.black; g.lineJoin = 'round';
  const shape = (fill, draw) => { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); g.stroke(); };
  // robe / shoulders down to the middle line
  shape(robeA, () => { g.moveTo(cx - w * 0.42, hh); g.lineTo(cx - w * 0.36, headY + hr * 1.35); g.quadraticCurveTo(cx, headY + hr * 0.9, cx + w * 0.36, headY + hr * 1.35); g.lineTo(cx + w * 0.42, hh); g.closePath(); });
  // centre panel with pattern
  shape(CR.yellow, () => { g.moveTo(cx - w * 0.12, hh); g.lineTo(cx - w * 0.09, headY + hr * 1.2); g.lineTo(cx + w * 0.09, headY + hr * 1.2); g.lineTo(cx + w * 0.12, hh); g.closePath(); });
  g.fillStyle = robeB;
  for (let k = 0; k < 4; k++) { const yy = headY + hr * 1.5 + k * (hh - headY - hr * 1.5) / 4; g.fillRect(cx - w * 0.08, yy, w * 0.16, (hh - headY) * 0.06); }
  // side trims
  [-1, 1].forEach(d => {
    shape(robeB, () => { g.moveTo(cx + d * w * 0.36, headY + hr * 1.35); g.lineTo(cx + d * w * 0.42, hh); g.lineTo(cx + d * w * 0.30, hh); g.lineTo(cx + d * w * 0.26, headY + hr * 1.3); g.closePath(); });
    g.fillStyle = CR.yellow;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.arc(cx + d * w * (0.29 + k * 0.025), headY + hr * 1.3 + k * (hh - headY - hr * 1.3) / 4, w * 0.018, 0, 7); g.fill(); }
  });
  // collar
  shape(CR.white, () => { g.ellipse(cx, headY + hr * 1.12, hr * 1.25, hr * 0.42, 0, 0, Math.PI * 2); });
  g.strokeStyle = CR.black;
  for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(cx + k * hr * 0.32, headY + hr * 0.8); g.lineTo(cx + k * hr * 0.36, headY + hr * 1.45); g.stroke(); }
  // hair
  if (r === 12) shape(CR.yellow, () => { g.ellipse(cx, headY + hr * 0.15, hr * 1.25, hr * 1.25, 0, 0, Math.PI * 2); });
  if (r === 11) shape(CR.yellow, () => { g.ellipse(cx, headY + hr * 0.05, hr * 1.15, hr * 1.05, 0, 0, Math.PI * 2); });
  // face
  shape(CR.skin, () => { g.ellipse(cx, headY, hr * 0.82, hr, 0, 0, Math.PI * 2); });
  // beard (king)
  if (r === 13) shape(CR.white, () => { g.moveTo(cx - hr * 0.75, headY + hr * 0.1); g.quadraticCurveTo(cx - hr * 0.6, headY + hr * 1.5, cx, headY + hr * 1.65); g.quadraticCurveTo(cx + hr * 0.6, headY + hr * 1.5, cx + hr * 0.75, headY + hr * 0.1); g.quadraticCurveTo(cx, headY + hr * 0.6, cx - hr * 0.75, headY + hr * 0.1); });
  // eyes, nose, mouth
  g.fillStyle = CR.black;
  [-1, 1].forEach(d => { g.beginPath(); g.ellipse(cx + d * hr * 0.33, headY - hr * 0.12, hr * 0.1, hr * 0.07, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + d * hr * 0.15, headY - hr * 0.3); g.lineTo(cx + d * hr * 0.5, headY - hr * 0.33); g.stroke(); });
  g.beginPath(); g.moveTo(cx, headY - hr * 0.05); g.lineTo(cx - hr * 0.1, headY + hr * 0.25); g.lineTo(cx + hr * 0.04, headY + hr * 0.27); g.stroke();
  if (r !== 13) { g.strokeStyle = CR.red; g.beginPath(); g.arc(cx, headY + hr * 0.35, hr * 0.22, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); g.strokeStyle = CR.black; }
  // headwear
  if (r === 13 || r === 12) {
    const top = headY - hr * 1.0, cw2 = hr * (r === 13 ? 0.95 : 0.8);
    shape(CR.yellow, () => {
      g.moveTo(cx - cw2, top + hr * 0.15); g.lineTo(cx - cw2, top - hr * 0.55); g.lineTo(cx - cw2 * 0.5, top - hr * 0.2);
      g.lineTo(cx, top - hr * 0.7); g.lineTo(cx + cw2 * 0.5, top - hr * 0.2); g.lineTo(cx + cw2, top - hr * 0.55); g.lineTo(cx + cw2, top + hr * 0.15); g.closePath();
    });
    g.fillStyle = CR.red; [-0.6, 0, 0.6].forEach(d => { g.beginPath(); g.arc(cx + d * cw2, top - hr * 0.05, hr * 0.09, 0, 7); g.fill(); });
  } else {
    shape(robeB, () => { g.moveTo(cx - hr * 1.1, headY - hr * 0.55); g.quadraticCurveTo(cx, headY - hr * 1.9, cx + hr * 1.1, headY - hr * 0.55); g.closePath(); });
    shape(CR.yellow, () => { g.rect(cx - hr * 1.15, headY - hr * 0.7, hr * 2.3, hr * 0.22); });
    g.strokeStyle = CR.red; g.lineWidth *= 1.6; g.beginPath(); g.moveTo(cx + hr * 0.6, headY - hr * 1.2); g.quadraticCurveTo(cx + hr * 1.6, headY - hr * 2.0, cx + hr * 1.9, headY - hr * 0.9); g.stroke(); g.lineWidth /= 1.6; g.strokeStyle = CR.black;
  }
  // held item: K sword, Q flower, J staff
  const ix = cx + (r === 12 ? -1 : 1) * w * 0.3;
  if (r === 13) {
    shape('#d9dde3', () => { g.moveTo(ix - w * 0.02, hh * 0.98); g.lineTo(ix - w * 0.02, headY - hr * 0.6); g.lineTo(ix, headY - hr * 0.9); g.lineTo(ix + w * 0.02, headY - hr * 0.6); g.lineTo(ix + w * 0.02, hh * 0.98); g.closePath(); });
    shape(CR.yellow, () => { g.rect(ix - w * 0.06, headY + hr * 0.9, w * 0.12, w * 0.025); });
  } else if (r === 12) {
    g.strokeStyle = '#2f7a2f'; g.beginPath(); g.moveTo(ix, hh * 0.95); g.lineTo(ix, headY + hr * 0.2); g.stroke(); g.strokeStyle = CR.black;
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; shape(CR.red, () => { g.arc(ix + Math.cos(a) * hr * 0.28, headY + Math.sin(a) * hr * 0.28, hr * 0.2, 0, 7); }); }
    shape(CR.yellow, () => { g.arc(ix, headY, hr * 0.14, 0, 7); });
  } else {
    shape('#8a5a2b', () => { g.rect(ix - w * 0.018, headY - hr * 0.5, w * 0.036, hh - headY + hr * 0.45); });
    shape(CR.yellow, () => { g.arc(ix, headY - hr * 0.55, w * 0.04, 0, 7); });
  }
  // suit pip beside the head (like real court cards)
  drawSuit(g, s, cx + (r === 12 ? 1 : -1) * w * 0.33, hh * 0.16, w * 0.16, col, 0);
}

function drawCourt(g, r, s, x, y, w, h, anime) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.fillStyle = CR.white; g.fill(); g.clip();
  g.save(); g.translate(x, y); courtHalf(g, r, s, w, h / 2); g.restore();
  g.save(); g.translate(x + w, y + h); g.rotate(Math.PI); courtHalf(g, r, s, w, h / 2); g.restore();
  // diagonal divider, like a real double-headed card
  g.strokeStyle = 'rgba(27,27,27,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y + h * 0.56); g.lineTo(x + w, y + h * 0.44); g.stroke();
  g.restore();
  g.lineWidth = anime ? 4 : 2; g.strokeStyle = s >= 2 ? CR.red : CR.blue; g.strokeRect(x, y, w, h);
}

function faceCartoon(g, c, W, H, anime, jumbo = false) {
  const r = rank(c), s = suit(c), col = isRed(c) ? '#c8202f' : '#1b1b1b', t = RANK_TXT[r];
  g.clearRect(0, 0, W, H);
  rounded(g, 3, 3, W - 6, H - 6, W * 0.075);
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f6f3ea');
  g.fillStyle = gr; g.fill();
  g.lineWidth = anime ? 7 : 2.5; g.strokeStyle = anime ? '#1b1b2f' : '#b9b3a6'; g.stroke();
  // corner indices: rank over a small suit, top-left and (rotated) bottom-right
  // jumbo = "easy view": extra-large corner numbers (like real jumbo-index cards) that stay
  // readable even when cards overlap in a phone-sized hand
  const idxSize = (t === '10' ? 0.17 : 0.2) * W * (jumbo ? 1.62 : 1);
  const ix = W * (jumbo ? 0.165 : 0.115), iy = W * (jumbo ? 0.035 : 0.06), sSize = W * (jumbo ? 0.2 : 0.13);
  const corner = flip => {
    g.save(); if (flip) { g.translate(W, H); g.rotate(Math.PI); }
    g.font = `700 ${idxSize}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = col;
    if (t === '10') { g.save(); g.translate(ix, iy); g.scale(jumbo ? 0.7 : 0.78, 1); g.fillText(t, 0, 0); g.restore(); }
    else g.fillText(t, ix, iy);
    drawSuit(g, s, ix, iy + idxSize * (jumbo ? 1.12 : 1.25) + (jumbo ? sSize * 0.35 : 0), sSize, col, 0);
    g.restore();
  };
  corner(false); corner(true);
  // pip box (inside the indices)
  const bx = W * (jumbo ? 0.39 : 0.31), by = H * 0.12, bw = W * (jumbo ? 0.22 : 0.38), bh = H * 0.76;
  if (r >= 11 && r <= 13) {
    if (jumbo) drawCourt(g, r, s, W * 0.34, H * 0.08, W * 0.32, H * 0.84, anime);
    else drawCourt(g, r, s, W * 0.2, H * 0.1, W * 0.6, H * 0.8, anime);
  } else if (r === 14) {
    const big = (s === 1 ? W * 0.62 : W * 0.38) * (jumbo ? 0.8 : 1);
    drawSuit(g, s, W / 2, H / 2, big, col, anime ? 4 : 0);
    if (s === 1) { // fancy ace of spades ring, like real decks
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.ellipse(W / 2, H / 2 + W * 0.02, W * 0.36, W * 0.4, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.ellipse(W / 2, H / 2 + W * 0.02, W * 0.33, W * 0.37, 0, 0, Math.PI * 2); g.stroke();
    }
  } else {
    const ps = (r >= 9 ? W * 0.15 : W * 0.17) * (jumbo ? 0.8 : 1);
    PIPS[r].forEach(([px, py]) => pip(g, s, bx + px * bw, by + ps * 0.55 + py * (bh - ps * 1.1), ps, col, py > 0.5, anime ? 2.5 : 0));
  }
}
function sparkle(g, x, y, r, color) {
  g.save(); g.translate(x, y); g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.35 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  g.closePath(); g.fillStyle = color; g.fill(); g.restore();
}

function pixSuitFlip(g, s, x, y, p, color, flip) {
  g.fillStyle = color;
  const m = PIX_SUIT[s];
  for (let i = 0; i < 25; i++) if (m[i] === '1') { const cx = i % 5, cy = Math.floor(i / 5); g.fillRect(x + (flip ? 4 - cx : cx) * p, y + (flip ? 4 - cy : cy) * p, p, p); }
}
// pixel court figure (top half), mirrored for the bottom half like a real card
function pixCourtHalf(g, r, s, ox, oy, p, flip) {
  const R = '#d8323c', B = '#3150b8', Y = '#f2b81a', K = '#262640', S = '#f7d0a8', Wt = '#fffaf0';
  const robe = s >= 2 ? R : B, trim = s >= 2 ? B : R;
  // 12 x 16 pixel half-figure: one char per pixel
  const art = {
    13: ['....Y.Y.Y...', '....YYYYY...', '....YYYYY...', '....SSSSS...', '....SKSKS...', '....SSSSS...', '....WWWWW...', '.....WWW....', '..rrWWWWWrr.', '.rrrrYYrrrr.', '.rtrrYYrrtr.', '.rtrrYYrrtr.', '.rtrrYYrrtr.', '.rrrrYYrrrr.', '.rtrrYYrrtr.', 'rrrrrYYrrrrr'],
    12: ['....Y.Y.Y...', '....YYYYY...', '...YYYYYYY..', '...YSSSSSY..', '...YSKSKSY..', '...YSSSSSY..', '...YYSSSYY..', '....WWWWW...', '..rrWWWWWrr.', '.rrrrYYrrrr.', '.rtrrYYrrtr.', '.rtrrYYrrtr.', '.rrrrYYrrrr.', '.rtrrYYrrtr.', '.rtrrYYrrtr.', 'rrrrrYYrrrrr'],
    11: ['....ttttt...', '...ttttttt..', '..YYYYYYYYY.', '....SSSSS...', '...YSKSKSY..', '...YSSSSSY..', '....SSSSS...', '....WWWWW...', '..ttWWWWWtt.', '.ttttYYtttt.', '.trttYYttrt.', '.trttYYttrt.', '.ttttYYtttt.', '.trttYYttrt.', '.trttYYttrt.', 'tttttYYttttt']
  }[r];
  const map = { Y, S, K, W: Wt, r: robe, t: trim };
  art.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = map[ch];
    const px = flip ? 11 - x : x, py = flip ? 31 - y : y;
    g.fillRect(ox + px * p, oy + py * p, p, p);
  }));
}

function faceVoxel(g, c, W, H, jumbo = false) {
  const r = rank(c), s = suit(c), col = isRed(c) ? '#d8323c' : '#262640', t = RANK_TXT[r];
  const p = W / 32;                       // 32 x 44.8 pixel grid
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#5a4630'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#f7f1e3'; g.fillRect(p, p, W - 2 * p, H - 2 * p);
  let seed = c * 97 + 13;
  for (let y = 1; y < 44; y++) for (let x = 1; x < 31; x++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; if (seed % 9 === 0) { g.fillStyle = '#eee5d0'; g.fillRect(x * p, y * p, p, p); } }
  // corner indices (top-left and rotated bottom-right)
  const ip = jumbo ? (t === '10' ? p * 1.25 : p * 1.7) : p;     // jumbo index for easy view
  const corner = () => { pixText(g, t, p * 1.5, p * 1.5, ip, col); pixSuit(g, s, p * 1.5, p * 2.5 + ip * 5, jumbo ? p * 1.4 : p, col); };
  corner();
  g.save(); g.translate(W, H); g.rotate(Math.PI); corner(); g.restore();
  if (r >= 11 && r <= 13) {
    const fx = 10 * p, fy = 6 * p;          // 12 x 32 frame
    g.fillStyle = '#fffaf0'; g.fillRect(fx - p, fy - p, 14 * p, 34 * p);
    g.fillStyle = s >= 2 ? '#d8323c' : '#3150b8';
    g.fillRect(fx - p, fy - p, 14 * p, p / 2); g.fillRect(fx - p, fy + 33 * p - p / 2, 14 * p, p / 2);
    g.fillRect(fx - p, fy - p, p / 2, 34 * p); g.fillRect(fx + 13 * p - p / 2, fy - p, p / 2, 34 * p);
    pixCourtHalf(g, r, s, fx, fy, p, false);
    pixCourtHalf(g, r, s, fx, fy, p, true);
    pixSuitFlip(g, s, fx + 8.5 * p, fy + 0.5 * p, p * 0.6, col, false);
    pixSuitFlip(g, s, fx + 0.5 * p, fy + 28.5 * p, p * 0.6, col, true);
  } else if (r === 14) {
    pixSuit(g, s, W / 2 - 7.5 * p, H / 2 - 7.5 * p, p * 3, col);
  } else {
    const k = jumbo ? 0.62 : 0.8, bx = (jumbo ? 12 : 10.5) * p, by = 6 * p, bw = (jumbo ? 8 : 11) * p, bh = 28 * p, ps = 5 * p * k;
    PIPS[r].forEach(([px, py]) => pixSuitFlip(g, s, bx + px * (bw - ps + p) - p / 2, by + py * (bh - ps + 2 * p), p * k, col, py > 0.5));
  }
}

function backArt(g, W, H, style) {
  g.clearRect(0, 0, W, H);
  if (style === 'voxel') {
    const p = W / 16;
    g.fillStyle = '#3b2a1a'; g.fillRect(0, 0, W, H);
    for (let y = 1; y < 21; y++) for (let x = 1; x < 15; x++) {
      g.fillStyle = (x + y) % 2 ? '#3f8f3a' : '#57a84d'; g.fillRect(x * p, y * p, p, p);
    }
    g.fillStyle = '#f2b81a'; for (let i = 0; i < 4; i++) g.fillRect((6 + (i % 2) * 3) * p, (9 + Math.floor(i / 2) * 3) * p, p, p);
    return;
  }
  // classic card back: white margin + fine diamond lattice (anime style: pink + star)
  const anime = style === 'anime';
  rounded(g, 3, 3, W - 6, H - 6, W * 0.075);
  g.fillStyle = '#ffffff'; g.fill();
  g.lineWidth = anime ? 7 : 2.5; g.strokeStyle = anime ? '#1b1b2f' : '#b9b3a6'; g.stroke();
  const m = W * 0.07, base = anime ? '#ff7fae' : '#b3202c', line = anime ? '#ffd1e3' : '#f3d9b0';
  g.save(); rounded(g, m, m, W - 2 * m, H - 2 * m, W * 0.04); g.clip();
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  g.strokeStyle = line; g.lineWidth = 1.6;
  const step = W * 0.06;
  for (let k = -H; k < W + H; k += step) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k + H, H); g.stroke();
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k - H, H); g.stroke();
  }
  // inner frame + medallion
  g.strokeStyle = line; g.lineWidth = 3; rounded(g, m + 8, m + 8, W - 2 * m - 16, H - 2 * m - 16, W * 0.03); g.stroke();
  g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.2, W * 0.26, 0, 0, Math.PI * 2); g.fillStyle = base; g.fill(); g.lineWidth = 4; g.stroke();
  g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.15, W * 0.21, 0, 0, Math.PI * 2); g.lineWidth = 2; g.stroke();
  if (anime) sparkle(g, W / 2, H / 2, W * 0.12, '#ffffff');
  else { [0, 1, 2, 3].forEach(k => { g.save(); g.translate(W / 2, H / 2); g.rotate(k * Math.PI / 2); drawSuit(g, k, 0, -W * 0.1, W * 0.07, line, 0); g.restore(); }); }
  g.restore();
}

/** Returns a canvas with the art for card c (or 'back'). quality 0..1 scales the resolution. */
export function cardCanvas(c, style = 'cartoon', scale = 1, jumbo = false) {
  const key = style + ':' + c + ':' + scale + (jumbo ? ':j' : '');
  if (cache.has(key)) return cache.get(key);
  const W = Math.round(CARD_W * scale), H = Math.round(CARD_H * scale);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.save(); g.scale(scale, scale);
  if (c === 'back') backArt(g, CARD_W, CARD_H, style);
  else if (style === 'voxel') faceVoxel(g, c, CARD_W, CARD_H, jumbo);
  else faceCartoon(g, c, CARD_W, CARD_H, style === 'anime', jumbo);
  g.restore();
  cache.set(key, cv);
  return cv;
}
export function clearCardCache() { cache.clear(); }
export { SUITS };
