// Tawid! — boot, drawing, input, menus, saving and the shared leaderboard.
import {R, B, M, hex} from './gl.js';
import {Game, COLS, SPAN, HOP} from './game.js';
import {CHARS, charModel, VEH, CAR_COLORS, JEEP_COLORS, logModel, lilyModel, coinModel, eagleModel, cube} from './models.js';
import {unlock, setOn, sfx} from './audio.js';

const $ = s => document.querySelector(s), API = 'Tawid/api/leaderboard.php';
const store = (() => { try { return JSON.parse(localStorage.getItem('tawid.v1')) || {}; } catch { return {}; } })();
const S = Object.assign({name: '', coins: 0, owned: ['chick'], char: 'chick', best: 0, sound: true, pad: 'auto', quality: 'high'}, store);
const save = () => { try { localStorage.setItem('tawid.v1', JSON.stringify(S)); } catch {} };
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

let r;
try { r = new R($('#cv')); } catch (e) { $('#err').hidden = false; throw e; }
r.scale = S.quality === 'low' ? .6 : 1;

// ---------- static models ----------
const mesh = b => r.mesh(b), CUBE = mesh(cube()), COIN = mesh(coinModel()), LILY = mesh(lilyModel()), EAGLE = mesh(eagleModel()), TRAIN = mesh(VEH.train.build());
const vcache = {}, logs = {}, chars = {};
const veh = (k, c) => vcache[k + c] || (vcache[k + c] = mesh(VEH[k].build(c)));
const logM = n => logs[n] || (logs[n] = mesh(logModel(n)));
const charM = id => chars[id] || (chars[id] = mesh(charModel(id)));

function laneMesh(L) {
  const b = new B(), z = -L.row, z0 = z - .5, z1 = z + .5, edge = SPAN + 1.5;
  const tree = (x, h) => { b.box(x - .14, 0, z - .14, x + .14, .35, z + .14, '#7a4a24'); b.box(x - .4, .35, z - .4, x + .4, .35 + h, z + .4, '#2f9a3e'); b.box(x - .3, .35 + h, z - .3, x + .3, .55 + h, z + .3, '#46b84f'); };
  if (L.type === 'grass') {
    for (let c = -SPAN - 1; c <= SPAN + 1; c++) { const out = Math.abs(c) > COLS, g = (L.row + c) % 2 ? (out ? '#5fae45' : '#80d45c') : (out ? '#58a440' : '#76ca52'); b.box(c - .5, -.4, z0, c + .5, 0, z1, g); }
    for (const c of L.obs) { const k = L.kinds[c]; if (k === 'tree') tree(c, .7 + ((c * 7 + L.row * 13) & 3) * .25); else if (k === 'rock') b.box(c - .38, 0, z - .34, c + .38, .5, z + .34, '#a7a7a7').box(c - .28, .5, z - .24, c + .2, .62, z + .2, '#bdbdbd'); else b.box(c - .42, 0, z - .38, c + .42, .45, z + .38, '#3caf45').box(c - .3, .45, z - .26, c + .3, .58, z + .26, '#55c45a'); }
    for (const c of L.deco) tree(c, .8 + ((c * 5 + L.row * 3) & 3) * .3);
  } else if (L.type === 'road') {
    b.box(-edge, -.4, z0, edge, -.02, z1, '#4a4e57'); b.box(-edge, -.02, z1 - .03, edge, 0, z1, '#3d4048');
    for (let x = -edge; x < edge; x += 2) b.box(x, -.02, z1 - .08, x + 1, -.005, z1 + .02, '#e6e6e6');
    b.box(-edge, -.4, z0, -COLS - .5, -.01, z1, '#3d4048'); b.box(COLS + .5, -.4, z0, edge, -.01, z1, '#3d4048');
  } else if (L.type === 'river') {
    b.box(-edge, -.6, z0, edge, -.16, z1, '#3ea9f2');
    for (let k = 0; k < 6; k++) { const x = ((L.row * 37 + k * 53) % 30) - 15; b.box(x, -.155, z - .2 + (k % 3) * .15, x + .6, -.15, z - .15 + (k % 3) * .15, '#7fcaff'); }
  } else if (L.type === 'rail') {
    b.box(-edge, -.4, z0, edge, -.05, z1, '#8b8172');
    for (let x = -edge; x < edge; x += .7) b.box(x, -.05, z - .42, x + .3, .02, z + .42, '#5b4632');
    b.box(-edge, .02, z - .3, edge, .1, z - .2, '#cfc8bb'); b.box(-edge, .02, z + .2, edge, .1, z + .3, '#cfc8bb');
    b.box(COLS + .9, 0, z + .3, COLS + 1.05, 1.5, z + .42, '#444'); b.box(COLS + .75, 1.5, z + .28, COLS + 1.2, 1.6, z + .44, '#333');
  }
  return mesh(b);
}

