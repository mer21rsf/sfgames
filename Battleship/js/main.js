// main.js — boot, menus, game flow (state machine), HUD. Talks to a "session"
// (LocalSession for vs-computer, NetSession for LAN) and to one of three renderers.
import { SHIPS, SHIP_SIZE, SIZE, canPlace, randomFleet, shipCells, statsFor } from './game.js';
import { LocalSession } from './session.js';
import { NetApi, NetSession } from './net.js';
import { Input } from './input.js';
import { audio } from './audio.js';
import { t, setLang, applyI18n, LANGS } from './i18n.js';
import { drawQr } from './qr.js';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AVATARS = ['🐙', '🦈', '🐢', '🐬', '🦀', '🐳', '🦭', '🐧', '🦜', '🐠', '🦑', '🐸'];
const COLORS = ['#2e86de', '#e74c3c', '#27ae60', '#f39c12', '#8e44ad', '#e84393', '#00b894', '#16a3b8'];
const LEVELS = ['easy', 'normal', 'hard', 'champion'];
const NAME_A = ['Captain', 'Admiral', 'Skipper', 'Commander', 'Sailor', 'Pilot'];
const NAME_B = ['Bubbles', 'Wave', 'Coral', 'Splash', 'Thunder', 'Starfish', 'Anchor', 'Pickle', 'Rocket', 'Sunny', 'Mango', 'Turbo', 'Pancake', 'Lightning'];

// ---------------- settings + profile (localStorage) ----------------
const load = (k, def) => { try { return { ...def, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...def }; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const randomName = () => NAME_A[Math.floor(Math.random() * NAME_A.length)] + ' ' + NAME_B[Math.floor(Math.random() * NAME_B.length)];

const S = load('bs_settings', { style: '3d', quality: 'auto', sfx: 0.8, music: 0.3, lang: 'en', hand: 'right', breakMin: 0, server: '', level: 'normal', seenHowTo: false, seenPlace: false });
const profile = load('bs_profile', { name: randomName(), avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: COLORS[0] });
const saveSettings = () => save('bs_settings', S);
const saveProfile = () => save('bs_profile', profile);

const app = {
  renderer: null, style: null, quality: null,
  session: null, view: null, round: -1, mode: null,
  displayedSeq: 0, queuedSeq: 0, queue: [], busy: false, firing: false,
  placing: { fleet: [], selected: 'carrier', dir: 'H', ghost: null, drag: false, last: null },
  aim: null, cursor: { r: 4, c: 4 }, viewBoard: 'own',
  screen: 'splash', history: [], resultsShown: false, lastMine: false,
  sessionStart: Date.now(), pendingJoin: null, serverAddr: null, lastDowngrade: 0, hintTimer: 0,
};

// ---------------- renderer management ----------------
function autoQuality() {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  const cores = navigator.hardwareConcurrency || 4;
  if (mobile) return cores >= 8 ? 'medium' : 'low';
  return cores >= 8 ? 'high' : 'medium';
}

async function loadRendererClass(style) {
  if (style === '2d') return (await import('./renderer2d.js')).Renderer2D;
  if (style === 'voxel') return (await import('./rendererVoxel.js')).RendererVoxel;
  return (await import('./renderer3d.js')).Renderer3D;
}

async function createRenderer(style = S.style, quality = null) {
  if (app.renderer) { app.renderer.dispose(); app.renderer = null; }
  quality = quality || (S.quality === 'auto' ? autoQuality() : S.quality);
  let R, r;
  try {
    R = await loadRendererClass(style);
    r = new R($('stage'), { quality });
    r.init();
  } catch (e) {
    console.warn('[Battleship] 3D unavailable, using 2D:', e);
    if (r && r.dispose) try { r.dispose(); } catch { /* ignore */ }
    $('threeWarn').classList.remove('hidden');
    style = '2d';
    R = await loadRendererClass('2d');
    r = new R($('stage'), { quality });
    r.init();
  }
  r.hooks = hooks;
  r.setLabels({ own: t('yourFleet'), enemy: t('enemyWaters') });
  app.renderer = r; app.style = style; app.quality = quality;
  refreshRenderer();
}

/** Shots up to what has already been animated, so a resync never spoils an animation. */
function displayedView() {
  const v = app.view;
  return { ...v, shots: (v.shots || []).filter(s => s.seq <= app.displayedSeq) };
}

function refreshRenderer() {
  const r = app.renderer;
  if (!r) return;
  const v = app.view;
  if (!v || app.screen !== 'game' || !v.opp) { r.setAim(null); r.setDemo(true); return; }
  r.setColors({ own: v.me.color, enemy: v.opp.color });
  if (v.status === 'placing' && !v.me.placed) {
    r.sync({ ...v, me: { ...v.me, fleet: null }, shots: [] });
    r.setPlacement(app.placing.fleet, app.placing.ghost);
  } else {
    r.sync(displayedView());
  }
  r.focus(app.viewBoard);
  showAim();
  updateInsets();
}

function setFocus(board) {
  app.viewBoard = board;
  app.renderer?.focus(board);
  drawMini();
}

// ---------------- sound + toast hooks from the renderer ----------------
const hooks = {
  onFire() { audio.cannon(); },
  onLaunch(dur) { audio.launch(); audio.whistle(dur); },
  onImpact(hit, big) {
    if (hit) { audio.boom(big); toast(t('hit') + ' 💥', 'hit'); vibrate(big ? [80, 40, 120] : 70); }
    else { audio.splash(); toast(t('miss') + ' 💦', 'miss'); }
  },
  onSunk(ship, board) {
    audio.sunk();
    toast((board === 'enemy' ? t('youSank', { ship: t(ship.type) }) : t('theySank', { ship: t(ship.type) })) + (board === 'enemy' ? ' 🎉' : ' 😢'), 'sunk small');
  },
};

function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch { /* ignore */ } }

let toastTimer = 0;
function toast(text, cls = '') {
  const el = $('toast');
  el.className = 'toast';
  void el.offsetWidth;
  el.textContent = text;
  el.className = 'toast show ' + cls;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 1600);
}