// ---------- particles ----------
const parts = [];
function burst(x, y, z, col, n = 12, sp = 3, up = 3) { const c = hex(col); for (let i = 0; i < n; i++) parts.push({p: [x, y, z], v: [(Math.random() - .5) * sp, Math.random() * up, (Math.random() - .5) * sp], c, s: .08 + Math.random() * .1, l: .6 + Math.random() * .4}); }

// ---------- game + events ----------
const lm = new Map();
let G, mode = 'menu', earned = 0, deathAt = null;
const onEv = (n, d) => {
  if (n === 'lane+') lm.set(d.row, laneMesh(d));
  else if (n === 'lane-') { r.free(lm.get(d.row)); lm.delete(d.row); }
  else if (n === 'hop') sfx.hop();
  else if (n === 'bump') sfx.bump();
  else if (n === 'coin') { sfx.coin(); burst(d.c, .6, -d.row, '#ffd23f', 8, 2, 2); hud(); }
  else if (n === 'score') hud();
  else if (n === 'bell') { if (Math.abs(d.row - G.p.row) < 8) sfx.bell(); }
  else if (n === 'eaglewarn') sfx.eaglewarn();
  else if (n === 'die') { deathAt = {x: G.px(), row: G.p.row}; const x = deathAt.x, z = -G.p.row;
    if (d === 'squash') { sfx.squash(); burst(x, .4, z, '#ffffff', 14); } if (d === 'splash') { sfx.splash(); burst(x, 0, z, '#bfe8ff', 18, 2.5, 4); }
    if (d === 'train') { sfx.train(); burst(x, .6, z, '#ffffff', 20, 5, 4); } if (d === 'eagle') sfx.eagle(); }
  else if (n === 'over') gameOver();
};
G = new Game(onEv);

// ---------- drawing ----------
const cam = {x: 0, z: 0}, VCOL = c => c;
let tPrev = performance.now(), clock = 0, paused = false;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(.05, (now - tPrev) / 1000); tPrev = now; if (paused) dt = 0; clock += dt;
  if (mode === 'play') G.update(dt); else if (mode !== 'over') { G.update(dt * .9); if (G.p.dead) G.reset(); G.idle = 0; }
  const p = G.p, px = G.px(), portrait = innerHeight > innerWidth;
  let pr = p.hop ? p.hop.fr + (p.hop.tr - p.hop.fr) * Math.min(1, p.hop.t / HOP) : p.row;
  cam.x += (Math.max(-3, Math.min(3, px * .5)) - cam.x) * Math.min(1, dt * 3); cam.z += (-pr - cam.z) * Math.min(1, dt * 4);
  const ahead = portrait ? -2.4 : -1.6, off = portrait ? [1.4, 12.5, 7.2] : [2.2, 9.5, 6.2], tgt = [cam.x, 0, cam.z + ahead], eye = [tgt[0] + off[0], off[1], tgt[2] + off[2]];
  const day = .5 + .5 * Math.cos(clock * 2 * Math.PI / 160), light = .55 + .45 * day, sky = [.62, .86, 1].map((v, i) => v * day + [.16, .2, .4][i] * (1 - day));
  r.begin(eye, tgt, sky, light, portrait ? .9 : .78);
  const zc = -pr;
  for (const [row, m] of lm) if (Math.abs(-row - zc) < 30) r.draw(m, M.I());
  for (const L of G.lanes.values()) {
    const z = -L.row; if (Math.abs(z - zc) > 30) continue;
    if (L.type === 'road') for (const it of L.items) { if (Math.abs(it.x) > SPAN + 2) continue; const c = it.kind === 'jeep' ? JEEP_COLORS[it.col % JEEP_COLORS.length] : CAR_COLORS[it.col % CAR_COLORS.length];
      r.draw(CUBE, M.chain(M.T(it.x, .01, z), M.S(it.len * .9, .01, .7)), [0, 0, 0], .18);
      r.draw(veh(it.kind, c), M.chain(M.T(it.x, Math.abs(Math.sin(clock * 9 + it.col)) * .02, z), M.Ry(L.dir < 0 ? Math.PI : 0))); }
    if (L.type === 'river') for (const it of L.items) { const bob = Math.sin(clock * 2 + it.x) * .03; r.draw(it.kind === 'lily' ? LILY : logM(it.len), M.T(it.x, bob, z)); }
    if (L.type === 'rail') { const T = L.train, warn = T.x !== null || T.t < 1.5, on = warn && Math.floor(clock * 6) % 2 === 0;
      r.draw(CUBE, M.chain(M.T(COLS + .97, 1.75, z + .36), M.S(.3, .3, .12)), on ? [1, .2, .15] : [.35, .1, .1]);
      if (T.x !== null) r.draw(TRAIN, M.chain(M.T(T.x, 0, z), M.Ry(L.dir < 0 ? Math.PI : 0))); }
    for (const c of L.coins) r.draw(COIN, M.chain(M.T(c, .55 + Math.sin(clock * 3 + c) * .08, z), M.Ry(clock * 3 + c)));
  }
  // player
  const ch = charM(S.char), face = p.face; let y = 0, sx = 1, sy = 1, extra = M.I(), pz = -pr, alpha = 1;
  if (p.hop) { const k = Math.min(1, p.hop.t / HOP); y = Math.sin(k * Math.PI) * .45; sy = 1 + Math.sin(k * Math.PI) * .18; sx = 1 - Math.sin(k * Math.PI) * .08; }
  else if (!p.dead) { sy = 1 + Math.sin(clock * 5) * .02; if (p.log || G.lane(p.row)?.type === 'river') y = Math.sin(clock * 2 + px) * .03; }
  if (p.dead) { const t = p.dead.t;
    if (p.dead.type === 'squash') { sy = .14; sx = 1.35; }
    if (p.dead.type === 'splash') { y = -t * 1.6; }
    if (p.dead.type === 'train') { y = t * 5; extra = M.Rz(t * 12); }
    if (p.dead.type === 'eagle') { const k = Math.min(1, t / .5); y = k > .99 ? (t - .5) * 6 : 0; pz = -pr - (k > .99 ? (t - .5) * 8 : 0); } }
  const pxx = p.dead ? deathAt.x : px;
  if (!p.dead || p.dead.type !== 'splash') r.draw(CUBE, M.chain(M.T(pxx, .02 + (G.lane(p.row)?.type === 'river' ? .16 : 0), -pr), M.S(.7 - y * .3, .01, .7 - y * .3)), [0, 0, 0], .22);
  if (!(p.dead && p.dead.type === 'splash' && p.dead.t > .4)) r.draw(ch, M.chain(M.T(pxx, y, pz), M.Ry(face), extra, M.S(sx, sy, sx)));
  // eagle
  if (p.dead && p.dead.type === 'eagle') { const t = p.dead.t, k = Math.min(1, t / .5), ez = k < 1 ? -pr - 14 * (1 - k) : pz, ey = k < 1 ? 7 * (1 - k) + 1.3 : y + 1.3;
    r.draw(EAGLE, M.chain(M.T(pxx, ey, ez), M.Ry(Math.PI), M.Rz(Math.sin(t * 20) * .15))); }
  else if (mode === 'play' && G.idle > 5.5 && !p.dead) { const k = (G.idle - 5.5) / 2.5; r.draw(CUBE, M.chain(M.T(pxx + Math.sin(clock * 3) * 1.5 * (1 - k), .03, -pr - 3 * (1 - k)), M.S(2.4, .01, 1.2)), [0, 0, 0], .15 + k * .2); }
  // particles
  for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.l -= dt; if (q.l <= 0) { parts.splice(i, 1); continue; } q.v[1] -= 9 * dt; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; if (q.p[1] < 0) { q.p[1] = 0; q.v[1] *= -.3; }
    r.draw(CUBE, M.chain(M.T(...q.p), M.S(q.s, q.s, q.s)), q.c); }
}
requestAnimationFrame(frame);