let msgTimer = 0;
function message(text, err = false, ms = 3800) {
  const el = $('msg');
  el.textContent = text;
  el.className = 'msg' + (err ? ' err' : '');
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => el.classList.add('hidden'), ms);
}
const errorText = e => t('err_' + (e && e.code ? e.code : 'server'));

function hint(key) {
  $('hintText').textContent = t(key);
  $('hint').classList.remove('hidden');
  clearTimeout(app.hintTimer);
  app.hintTimer = setTimeout(hideHint, 6500);
}
function hideHint() { $('hint').classList.add('hidden'); }

// ---------------- screens ----------------
function show(id, push = true) {
  if (push && app.screen && app.screen !== id && !['game', 'splash'].includes(app.screen)) app.history.push(app.screen);
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  app.screen = id;
  if (id !== 'game') { hideHint(); app.renderer?.setAim(null); app.renderer?.setDemo(true); app.renderer?.setInsets?.(0, 0); }
  if (id === 'menu') { app.history = []; updateRejoinButton(); }
}
function goBack() { show(app.history.pop() || 'menu', false); }
const openModal = id => $(id).classList.remove('hidden');
const closeModal = id => $(id).classList.add('hidden');

function confirmBox(text) {
  return new Promise(res => {
    $('confirmText').textContent = text;
    openModal('confirm');
    const done = v => { closeModal('confirm'); $('btnYes').onclick = $('btnNo').onclick = null; audio.click(); res(v); };
    $('btnYes').onclick = () => done(true);
    $('btnNo').onclick = () => done(false);
  });
}

// ---------------- captain setup ----------------
function buildSetup(showLevel) {
  $('nameInput').value = profile.name;
  const ap = $('avatarPick'); ap.innerHTML = '';
  AVATARS.forEach(a => {
    const b = document.createElement('button');
    b.textContent = a; b.className = a === profile.avatar ? 'sel' : '';
    b.onclick = () => { profile.avatar = a; audio.select(); buildSetup(showLevel); };
    ap.appendChild(b);
  });
  const cp = $('colorPick'); cp.innerHTML = '';
  COLORS.forEach(c => {
    const b = document.createElement('button');
    b.style.background = c; b.className = c === profile.color ? 'sel' : ''; b.setAttribute('aria-label', c);
    b.onclick = () => { profile.color = c; audio.select(); buildSetup(showLevel); };
    cp.appendChild(b);
  });
  $('levelBox').classList.toggle('hidden', !showLevel);
  const lp = $('levelPick'); lp.innerHTML = '';
  LEVELS.forEach((l, i) => {
    const b = document.createElement('button');
    b.textContent = ['🐣', '🙂', '😎', '👑'][i] + ' ' + t(l);
    b.className = l === S.level ? 'sel' : '';
    b.onclick = () => { S.level = l; saveSettings(); audio.select(); buildSetup(showLevel); };
    lp.appendChild(b);
  });
}

function openSetup(mode) {
  app.mode = mode;
  buildSetup(mode === 'solo');
  show('setup');
}