// ---------- screens ----------
const show = id => { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; mode = id === 'hud' ? 'play' : id === 'over' ? 'over' : 'menu'; $('#pad').hidden = !(id === 'hud' && (S.pad === 'on' || (S.pad === 'auto' && touch))); };
function hud() { $('#score').textContent = G.score; $('#coins').textContent = S.coins + G.coins; }
function start() { unlock(); G.reset(); earned = 0; parts.length = 0; cam.x = 0; cam.z = 0; paused = false; show('hud'); hud(); $('#best-hud').textContent = 'BEST ' + S.best; }
async function gameOver() {
  const sc = G.score, newBest = sc > S.best; S.coins += G.coins; if (newBest) S.best = sc; save();
  $('#o-score').textContent = sc; $('#o-best').textContent = S.best; $('#o-coins').textContent = '+' + G.coins; $('#o-new').hidden = !newBest;
  $('#o-title').textContent = newBest ? 'New best! 🎉' : ['Great try!', 'So close!', 'Nice hopping!', 'Try again!'][Math.floor(Math.random() * 4)];
  if (newBest && sc > 0) { sfx.best(); for (let i = 0; i < 4; i++) burst(G.px(), 1, -G.p.row, ['#ffd23f', '#ff6fa5', '#4dabf7', '#69db7c'][i], 14, 4, 6); }
  show('over'); $('#o-board').innerHTML = '<p class="dim">Loading scores…</p>';
  let data = null;
  if (S.name && sc > 0) data = await api('POST', {name: S.name, char: S.char, score: sc, coins: G.coins, secs: Math.round(G.time)});
  if (!data) data = await api('GET');
  $('#o-board').innerHTML = data ? board(data.today, 'Today', 5) : '<p class="dim">Scores are offline right now.</p>';
  if (!S.name) $('#o-board').insertAdjacentHTML('afterbegin', '<p class="dim">Type your name on the menu to join the score board!</p>');
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ico = id => `<img class="mini" src="${thumbs[id] || ''}" alt="">`;
function board(list, title, n = 10) {
  if (!list || !list.length) return `<h3>${title}</h3><p class="dim">No scores yet — be the first!</p>`;
  return `<h3>${title}</h3><ol class="board">${list.slice(0, n).map((e, i) => `<li class="${e.name === S.name ? 'me' : ''}"><b>${['🥇', '🥈', '🥉'][i] || i + 1}</b>${ico(e.char)}<span>${esc(e.name)}</span><em>${e.score}</em></li>`).join('')}</ol>`;
}
async function api(method, body) {
  try { const res = await fetch(API + (method === 'GET' ? '?top=1' : ''), method === 'GET' ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); if (!res.ok) return null; return await res.json(); } catch { return null; }
}

// character thumbnails (rendered once with a small second canvas)
const thumbs = {};
try {
  const tc = document.createElement('canvas'); tc.width = tc.height = 128; tc.style.width = tc.style.height = '128px';
  const tr = new R(tc, true); tr.resize = () => {}; tr.clearA = 0;
  for (const c of CHARS) { const m = tr.mesh(charModel(c.id)); tr.begin([1.6, 1.9, 2.6], [0, .5, 0], [1, 1, 1], 1.05, .6); tr.draw(m, M.Ry(-.5)); thumbs[c.id] = tc.toDataURL(); }
} catch {}

function shop() {
  $('#s-coins').textContent = S.coins;
  $('#chars').innerHTML = CHARS.map(c => { const own = S.owned.includes(c.id), sel = S.char === c.id;
    return `<button class="char ${sel ? 'sel' : ''} ${own ? '' : 'locked'}" data-id="${c.id}"><img src="${thumbs[c.id] || ''}" alt=""><b>${c.name}</b><small>${sel ? '✔ Playing' : own ? 'Tap to play' : '🪙 ' + c.price}</small></button>`; }).join('');
}
$('#chars').onclick = e => { const b = e.target.closest('.char'); if (!b) return; const c = CHARS.find(x => x.id === b.dataset.id);
  if (S.owned.includes(c.id)) { S.char = c.id; sfx.click(); }
  else if (S.coins >= c.price) { S.coins -= c.price; S.owned.push(c.id); S.char = c.id; sfx.buy(); toast(`You got ${c.name}! 🎉`); }
  else { sfx.bump(); toast(`You need ${c.price - S.coins} more coins 🪙`); }
  save(); shop(); menuInfo(); };
async function scores() { show('scores'); $('#sc-body').innerHTML = '<p class="dim">Loading…</p>'; const d = await api('GET'); $('#sc-body').innerHTML = d ? `<div class="two">${board(d.today, '☀️ Today')}${board(d.all, '🏆 All time')}</div>` : '<p class="dim">Scores are offline right now.</p>'; }
function menuInfo() { $('#m-best').textContent = S.best; $('#m-coins').textContent = S.coins; $('#m-char').src = thumbs[S.char] || ''; $('#m-name').value = S.name; }
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 2200); };