function readProfile() {
  const n = $('nameInput').value.replace(/[<>"'`\\]/g, '').trim().slice(0, 16);
  profile.name = n || randomName();
  saveProfile();
  return { name: profile.name, avatar: profile.avatar, color: profile.color };
}

// ---------------- sessions ----------------
function attach(session) {
  if (app.session) app.session.leave();
  app.session = session;
  app.view = null; app.round = -1;
  app.queue = []; app.busy = false; app.firing = false;
  app.displayedSeq = 0; app.queuedSeq = 0;
  app.resultsShown = false;
  closeModal('results');
  session.onUpdate = onView;
  session.onStatus = s => $('netStatus').classList.toggle('hidden', s !== 'reconnecting');
  session.onClosed = () => { message(t('roomClosed'), true); clearRejoin(); leaveToMenu(false); };
  session.start();
}

function startLocal(practice) {
  const level = practice ? 'easy' : S.level;
  attach(new LocalSession({ me: readProfile(), level, practice }));
}

const api = () => new NetApi(S.server);

async function hostRoom() {
  message(t('creating'), false, 1500);
  try {
    const res = await api().create(profile);
    saveRejoin(res.code, res.token);
    attach(new NetSession(api(), res));
  } catch (e) { message(errorText(e), true); }
}

async function joinRoom(code) {
  code = (code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { message(t('err_bad_code'), true); audio.error(); return; }
  message(t('joining'), false, 1500);
  try {
    const res = await api().join(code, profile);
    saveRejoin(res.code, res.token);
    attach(new NetSession(api(), res));
  } catch (e) { message(errorText(e), true); audio.error(); }
}

function saveRejoin(code, token) { save('bs_rejoin', { code, token, at: Date.now() }); }
function clearRejoin() { try { localStorage.removeItem('bs_rejoin'); } catch { /* ignore */ } }
function getRejoin() { const r = load('bs_rejoin', {}); return r.code && Date.now() - (r.at || 0) < 6 * 3600e3 ? r : null; }
function updateRejoinButton() {
  const r = getRejoin();
  $('btnRejoin').classList.toggle('hidden', !r);
  if (r) $('rejoinText').textContent = t('rejoin', { code: r.code });
}

async function rejoin() {
  const r = getRejoin();
  if (!r) return;
  try {
    await api().call('state.php', { code: r.code, token: r.token });
    attach(new NetSession(api(), r));
  } catch (e) {
    if (e.code === 'not_in_room') return joinRoom(r.code);
    clearRejoin(); updateRejoinButton();
    message(errorText(e), true);
  }
}

async function leaveToMenu(ask = true) {
  if (ask && app.view && app.view.status !== 'over' && app.view.status !== 'lobby') {
    if (!(await confirmBox(t('quitConfirm')))) return;
  }
  const s = app.session;
  app.session = null; app.view = null;
  if (s) { s.leave(); if (s.kind === 'net') clearRejoin(); }
  ['pause', 'results', 'settings', 'howto'].forEach(closeModal);
  $('netStatus').classList.add('hidden');
  show('menu');
}

// ---------------- main view handler ----------------
function onView(view) {
  if (app.session == null) return;
  const prev = app.view;
  const newRound = view.round !== app.round;
  app.view = view;

  if (view.status === 'lobby' || !view.opp) { showLobby(view); return; }

  if (newRound) {
    app.round = view.round;
    app.displayedSeq = view.seq; app.queuedSeq = view.seq; app.queue = [];
    app.resultsShown = false;
    app.aim = null; app.firing = false;
    app.placing = { fleet: [], selected: 'carrier', dir: 'H', ghost: null, drag: false, last: null };
    closeModal('results');
    $('resWaiting').classList.add('hidden');
    if (app.screen !== 'game') show('game');
    setFocus('own');
    refreshRenderer();
  } else if (app.screen !== 'game') {
    show('game');
    refreshRenderer();
  }

  if (prev && !newRound && !prev.me.placed && view.me.placed) refreshRenderer();
  if (prev && prev.status === 'placing' && view.status === 'playing') {
    hideHint();
    setTimeout(() => toast(view.myTurn ? t('youStart') : t('theyStart', { name: view.opp.name }), 'small'), 300);
    setFocus(view.myTurn ? 'enemy' : 'own');
  }

  for (const s of view.shots) if (s.seq > app.queuedSeq) { app.queue.push(s); app.queuedSeq = s.seq; }
  setupControls();
  updateHud();
  processQueue();
  if (!app.busy && view.status === 'over') showResultsSoon();
}

async function processQueue() {
  if (app.busy || !app.queue.length) return;
  app.busy = true;
  app.aim = null;
  showAim();
  updateHud();
  while (app.queue.length) {
    const shot = app.queue.shift();
    const board = shot.by === 'me' ? 'enemy' : 'own';
    if (app.viewBoard !== board) { setFocus(board); await sleep(app.renderer.isWide() ? 120 : 520); }
    try { await app.renderer.playShot(shot); } catch (e) { console.error(e); }
    if (!app.session) { app.busy = false; return; }
    app.displayedSeq = shot.seq;
    updateHud();
    if (app.view.practice && shot.by === 'me') hint(shot.sunk ? 'hintSunk' : shot.hit ? 'hintHit' : 'hintMiss');
  }
  app.busy = false;
  afterQueue();
}

function afterQueue() {
  const v = app.view;
  if (!v) return;
  if (v.status === 'over') { showResultsSoon(); return; }
  if (v.status === 'playing') {
    setFocus(v.myTurn ? 'enemy' : 'own');
    if (v.myTurn && !app.lastMine) {
      audio.turn();
      if (v.practice && !v.shots.some(s => s.by === 'me')) hint('hintFirst');
    }
    app.lastMine = v.myTurn;
  }
  updateHud();
  app.session?.animationsDone();
}

// ---------------- placement ----------------
function setupControls() {
  const v = app.view;
  const placing = v.status === 'placing' && !v.me.placed;
  const wasHidden = $('dock').classList.contains('hidden');
  $('dock').classList.toggle('hidden', !placing);
  $('battle').classList.toggle('hidden', v.status !== 'playing' && v.status !== 'over');
  if (placing) {
    if (wasHidden) renderDock();
    if (!app.placing.shownHint && (v.practice || !S.seenPlace)) {
      app.placing.shownHint = true; S.seenPlace = true; saveSettings();
      hint('hintPlace');
    }
  }
}

function renderDock() {
  const p = app.placing;
  const box = $('dockShips');
  box.innerHTML = '';
  SHIPS.forEach((def, i) => {
    const b = document.createElement('button');
    const placed = p.fleet.some(s => s.type === def.type);
    b.className = 'shipbtn' + (p.selected === def.type ? ' sel' : '') + (placed ? ' done' : '');
    b.innerHTML = `<span>${def.icon} ${t(def.type)}</span><span class="cells">${'<i></i>'.repeat(def.size)}</span>`;
    b.title = `${i + 1}`;
    b.onclick = () => selectShip(def.type);
    box.appendChild(b);
  });
  $('btnReady').disabled = p.fleet.length !== SHIPS.length;
}

function selectShip(type) {
  const p = app.placing;
  const existing = p.fleet.find(s => s.type === type);
  if (existing) { p.fleet = p.fleet.filter(s => s.type !== type); p.dir = existing.dir; }
  p.selected = p.selected === type && !existing ? null : type;
  audio.select();
  p.ghost = p.selected ? ghostAt(app.cursor.r, app.cursor.c) : null;
  updatePlacement();
}

function nextUnplaced() {
  const d = SHIPS.find(s => !app.placing.fleet.some(f => f.type === s.type));
  return d ? d.type : null;
}

function ghostAt(r, c) {
  const p = app.placing;
  if (!p.selected) return null;
  const n = SHIP_SIZE[p.selected];
  const half = Math.floor((n - 1) / 2);
  const clamp = v => Math.max(0, Math.min(SIZE - n, v));
  const ship = p.dir === 'H' ? { type: p.selected, r, c: clamp(c - half), dir: 'H' } : { type: p.selected, r: clamp(r - half), c, dir: 'V' };
  return { ...ship, valid: canPlace(ship, p.fleet) };
}

function updatePlacement() {
  renderDock();
  app.renderer?.setPlacement(app.placing.fleet, app.placing.ghost);
  if (app.placing.fleet.length === SHIPS.length && app.view?.practice) hint('hintReady');
}

function placeGhost() {
  const p = app.placing;
  if (!p.ghost) return false;
  if (!p.ghost.valid) { audio.error(); toast(t('cantPlace'), 'small'); return false; }
  const { valid, ...ship } = p.ghost;
  void valid;
  p.fleet = p.fleet.filter(s => s.type !== ship.type).concat([ship]);
  p.last = ship.type;
  p.selected = nextUnplaced();
  p.ghost = null;
  audio.place();
  vibrate(25);
  updatePlacement();
  return true;
}

function rotate() {
  const p = app.placing;
  audio.rotate();
  if (p.selected) {
    p.dir = p.dir === 'H' ? 'V' : 'H';
    if (p.ghost) p.ghost = ghostAt(p.ghost.dir === 'H' ? p.ghost.r : p.ghost.r + Math.floor((SHIP_SIZE[p.ghost.type] - 1) / 2), p.ghost.dir === 'H' ? p.ghost.c + Math.floor((SHIP_SIZE[p.ghost.type] - 1) / 2) : p.ghost.c);
    updatePlacement();
    return;
  }
  // nothing selected → turn the last placed ship around its middle, if it fits
  const s = p.fleet.find(f => f.type === p.last);
  if (!s) return;
  const n = SHIP_SIZE[s.type], h = Math.floor((n - 1) / 2);
  const mid = s.dir === 'H' ? [s.r, s.c + h] : [s.r + h, s.c];
  const others = p.fleet.filter(f => f !== s);
  const cand = s.dir === 'H' ? { ...s, dir: 'V', r: Math.max(0, Math.min(SIZE - n, mid[0] - h)), c: mid[1] } : { ...s, dir: 'H', c: Math.max(0, Math.min(SIZE - n, mid[1] - h)), r: mid[0] };
  if (canPlace(cand, others)) { p.fleet = others.concat([cand]); updatePlacement(); } else audio.error();
}

async function ready() {
  if (app.placing.fleet.length !== SHIPS.length) return;
  $('btnReady').disabled = true;
  audio.click();
  hideHint();
  app.renderer?.hideGhost();
  const ok = await app.session.place(app.placing.fleet.map(s => ({ type: s.type, r: s.r, c: s.c, dir: s.dir })));
  if (!ok) { $('btnReady').disabled = false; message(t('err_server'), true); }
}

// ---------------- battle input ----------------
function shotAt(r, c) { return app.view.shots.some(s => s.by === 'me' && s.r === r && s.c === c); }
function canFireNow() { const v = app.view; return v && v.status === 'playing' && v.myTurn && !app.busy && !app.firing && app.queue.length === 0; }

function showAim() {
  const r = app.renderer;
  if (!r) return;
  if (app.aim && app.screen === 'game' && canFireNow()) r.setAim('enemy', app.aim.r, app.aim.c, app.aim.locked);
  else r.setAim(null);
  $('btnFire').disabled = !(app.aim && app.aim.locked && canFireNow());
}

async function fire(r, c) {
  if (!canFireNow()) return;
  if (shotAt(r, c)) { audio.error(); toast(t('alreadyShot'), 'small'); return; }
  app.firing = true;
  app.aim = null;
  showAim();
  hideHint();
  const ok = await app.session.fire(r, c);
  app.firing = false;
  if (!ok) { message(t('err_offline'), true); }
  updateHud();
  showAim();
}

function aimAt(r, c, locked) {
  if (!canFireNow()) return;
  const changed = !app.aim || app.aim.r !== r || app.aim.c !== c;
  app.aim = { r, c, locked };
  if (changed && locked) audio.aim();
  showAim();
}

function onPointer(kind, x, y, type, moved) {
  const v = app.view;
  if (app.screen !== 'game' || !v || !app.renderer) return;
  const p = app.renderer.pick(x, y);
  if (v.status === 'placing' && !v.me.placed) {
    const P = app.placing;
    if (kind === 'down') {
      if (!p || p.board !== 'own') return;
      app.cursor = { r: p.r, c: p.c };
      if (!P.selected) {
        const s = P.fleet.find(f => shipCells(f).some(([a, b]) => a === p.r && b === p.c));
        if (s) { P.fleet = P.fleet.filter(f => f !== s); P.selected = s.type; P.dir = s.dir; audio.select(); }
      }
      if (P.selected) { P.drag = true; P.ghost = ghostAt(p.r, p.c); updatePlacement(); }
    } else if (kind === 'drag' || kind === 'hover') {
      if (!P.selected || (kind === 'drag' && !P.drag)) return;
      if (p && p.board === 'own') { app.cursor = { r: p.r, c: p.c }; P.ghost = ghostAt(p.r, p.c); }
      else if (kind === 'hover') P.ghost = null;
      app.renderer.setPlacement(P.fleet, P.ghost);
    } else if (kind === 'up') {
      if (!P.drag) return;
      P.drag = false;
      if (p && p.board === 'own' && P.ghost) placeGhost();
      else { P.ghost = null; updatePlacement(); }
    } else if (kind === 'leave') {
      P.ghost = null; app.renderer.setPlacement(P.fleet, null);
    }
    return;
  }
  if (v.status !== 'playing') return;
  if (kind === 'hover') {
    if (p && p.board === 'enemy' && canFireNow() && !shotAt(p.r, p.c)) aimAt(p.r, p.c, false);
    else if (app.aim && !app.aim.locked) { app.aim = null; showAim(); }
  } else if (kind === 'tap') {
    if (!p) return;
    if (p.board === 'own' && v.myTurn && !app.renderer.isWide()) { setFocus('enemy'); return; }
    if (p.board !== 'enemy' || !canFireNow()) return;
    if (shotAt(p.r, p.c)) { audio.error(); toast(t('alreadyShot'), 'small'); return; }
    if (type === 'mouse' || (app.aim && app.aim.locked && app.aim.r === p.r && app.aim.c === p.c)) fire(p.r, p.c);
    else aimAt(p.r, p.c, true);
  }
}

function onKey(k) {
  if (k === 'menu') { if (app.screen === 'game') togglePause(); return; }
  const v = app.view;
  if (app.screen !== 'game' || !v) return;
  const move = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[k];
  if (v.status === 'placing' && !v.me.placed) {
    const P = app.placing;
    if (move) {
      app.cursor = { r: Math.max(0, Math.min(9, app.cursor.r + move[0])), c: Math.max(0, Math.min(9, app.cursor.c + move[1])) };
      if (!P.selected) P.selected = nextUnplaced();
      P.ghost = ghostAt(app.cursor.r, app.cursor.c);
      updatePlacement();
    } else if (k === 'rotate') rotate();
    else if (k === 'fire') { if (P.ghost) placeGhost(); else if (P.fleet.length === SHIPS.length) ready(); }
    else if (k.startsWith('ship')) selectShip(SHIPS[+k.slice(4) - 1].type);
    return;
  }
  if (k === 'view') { toggleView(); return; }
  if (v.status !== 'playing' || !canFireNow()) return;
  if (move) {
    const a = app.aim || { ...app.cursor };
    const r = Math.max(0, Math.min(9, a.r + move[0])), c = Math.max(0, Math.min(9, a.c + move[1]));
    app.cursor = { r, c };
    setFocus('enemy');
    aimAt(r, c, true);
  } else if (k === 'fire') {
    if (app.aim) fire(app.aim.r, app.aim.c);
    else aimAt(app.cursor.r, app.cursor.c, true);
  }
}

function toggleView() {
  audio.click();
  setFocus(app.viewBoard === 'own' ? 'enemy' : 'own');
}

// ---------------- HUD ----------------
function sunkTypes(by) {
  return new Set((app.view?.shots || []).filter(s => s.by === by && s.sunk && s.seq <= app.displayedSeq).map(s => s.sunk.type));
}

function chipHtml(p, sunk, tag) {
  const pips = SHIPS.map(s => `<i class="pip${sunk.has(s.type) ? ' dead' : ''}" style="width:${s.size * 6}px"></i>`).join('');
  const esc = String(p.name).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  return `<div class="av" style="border-color:${p.color}">${p.avatar}</div><div class="info"><div class="nm">${esc}</div><div class="pips">${pips}</div>${tag ? `<div class="tag">${tag}</div>` : ''}</div>`;
}

function updateHud() {
  const v = app.view;
  if (!v || !v.opp || app.screen !== 'game') return;
  const mySunk = sunkTypes('opp'), oppSunk = sunkTypes('me');
  let oppTag = '';
  if (v.opp.idle) oppTag = '🤖 ' + t('computerHelping');
  else if (v.opp.connected === false) oppTag = '📴';
  else if (v.practice) oppTag = '🎓 ' + t('practiceMode');
  $('chipMe').innerHTML = chipHtml(v.me, mySunk, '');
  $('chipOpp').innerHTML = chipHtml(v.opp, oppSunk, oppTag);
  const playing = v.status === 'playing';
  const mine = playing && v.myTurn && !app.busy && !app.queue.length;
  $('chipMe').classList.toggle('turn', mine);
  $('chipOpp').classList.toggle('turn', playing && !v.myTurn && !app.busy);
  const banner = $('banner');
  let text = '';
  if (v.status === 'placing') text = v.me.placed ? t('waitingOpp', { name: v.opp.name }) : t('placeShips');
  else if (playing) text = app.busy || app.queue.length ? '🚀 …' : (v.myTurn ? t(matchMedia('(pointer: coarse)').matches ? 'yourTurnTouch' : 'yourTurn') : t('oppTurn', { name: v.opp.name }));
  else if (v.status === 'over') text = v.winner === 'me' ? '🏆 ' + t('victory') : '🌈 ' + t('greatTry');
  banner.textContent = text;
  banner.classList.toggle('mine', mine);
  const wide = app.renderer?.isWide();
  $('mini').classList.toggle('hidden', !!wide);
  $('btnView').classList.toggle('hidden', !!wide);
  showAim();
  drawMini();
  updateInsets();
}

/** Tell the renderer how much of the screen the HUD covers, so the board is never hidden behind it. */
function updateInsets() {
  const r = app.renderer;
  if (!r || !r.setInsets) return;
  if (app.screen !== 'game') { r.setInsets(0, 0); return; }
  const top = $('game').querySelector('.hud-top').getBoundingClientRect().bottom;
  const hb = $('game').querySelector('.hud-bottom').getBoundingClientRect();
  const bottom = hb.height ? window.innerHeight - hb.top : 0;
  r.setInsets(top + 4, bottom + 4);
  $('hint').style.bottom = (bottom + 12) + 'px';
}

/** Mini-map of the board that is NOT on screen. */
function drawMini() {
  const cv = $('mini'), v = app.view;
  if (!v || !v.opp || cv.classList.contains('hidden')) return;
  const board = app.viewBoard === 'own' ? 'enemy' : 'own';
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = 112;
  if (cv.width !== W * dpr) { cv.width = cv.height = W * dpr; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pad = 6, cs = (W - pad * 2) / SIZE;
  g.fillStyle = board === 'own' ? '#cfe8ff' : '#ffe0ea';
  g.fillRect(0, 0, W, W);
  g.strokeStyle = 'rgba(16,36,62,0.25)'; g.lineWidth = 1;
  for (let i = 0; i <= SIZE; i++) {
    g.beginPath(); g.moveTo(pad + i * cs, pad); g.lineTo(pad + i * cs, W - pad); g.stroke();
    g.beginPath(); g.moveTo(pad, pad + i * cs); g.lineTo(W - pad, pad + i * cs); g.stroke();
  }
  const shots = v.shots.filter(s => s.seq <= app.displayedSeq && s.by === (board === 'own' ? 'opp' : 'me'));
  const fill = (r, c, col, inset = 1) => { g.fillStyle = col; g.fillRect(pad + c * cs + inset, pad + r * cs + inset, cs - inset * 2, cs - inset * 2); };
  if (board === 'own' && v.me.fleet) for (const s of v.me.fleet) for (const [r, c] of shipCells(s)) fill(r, c, '#6d84a0');
  if (board === 'enemy') for (const s of shots) if (s.sunk) for (const [r, c] of shipCells(s.sunk)) fill(r, c, '#7c6390');
  for (const s of shots) {
    if (s.hit) fill(s.r, s.c, '#ff3b3b', 2);
    else { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(pad + (s.c + 0.5) * cs, pad + (s.r + 0.5) * cs, cs * 0.28, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#1f6fd6'; g.stroke(); }
  }
  g.font = `900 11px ${getComputedStyle(document.body).fontFamily}`;
  g.fillStyle = '#10243e';
  g.fillText(board === 'own' ? '🚢' : '🎯', 2, 11);
}

// ---------------- results ----------------
let resultsTimer = 0;
function showResultsSoon() {
  if (app.resultsShown) return;
  clearTimeout(resultsTimer);
  resultsTimer = setTimeout(showResults, 1100);
}

function showResults() {
  const v = app.view;
  if (!v || v.status !== 'over' || app.resultsShown || app.busy) return;
  app.resultsShown = true;
  const win = v.winner === 'me';
  const st = statsFor(v, 'me');
  $('resEmoji').textContent = win ? '🏆' : '🌈';
  $('resTitle').textContent = win ? t('victory') : t('greatTry');
  const stars = win ? st.stars : Math.max(1, st.stars - 1);
  $('resStars').innerHTML = [0, 1, 2].map(i => `<span class="${i < stars ? '' : 'off'}" style="animation-delay:${0.3 + i * 0.25}s">⭐</span>`).join('');
  $('resStats').innerHTML = `<div>${t('shots')}<b>${st.shots}</b></div><div>${t('hits')}<b>${st.hits}</b></div><div>${t('accuracy')}<b>${Math.round(st.acc * 100)}%</b></div>`;
  $('resWaiting').classList.add('hidden');
  $('btnAgain').disabled = false;
  openModal('results');
  if (win) { audio.win(); confetti(); app.renderer?.celebrate(true); } else audio.lose();
}

async function playAgain() {
  audio.click();
  if (!app.session) return;
  if (app.session.kind === 'net') {
    $('btnAgain').disabled = true;
    $('resWaiting').textContent = t('waitingRematch', { name: app.view.opp.name });
    $('resWaiting').classList.remove('hidden');
  }
  await app.session.rematch();
}

// ---------------- lobby ----------------
async function showLobby(view) {
  if (app.screen !== 'lobby') show('lobby');
  $('lobbyCode').textContent = view.code;
  const host = location.hostname;
  const local = /^(localhost|127\.|::1|\[::1\])/.test(host) || host === '';
  let base = location.href.split('#')[0].split('?')[0];
  if (S.server) {
    const s = /^https?:\/\//i.test(S.server) ? S.server : 'http://' + S.server;
    base = new URL('Battleship.html', s.endsWith('/') ? s : s + '/').href;
  } else if (local) {
    if (app.serverAddr == null) {
      try { const info = await api().info(); app.serverAddr = info.serverAddr || ''; app.serverPort = info.port; } catch { app.serverAddr = ''; }
    }
    if (app.serverAddr && !/^(127\.|::1)/.test(app.serverAddr)) {
      const u = new URL(base); u.hostname = app.serverAddr; base = u.href;
    }
  }
  const url = base + '?join=' + view.code;
  $('lobbyUrl').textContent = url;
  $('lobbyTip').classList.toggle('hidden', !(local && !S.server && !app.serverAddr));
  if ($('qrCanvas').dataset.url !== url) {
    try { drawQr($('qrCanvas'), url, 340); $('qrCanvas').dataset.url = url; } catch (e) { console.warn(e); }
  }
  const box = $('lobbyPlayers');
  box.innerHTML = '';
  for (const p of view.players) {
    const d = document.createElement('div');
    d.className = 'player';
    d.innerHTML = `<div class="av" style="border-color:${p.color}">${p.avatar}</div><div></div>`;
    d.lastChild.textContent = p.name + (p.me ? ' ⭐' : '');
    box.appendChild(d);
  }
  $('addCompBox').classList.toggle('hidden', !(view.isHost && view.players.length === 1));
}

async function refreshRooms() {
  const list = $('roomList');
  list.innerHTML = '<div class="empty">…</div>';
  try {
    const res = await api().list();
    list.innerHTML = '';
    if (!res.rooms.length) list.innerHTML = `<div class="empty">${t('noRooms')}</div>`;
    for (const r of res.rooms) {
      const b = document.createElement('button');
      b.className = 'btn c-blue';
      b.innerHTML = `<span class="ic">${r.avatar}</span><span></span><span class="ic">${r.code}</span>`;
      b.children[1].textContent = r.host;
      b.onclick = () => { audio.click(); joinRoom(r.code); };
      list.appendChild(b);
    }
  } catch (e) {
    list.innerHTML = '';
    const d = document.createElement('div'); d.className = 'empty'; d.textContent = errorText(e); list.appendChild(d);
  }
}

// ---------------- how-to + settings ----------------
let howStep = 0;
const HOW = [['🚢⚓', 'how1'], ['🎯', 'how2'], ['💥💦', 'how3'], ['🏆🎉', 'how4']];
function openHowTo() { howStep = 0; renderHow(); openModal('howto'); }
function renderHow() {
  $('howArt').textContent = HOW[howStep][0];
  $('howText').textContent = t(HOW[howStep][1]);
  $('howDots').innerHTML = HOW.map((_, i) => `<i class="${i === howStep ? 'on' : ''}"></i>`).join('');
  $('btnHowNext').textContent = howStep < HOW.length - 1 ? t('next') + ' ➡️' : t('gotIt') + ' 👍';
}

function seg(el, options, current, onPick) {
  el.innerHTML = '';
  options.forEach(([val, label]) => {
    const b = document.createElement('button');
    b.textContent = label; b.className = val === current ? 'sel' : '';
    b.onclick = () => { audio.select(); onPick(val); };
    el.appendChild(b);
  });
}

function buildSettings() {
  const sp = $('stylePick'); sp.innerHTML = '';
  [['3d', '🚢', 'style3d'], ['voxel', '🧊', 'styleVoxel'], ['2d', '✏️', 'style2d']].forEach(([val, pv, key]) => {
    const b = document.createElement('button');
    b.className = S.style === val ? 'sel' : '';
    b.innerHTML = `<span class="pv">${pv}</span><span>${t(key)}</span>`;
    b.onclick = async () => { audio.select(); S.style = val; saveSettings(); buildSettings(); await createRenderer(val); };
    sp.appendChild(b);
  });
  seg($('qualityPick'), ['low', 'medium', 'high', 'auto'].map(q => [q, t(q)]), S.quality, async q => { S.quality = q; saveSettings(); buildSettings(); await createRenderer(S.style); });
  $('sfxVol').value = S.sfx;
  $('musicVol').value = S.music;
  const lp = $('langPick'); lp.innerHTML = '';
  LANGS.forEach(([code, name]) => { const o = document.createElement('option'); o.value = code; o.textContent = name; o.selected = code === S.lang; lp.appendChild(o); });
  seg($('handPick'), [['left', '👈 ' + t('left')], ['right', t('right') + ' 👉']], S.hand, h => { S.hand = h; saveSettings(); applyHand(); buildSettings(); });
  const bp = $('breakPick'); bp.innerHTML = '';
  [0, 20, 30, 45, 60].forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n ? t('minutes', { n }) : t('off'); o.selected = n === S.breakMin; bp.appendChild(o); });
  $('serverInput').value = S.server;
}

function applyHand() { document.body.classList.toggle('left-handed', S.hand === 'left'); }

function applyLanguage() {
  setLang(S.lang);
  applyI18n();
  app.renderer?.setLabels({ own: t('yourFleet'), enemy: t('enemyWaters') });
  updateRejoinButton();
  updateHud();
  if (app.view && app.screen === 'game' && app.view.status === 'placing') renderDock();
  const lv = $('addCompLevel');
  lv.innerHTML = '';
  ['easy', 'normal', 'hard'].forEach(l => { const o = document.createElement('option'); o.value = l; o.textContent = t(l); o.selected = l === 'normal'; lv.appendChild(o); });
}

function togglePause() {
  if ($('pause').classList.contains('hidden')) { openModal('pause'); audio.click(); }
  else closeModal('pause');
}

// ---------------- confetti ----------------
function confetti() {
  const cv = $('confetti'), g = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#ff5c8a', '#ffd23f', '#5cffb0', '#5cc8ff', '#c05cff', '#ff9a3c'];
  const ps = Array.from({ length: 160 }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.5, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 8, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  const step = now => {
    g.clearRect(0, 0, cv.width, cv.height);
    for (const p of ps) {
      p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx += Math.sin(now / 300 + p.w) * 0.05;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); g.restore();
    }
    if (now - t0 < 4500) requestAnimationFrame(step); else g.clearRect(0, 0, cv.width, cv.height);
  };
  requestAnimationFrame(step);
}

// ---------------- wiring ----------------
function wire() {
  const click = (id, fn) => $(id).addEventListener('click', e => { audio.click(); fn(e); });
  click('btnStart', start);
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    audio.click();
    const go = b.dataset.go;
    if (go === 'solo' || go === 'practice' || go === 'lan') openSetup(go);
    else if (go === 'howto') openHowTo();
    else if (go === 'settings') { buildSettings(); openModal('settings'); }
  }));
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { audio.click(); goBack(); }));
  click('btnRollName', () => { $('nameInput').value = randomName(); });
  click('btnSetupGo', () => {
    readProfile();
    if (app.mode === 'solo') startLocal(false);
    else if (app.mode === 'practice') startLocal(true);
    else if (app.pendingJoin) { const c = app.pendingJoin; app.pendingJoin = null; joinRoom(c); }
    else show('lan');
  });
  click('btnHost', hostRoom);
  click('btnJoinScreen', () => { show('join'); $('codeInput').value = ''; refreshRooms(); });
  click('btnJoin', () => joinRoom($('codeInput').value));
  $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom($('codeInput').value); });
  $('codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
  click('btnRefresh', refreshRooms);
  click('btnRejoin', rejoin);
  click('btnLeaveLobby', () => leaveToMenu(false));
  click('btnAddComp', () => app.session?.addComputer?.($('addCompLevel').value));
  click('btnRotate', rotate);
  click('btnRandom', () => {
    const P = app.placing;
    P.fleet = randomFleet(); P.selected = null; P.ghost = null; P.last = null;
    updatePlacement();
  });
  click('btnClear', () => { const P = app.placing; P.fleet = []; P.selected = 'carrier'; P.ghost = null; updatePlacement(); });
  $('btnReady').addEventListener('click', ready);
  $('btnFire').addEventListener('click', () => { if (app.aim) fire(app.aim.r, app.aim.c); });
  click('btnView', toggleView);
  $('mini').addEventListener('click', toggleView);
  click('btnPause', togglePause);
  click('btnResume', togglePause);
  click('btnPauseSettings', () => { buildSettings(); openModal('settings'); });
  click('btnPauseHow', openHowTo);
  click('btnQuit', async () => { closeModal('pause'); await leaveToMenu(true); });
  click('btnResMenu', () => leaveToMenu(false));
  $('btnAgain').addEventListener('click', playAgain);
  click('btnHowNext', () => { if (howStep < HOW.length - 1) { howStep++; renderHow(); } else closeModal('howto'); });
  click('btnSettingsDone', () => { closeModal('settings'); });
  $('sfxVol').addEventListener('input', e => { S.sfx = +e.target.value; audio.setVolumes(S.sfx, S.music); saveSettings(); });
  $('sfxVol').addEventListener('change', () => audio.click());
  $('musicVol').addEventListener('input', e => {
    S.music = +e.target.value; audio.setVolumes(S.sfx, S.music); saveSettings();
    if (S.music > 0) audio.startMusic(); else audio.stopMusic();
  });
  $('langPick').addEventListener('change', e => { S.lang = e.target.value; saveSettings(); applyLanguage(); buildSettings(); });
  $('breakPick').addEventListener('change', e => { S.breakMin = +e.target.value; app.sessionStart = Date.now(); saveSettings(); });
  $('serverInput').addEventListener('change', e => { S.server = e.target.value.trim(); app.serverAddr = null; saveSettings(); });

  const input = new Input($('stage'));
  input.on('down', (x, y, type) => onPointer('down', x, y, type));
  input.on('drag', (x, y, type) => onPointer('drag', x, y, type));
  input.on('up', (x, y, type, moved) => onPointer('up', x, y, type, moved));
  input.on('hover', (x, y, type) => onPointer('hover', x, y, type));
  input.on('tap', (x, y, type) => onPointer('tap', x, y, type));
  input.on('leave', () => onPointer('leave', 0, 0, 'mouse'));
  input.on('key', onKey);

  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    if (hidden) { app.renderer?.pause(); audio.suspend(); } else { app.renderer?.resume(); audio.resume(); }
    app.session?.setHidden(hidden);
  });
  window.addEventListener('resize', () => { updateHud(); });

  // grown-up features: break reminder + automatic quality
  setInterval(() => {
    if (S.breakMin > 0 && Date.now() - app.sessionStart > S.breakMin * 60000) { app.sessionStart = Date.now(); message(t('breakTime'), false, 9000); }
  }, 20000);
  setInterval(async () => {
    const r = app.renderer;
    if (!r || S.quality !== 'auto' || document.hidden || app.busy) return;
    if (r.getFps() < 26 && app.quality !== 'low' && Date.now() - app.lastDowngrade > 20000) {
      app.lastDowngrade = Date.now();
      await createRenderer(app.style, app.quality === 'high' ? 'medium' : 'low');
    }
  }, 5000);
}

function start() {
  audio.unlock();
  audio.setVolumes(S.sfx, S.music);
  if (S.music > 0) audio.startMusic();
  app.sessionStart = Date.now();
  const params = new URLSearchParams(location.search);
  const join = (params.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  show('menu');
  if (join.length === 4) { app.pendingJoin = join; history.replaceState(null, '', location.pathname); openSetup('lan'); }
  if (!S.seenHowTo) { S.seenHowTo = true; saveSettings(); openHowTo(); }
}

async function boot() {
  applyHand();
  applyLanguage();
  wire();
  await createRenderer(S.style);
}

if (/[?&]debug\b/.test(location.search)) window.__bs = app; // handy for testing
boot();