const NAMES1 = ['Happy', 'Speedy', 'Brave', 'Sunny', 'Bouncy', 'Lucky', 'Super', 'Tiny', 'Jolly', 'Mighty'], NAMES2 = ['Chick', 'Mango', 'Hopper', 'Kalabaw', 'Turon', 'Bibingka', 'Frog', 'Jeepney', 'Star', 'Dragon'];
$('#m-gen').onclick = () => { $('#m-name').value = NAMES1[Math.floor(Math.random() * 10)] + ' ' + NAMES2[Math.floor(Math.random() * 10)]; $('#m-name').oninput(); sfx.click(); };
$('#m-name').oninput = () => { S.name = $('#m-name').value.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 16).trim(); save(); };
$('#b-play').onclick = start; $('#o-again').onclick = start;
$('#b-chars').onclick = () => { sfx.click(); shop(); show('shop'); };
$('#b-scores').onclick = () => { sfx.click(); scores(); };
$('#b-set').onclick = () => { sfx.click(); setUI(); show('settings'); };
for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => { sfx.click(); menuInfo(); show('menu'); };
$('#o-menu').onclick = () => { menuInfo(); show('menu'); };
$('#o-scores').onclick = scores;
$('#b-pause').onclick = e => { e.stopPropagation(); paused = !paused; $('#paused').hidden = !paused; };
$('#paused').onclick = e => { e.stopPropagation(); paused = false; $('#paused').hidden = true; };
$('#tap').onclick = () => { unlock(); $('#tap').hidden = true; menuInfo(); show('menu'); };
function setUI() { $('#st-sound').textContent = S.sound ? '🔊 On' : '🔇 Off'; $('#st-pad').textContent = {auto: 'Auto', on: 'Always', off: 'Off'}[S.pad]; $('#st-q').textContent = S.quality === 'low' ? 'Fast' : 'Pretty'; }
$('#st-sound').onclick = () => { S.sound = !S.sound; setOn(S.sound); save(); setUI(); sfx.click(); };
$('#st-pad').onclick = () => { S.pad = {auto: 'on', on: 'off', off: 'auto'}[S.pad]; save(); setUI(); sfx.click(); };
$('#st-q').onclick = () => { S.quality = S.quality === 'low' ? 'high' : 'low'; r.scale = S.quality === 'low' ? .6 : 1; save(); setUI(); sfx.click(); };
setOn(S.sound);

// ---------- input ----------
const go = (dx, dr) => { if (mode === 'play' && !paused) G.move(dx, dr); };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (mode === 'over' && (k === ' ' || k === 'enter') && G.over) { e.preventDefault(); return start(); }
  if (k === 'p' || k === 'escape') { if (mode === 'play') $('#b-pause').click(); return; }
  const m = {arrowup: [0, 1], w: [0, 1], ' ': [0, 1], arrowdown: [0, -1], s: [0, -1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0]}[k];
  if (m && mode === 'play' && e.target.tagName !== 'INPUT') { e.preventDefault(); if (!e.repeat) go(...m); }
});
const area = $('#hud'); let sw = null;
area.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; sw = {x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId}; });
area.addEventListener('pointerup', e => { if (!sw || e.pointerId !== sw.id) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y, d = Math.hypot(dx, dy); sw = null;
  if (d < 24) return go(0, 1); if (Math.abs(dx) > Math.abs(dy)) go(dx > 0 ? 1 : -1, 0); else go(0, dy < 0 ? 1 : -1); });
area.addEventListener('touchmove', e => e.preventDefault(), {passive: false});
for (const b of document.querySelectorAll('#pad button')) b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const [dx, dr] = b.dataset.m.split(',').map(Number); go(dx, dr); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') { paused = true; $('#paused').hidden = false; } });
$('#tap').hidden = false;
