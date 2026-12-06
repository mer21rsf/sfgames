// =====================================================================
//  Bingo Party — boot, menus, screens and the game-screen UI.
//  Talks to a "session" (LocalGame for solo/practice, RemoteGame for LAN)
//  that both deliver the same room "view". Graphics come from one of three
//  swappable renderers; game state never lives in a renderer.
// =====================================================================
import { AVATARS, PLAYER_COLORS, CARD_TYPES, SPEEDS, LocalGame, cardType, ballLabel, ballColor,
  findWin, validMarks, maxBall, COLUMN_COLORS } from './game.js';
import { BOT_LEVELS } from './ai.js';
import { Api, RemoteGame, loadSession, clearSession, NetError } from './net.js';
import { audio } from './audio.js';
import { fx } from './fx.js';
import { InputManager, installTouchGuards, onTap } from './input.js';
import { t, setLang, applyI18n, LANGS } from './i18n.js';
import { drawQR } from './qr.js';

// ---------------------------------------------------------------- storage
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('bingo.' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bingo.' + k, JSON.stringify(v)); } catch {} },
};
const DEFAULT_SETTINGS = { style: 'cartoon', quality: 'auto', sfx: 0.8, music: 0.4, musicOn: true, voice: true, lang: 'en',
  hand: 'right', autoDaub: false, hints: true, reminder: 0, server: '', tutorialSeen: false };
const settings = { ...DEFAULT_SETTINGS, ...store.get('settings', {}) };
const profile = { name: '', avatar: Math.floor(Math.random() * 12), color: PLAYER_COLORS[Math.floor(Math.random() * 8)], ...store.get('profile', {}) };
const soloPrefs = { bots: 2, level: 'easy', cardType: 'classic', pattern: 'line', speed: 'normal', ...store.get('solo', {}) };
const lanPrefs = { cardType: 'classic', pattern: 'line', speed: 'normal', botLevel: 'normal', ...store.get('lan', {}) };
const saveSettings = () => store.set('settings', settings);

// ---------------------------------------------------------------- helpers
const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function tap(target, fn) { const e = typeof target === 'string' ? $(target) : target; if (e) onTap(e, (tg, ev) => { audio.unlock(); fn(tg, ev); }); }

let toastTimer = null;
function toast(msg, ms = 2600) {
  const e = $('#toast');
  e.textContent = msg;
  e.classList.remove('hidden');
  e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.add('hidden'), ms);
}

let dialogResolve = null;
function dialog(text, { yes = t('yes'), no = t('no'), icon = '❓' } = {}) {
  $('#dialog-text').textContent = text;
  $('#dialog-icon').textContent = icon;
  $('#dialog-yes').textContent = yes;
  $('#dialog-no').textContent = no || '';
  $('#dialog-no').classList.toggle('hidden', !no);
  $('#dialog').classList.remove('hidden');
  return new Promise(r => { dialogResolve = r; });
}
function closeDialog(v) { $('#dialog').classList.add('hidden'); if (dialogResolve) { dialogResolve(v); dialogResolve = null; } }

function errText(e) { return t('err_' + ((e && e.code) || 'server')) || t('err_server'); }

// ---------------------------------------------------------------- screens
let current = 'splash';
let settingsReturn = 'menu';
function show(name) {
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'scr-' + name));
  current = name;
  input.enable(name === 'game');
  document.body.dataset.screen = name;
  if (name === 'lan') startRoomScan(); else stopRoomScan();
  if (name === 'menu') refreshRejoin();
  if (name === 'game') requestAnimationFrame(() => renderer && renderer.resize());
}

// ---------------------------------------------------------------- tiles (big option buttons)
function tiles(container, items, value, onPick) {
  container.innerHTML = '';
  for (const it of items) {
    const b = el('button', 'tile' + (it.value === value ? ' on' : ''), `<span class="ic">${it.icon || ''}</span><span>${esc(it.label)}</span>`);
    b.dataset.value = it.value;
    tap(b, () => {
      container.querySelectorAll('.tile').forEach(x => x.classList.toggle('on', x === b));
      audio.play('tap');
      onPick(it.value);
    });
    container.appendChild(b);
  }
}

const levelItems = () => Object.entries(BOT_LEVELS).map(([v, l]) => ({ value: v, label: t(v), icon: l.icon }));
function rulesPanel(container, s, editable, onChange) {
  container.innerHTML = `<h3><span class="ic">📜</span> ${esc(t('rules'))}</h3>`;
  const groups = [
    ['cardType', t('cardType'), [{ value: 'classic', label: t('classic'), icon: '🟪' }, { value: 'mini', label: t('mini'), icon: '🟩' }]],
    ['pattern', t('pattern'), [{ value: 'line', label: t('line'), icon: '➖' }, { value: 'corners', label: t('corners'), icon: '🔲' }, { value: 'full', label: t('full'), icon: '⬛' }]],
    ['speed', t('speed'), [{ value: 'slow', label: t('slow'), icon: '🐢' }, { value: 'normal', label: t('normal'), icon: '🐇' }, { value: 'fast', label: t('fast'), icon: '🚀' }]],
  ];
  for (const [key, label, items] of groups) {
    container.appendChild(el('h4', null, esc(label)));
    const box = el('div', 'tiles small');
    container.appendChild(box);
    if (editable) tiles(box, items, s[key], v => onChange({ [key]: v }));
    else { const it = items.find(i => i.value === s[key]); box.innerHTML = `<span class="tile on static"><span class="ic">${it.icon}</span><span>${esc(it.label)}</span></span>`; }
  }
}

// ---------------------------------------------------------------- renderers (3 swappable styles)
let renderer = null;
let rendererStyle = null;
let rendererLoading = null;
function effectiveQuality() {
  if (settings.quality !== 'auto') return settings.quality;
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  const small = Math.min(screen.width, screen.height) < 500;
  if (mem <= 2 || cores <= 2) return 'low';
  if (small || mem <= 4) return 'medium';
  return 'high';
}
async function ensureRenderer() {
  const want = settings.style;
  if (renderer && rendererStyle === want) return renderer;
  if (rendererLoading) return rendererLoading;
  rendererLoading = (async () => {
    if (renderer) { try { renderer.dispose(); } catch {} renderer = null; }
    const files = { cartoon: './renderer3d.js', voxel: './rendererVoxel.js', anime: './renderer2d.js' };
    const stage = $('#stage');
    try {
      const mod = await import(files[want]);
      const r = new mod.default(stage, { quality: effectiveQuality() });
      await r.init();
      renderer = r; rendererStyle = want;
    } catch (e) {
      console.warn('Renderer failed, using 2D', e);
      if (want !== 'anime') {
        toast(t('three_missing'), 5000);
        settings.style = 'anime'; saveSettings(); applyStyleClass();
        const mod = await import('./renderer2d.js');
        const r = new mod.default(stage, { quality: effectiveQuality() });
        await r.init();
        renderer = r; rendererStyle = 'anime';
      }
    }
    if (renderer && view) renderer.setView(view, viewCtx());
    rendererLoading = null;
    return renderer;
  })();
  return rendererLoading;
}
function applyStyleClass() {
  document.body.classList.remove('style-cartoon', 'style-voxel', 'style-anime');
  document.body.classList.add('style-' + settings.style);
  fx.setStyle(settings.style);
  fx.setQuality(effectiveQuality());
  buildBgDecor();
}
function buildBgDecor() {
  const bg = $('#bg-stage');
  bg.innerHTML = '';
  const n = effectiveQuality() === 'low' ? 5 : 10;
  for (let i = 0; i < n; i++) {
    const b = el('span', 'float-ball', String(1 + Math.floor(Math.random() * 75)));
    b.style.left = (Math.random() * 100) + '%';
    b.style.animationDelay = (-Math.random() * 20) + 's';
    b.style.animationDuration = (14 + Math.random() * 12) + 's';
    b.style.setProperty('--c', COLUMN_COLORS[i % 5]);
    b.style.setProperty('--s', (0.6 + Math.random() * 0.8).toFixed(2));
    bg.appendChild(b);
  }
}

// ---------------------------------------------------------------- session state
const api = () => new Api(settings.server);
const input = new InputManager();
let session = null;            // LocalGame | RemoteGame
let view = null;               // latest room view
let prevView = null;
let unsub = [];
let focusCell = 12;
let pending = new Map();       // cell -> {on, until}  optimistic daubs (LAN)
let resultsShown = -1;         // round number already celebrated
let lastCountdownN = null;
let lastHintBall = null;
let lastToGo = null;
let cardKey = '';
let lobbyQRCode = '';

const viewCtx = () => ({ meId: session ? session.meId : null, style: settings.style });

function endSession() {
  unsub.forEach(f => f()); unsub = [];
  if (session) { try { session.destroy(); } catch {} }
  session = null; view = null; prevView = null; pending.clear(); cardKey = ''; resultsShown = -1;
  lobbyQRCode = '';
  $('#conn-banner').classList.add('hidden');
  ['#pause-ov', '#countdown', '#board-ov'].forEach(s => $(s).classList.add('hidden'));
}

function attachSession(s) {
  endSession();
  session = s;
  unsub.push(s.onUpdate(v => onView(v)));
  if (!s.isLocal) {
    unsub.push(s.onConnection(ok => $('#conn-banner').classList.toggle('hidden', ok)));
    unsub.push(s.onGone(() => { toast(t('roomGone')); endSession(); show('menu'); }));
  }
}

// ---------------------------------------------------------------- the main view handler
function onView(v) {
  v.receivedAt = v.receivedAt || performance.now();
  prevView = view;
  view = v;
  const st = v.status;
  if (st === 'lobby') {
    if (!v.local) { if (current !== 'lobby' && current !== 'settings') show('lobby'); renderLobby(); }
    return;
  }
  if (st === 'playing') {
    if (current !== 'game' && current !== 'settings') enterGame();
    renderGame();
    return;
  }
  if (st === 'over') {
    if (current !== 'game' && current !== 'results' && current !== 'settings') enterGame();
    renderGame();
    if (resultsShown !== v.round) {
      resultsShown = v.round;
      onGameOver();
    } else if (current === 'results') renderResults();
  }
}

// ================================================================ MENU / PROFILE
function refreshProfileChip() {
  $('#me-avatar').textContent = AVATARS[profile.avatar];
  $('#me-name').textContent = profile.name || '?';
  $('#btn-profile').style.setProperty('--pc', profile.color);
}

const ADJ = ['Bouncy', 'Sparkly', 'Happy', 'Zippy', 'Giggly', 'Super', 'Lucky', 'Jolly', 'Cosmic', 'Sunny', 'Brave', 'Tiny', 'Mighty', 'Silly'];
const NOUN = ['Mango', 'Panda', 'Rocket', 'Pickle', 'Comet', 'Bubbles', 'Taco', 'Dragon', 'Muffin', 'Star', 'Kiwi', 'Turtle', 'Noodle', 'Pony'];
const randomName = () => ADJ[Math.floor(Math.random() * ADJ.length)] + ' ' + NOUN[Math.floor(Math.random() * NOUN.length)];

let afterProfile = null;
function openProfile(next = null) {
  afterProfile = next;
  $('#in-name').value = profile.name || randomName();
  const ag = $('#avatar-grid'); ag.innerHTML = '';
  AVATARS.forEach((a, i) => {
    const b = el('button', 'av-btn' + (i === profile.avatar ? ' on' : ''), a);
    b.setAttribute('aria-label', 'Avatar ' + (i + 1));
    tap(b, () => { profile.avatar = i; ag.querySelectorAll('.av-btn').forEach(x => x.classList.toggle('on', x === b)); audio.play('tap'); });
    ag.appendChild(b);
  });
  const cg = $('#color-grid'); cg.innerHTML = '';
  PLAYER_COLORS.forEach(c => {
    const b = el('button', 'col-btn' + (c === profile.color ? ' on' : ''));
    b.style.background = c;
    b.setAttribute('aria-label', 'Color ' + c);
    tap(b, () => { profile.color = c; cg.querySelectorAll('.col-btn').forEach(x => x.classList.toggle('on', x === b)); audio.play('tap'); });
    cg.appendChild(b);
  });
  show('profile');
}

function saveProfile() {
  const n = $('#in-name').value.replace(/[<>]/g, '').trim().slice(0, 16);
  profile.name = n || randomName();
  store.set('profile', profile);
  refreshProfileChip();
  audio.play('join');
  const next = afterProfile; afterProfile = null;
  if (next) next(); else show('menu');
}

function needProfile(next) { if (!profile.name) openProfile(next); else next(); }
function needTutorial(next) {
  if (!settings.tutorialSeen) { settings.tutorialSeen = true; saveSettings(); openHowto(next); }
  else next();
}

function refreshRejoin() {
  const s = loadSession();
  $('#rejoin-box').classList.toggle('hidden', !s);
  if (s) $('#rejoin-code').textContent = s.code;
}

// ================================================================ SOLO / PRACTICE
function openSolo() {
  $('#bots-n').textContent = soloPrefs.bots;
  tiles($('#solo-level'), levelItems(), soloPrefs.level, v => { soloPrefs.level = v; store.set('solo', soloPrefs); });
  rulesPanel($('#solo-rules'), soloPrefs, true, ch => { Object.assign(soloPrefs, ch); store.set('solo', soloPrefs); });
  show('solo');
}

function startLocal(opts) {
  const s = new LocalGame({ profile: { ...profile }, ...opts });
  attachSession(s);
  s.start();
}

function startSolo() {
  startLocal({
    settings: { cardType: soloPrefs.cardType, pattern: soloPrefs.pattern, speed: soloPrefs.speed },
    bots: Array.from({ length: soloPrefs.bots }, () => ({ level: soloPrefs.level })),
  });
}

function startPractice() {
  startLocal({ practice: true, settings: { cardType: 'mini', pattern: 'line', speed: 'slow' }, bots: [{ level: 'easy' }] });
}

// ================================================================ LAN
let scanTimer = null;
function startRoomScan() {
  stopRoomScan();
  const scan = async () => {
    const box = $('#room-list');
    try {
      const rooms = await api().listRooms();
      box.innerHTML = '';
      if (!rooms.length) box.innerHTML = `<p class="muted">${esc(t('noRooms'))}</p>`;
      for (const r of rooms) {
        const b = el('button', 'room-item' + (r.full ? ' disabled' : ''),
          `<span class="av">${AVATARS[r.hostAvatar] || '🙂'}</span><span class="rname"><b>${esc(r.host)}</b><small>${esc(t(r.settings.cardType))} · ${esc(t(r.settings.pattern))}</small></span>` +
          `<span class="pill">${r.status === 'lobby' ? '🟢' : '🎲'} ${r.players}/8</span><span class="code">${esc(r.code)}</span>`);
        tap(b, () => joinRoom(r.code));
        box.appendChild(b);
      }
    } catch {
      box.innerHTML = `<p class="warn">${esc(t('err_offline'))}</p>`;
    }
  };
  scan();
  scanTimer = setInterval(scan, 3000);
}
function stopRoomScan() { clearInterval(scanTimer); scanTimer = null; }

async function hostRoom() {
  try {
    const r = await api().create(profile, { cardType: lanPrefs.cardType, pattern: lanPrefs.pattern, speed: lanPrefs.speed });
    attachSession(new RemoteGame(api(), { code: r.code, playerId: r.playerId, token: r.token }));
    audio.play('join');
    show('lobby');
  } catch (e) { toast(errText(e)); }
}

async function joinRoom(code, saved = null) {
  code = (code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (code.length !== 4) { toast(t('err_code')); return; }
  try {
    const r = await api().join(code, profile, saved || loadSession());
    attachSession(new RemoteGame(api(), { code: r.code, playerId: r.playerId, token: r.token }));
    audio.play('join');
    if (r.rejoined) toast(t('rejoined'));
    show('lobby');
  } catch (e) {
    toast(errText(e));
    if (saved && (e.code === 'no_room')) { clearSession(); refreshRejoin(); }
  }
}

// ================================================================ LOBBY
function joinUrl(code) {
  let base = location.href.split('?')[0].split('#')[0];
  if (settings.server) base = (/^https?:/i.test(settings.server) ? settings.server : 'http://' + settings.server).replace(/\/?$/, '/') + 'Bingo.html';
  return `${base}?join=${code}`;
}

function renderLobby() {
  const v = view; if (!v || !v.me) return;
  const isHost = v.hostId === v.me.id;
  document.body.classList.toggle('is-host', isHost);
  $('#lobby-code').textContent = v.code;
  if (lobbyQRCode !== v.code) {
    lobbyQRCode = v.code;
    const url = joinUrl(v.code);
    try { drawQR($('#qr'), url, 6); } catch {}
    $('#lobby-url').textContent = url;
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname) && !settings.server;
    $('#localhost-warn').classList.toggle('hidden', !local);
  }
  $('#lobby-count').textContent = `${v.players.length}`;
  const ul = $('#lobby-players'); ul.innerHTML = '';
  for (const p of v.players) {
    const li = el('li', 'player-row' + (p.id === v.me.id ? ' me' : ''));
    li.style.setProperty('--pc', p.color);
    li.innerHTML = `<span class="av">${AVATARS[p.avatar] || '🙂'}</span><span class="pname">${esc(p.name)}${p.id === v.me.id ? ` <small>(${esc(t('you'))})</small>` : ''}</span>` +
      (p.isHost ? `<span class="pill">👑 ${esc(t('host'))}</span>` : '') +
      (p.isBot ? `<span class="pill bot">${BOT_LEVELS[p.level]?.icon || '🤖'} ${esc(t(p.level))}</span>` : `<span class="pill ${p.ready ? 'ok' : ''}">${p.ready ? '✅' : '⏳'}</span>`) +
      (p.online ? '' : '<span class="pill">📴</span>');
    if (isHost && p.isBot) {
      const lv = el('button', 'btn round tiny', '🔁'); lv.setAttribute('aria-label', 'Change level');
      const order = Object.keys(BOT_LEVELS);
      tap(lv, () => session.botLevel(p.id, order[(order.indexOf(p.level) + 1) % order.length]).catch(e => toast(errText(e))));
      const rm = el('button', 'btn round tiny red', '✖'); rm.setAttribute('aria-label', 'Remove');
      tap(rm, () => session.removeBot(p.id).catch(e => toast(errText(e))));
      li.append(lv, rm);
    }
    ul.appendChild(li);
  }
  if (isHost) {
    if (!$('#bot-level').childElementCount) tiles($('#bot-level'), levelItems(), lanPrefs.botLevel, val => { lanPrefs.botLevel = val; store.set('lan', lanPrefs); });
    const key = JSON.stringify(v.settings);
    if ($('#lobby-rules').dataset.key !== key) {
      $('#lobby-rules').dataset.key = key;
      rulesPanel($('#lobby-rules'), v.settings, true, ch => {
        Object.assign(lanPrefs, ch); store.set('lan', lanPrefs);
        session.setSettings(ch).catch(e => toast(errText(e)));
      });
    }
  } else {
    const key = JSON.stringify(v.settings);
    if ($('#lobby-rules-view').dataset.key !== key) { $('#lobby-rules-view').dataset.key = key; rulesPanel($('#lobby-rules-view'), v.settings, false); }
    const rb = $('#btn-ready');
    rb.classList.toggle('green', v.me.ready);
    rb.querySelector('[data-i18n]').textContent = v.me.ready ? t('imReady') + ' ✅' : t('imReady');
  }
  $('#btn-addbot').classList.toggle('disabled', false);
  drawMiniCard($('#lobby-card'), v.me.card, v.settings, [], []);
}

function drawMiniCard(container, card, s, marks, winCells) {
  const n = cardType(s).size;
  container.style.setProperty('--n', n);
  container.innerHTML = '';
  const ms = new Set(marks), ws = new Set(winCells);
  card.forEach((num, i) => {
    const c = el('div', 'cell' + (num === 0 ? ' free' : '') + (ms.has(i) || num === 0 ? ' marked' : '') + (ws.has(i) ? ' win' : ''));
    c.innerHTML = num === 0 ? '<span class="num">⭐</span>' : `<span class="num">${num}</span>`;
    c.style.setProperty('--cc', COLUMN_COLORS[i % n]);
    container.appendChild(c);
  });
}

// ================================================================ GAME SCREEN
async function enterGame() {
  show('game');
  $('#scr-game').classList.toggle('local', !!view?.local);
  cardKey = '';
  lastHintBall = null; lastToGo = null; lastCountdownN = null;
  fitCard();
  await ensureRenderer();
  if (renderer && view) renderer.setView(view, viewCtx());
  if (settings.musicOn) audio.startMusic();
}

/** Size the card to the biggest square that fits (works in portrait, landscape, phones and 4K). */
function fitCard() {
  const right = $('.game-right');
  if (!right || current !== 'game') return;
  const r = right.getBoundingClientRect();
  const btn = $('#btn-bingo').getBoundingClientRect().height || 72;
  const n = view ? cardType(view.settings).size : 5;
  // card + letter row (≈0.44 of a cell) + gaps must fit above the BINGO button
  const byHeight = (r.height - btn - 22) / (1 + 0.44 / n);
  const size = Math.max(150, Math.floor(Math.min(r.width - 4, byHeight, 900)));
  document.documentElement.style.setProperty('--card-size', size + 'px');
}
new ResizeObserver(() => fitCard()).observe(document.querySelector('.game-right'));

function buildCard(v) {
  const n = cardType(v.settings).size;
  const grid = $('#card');
  grid.style.setProperty('--n', n);
  grid.innerHTML = '';
  const head = $('#card-head');
  head.style.setProperty('--n', n);
  head.innerHTML = cardType(v.settings).letters.map((l, i) => `<span style="--cc:${COLUMN_COLORS[i]}">${l}</span>`).join('');
  v.me.card.forEach((num, i) => {
    const c = el('button', 'cell' + (num === 0 ? ' free marked' : ''));
    c.dataset.i = i;
    c.setAttribute('role', 'gridcell');
    c.style.setProperty('--cc', COLUMN_COLORS[i % n]);
    c.innerHTML = num === 0 ? '<span class="num">⭐</span><span class="free-t">FREE</span>' : `<span class="num">${num}</span><span class="dab"></span>`;
    grid.appendChild(c);
  });
  focusCell = Math.floor((n * n) / 2);
  fitCard();
}

/** Marks as the player sees them: server marks + optimistic taps not yet confirmed. */
function myMarks(v) {
  const m = new Set(v.me.marks);
  const now = performance.now();
  for (const [cell, p] of pending) {
    if (p.until < now) { pending.delete(cell); continue; }
    if (p.on) m.add(cell); else m.delete(cell);
  }
  return m;
}

function renderGame() {
  const v = view; if (!v || !v.me) return;
  const s = v.settings;
  const key = v.round + ':' + v.me.card.join(',');
  if (key !== cardKey) { cardKey = key; buildCard(v); }
  const calledSet = new Set(v.called);
  const marks = myMarks(v);
  const winSet = new Set(v.status === 'over' && v.winnerId === v.me.id ? v.winnerCells : []);
  const last = v.called[v.called.length - 1];
  const hintsOn = settings.hints || v.practice;

  // --- new ball? ---
  const prevCount = prevView && prevView.round === v.round ? prevView.called.length : (current === 'game' ? v.called.length : 0);
  const newBall = v.called.length > prevCount && v.status === 'playing' ? last : null;
  if (newBall) onNewBall(newBall, v, marks);

  // --- card cells ---
  $$('#card .cell').forEach(c => {
    const i = +c.dataset.i, num = v.me.card[i];
    if (num === 0) return;
    c.classList.toggle('marked', marks.has(i));
    c.classList.toggle('win', winSet.has(i));
    c.classList.toggle('tap-me', hintsOn && v.status === 'playing' && num === last && !marks.has(i));
    c.classList.toggle('focus', i === focusCell && document.body.classList.contains('kbd'));
  });

  // --- top info ---
  $('#game-room').textContent = v.local ? (v.practice ? '🎓 ' + t('practice') : '🤖') : '🔑 ' + v.code;
  $('#game-progress').textContent = `${t('ball')} ${v.called.length}/${v.total}`;
  $('#game-pattern').textContent = { line: '➖', corners: '🔲', full: '⬛' }[s.pattern] + ' ' + t(s.pattern);
  const isHost = v.hostId === v.me.id;
  $('#btn-pause').classList.toggle('hidden', !isHost);

  // --- recent balls ---
  const rec = $('#recent');
  const recentNums = v.called.slice(-6).reverse();
  const rkey = recentNums.join(',');
  if (rec.dataset.key !== rkey) {
    rec.dataset.key = rkey;
    rec.innerHTML = recentNums.map((n, i) =>
      `<span class="rball${i === 0 ? ' latest' : ''}" style="--bc:${ballColor(n, s)}"><small>${ballLabel(n, s)}</small>${n}</span>`).join('');
    if (last) $('#ball-big').innerHTML = `<span class="l">${ballLabel(last, s)}</span><span class="n">${last}</span>`;
  }

  // --- players strip ---
  const ps = $('#players-strip');
  ps.innerHTML = v.players.map(p => {
    const near = p.toGo === 1 ? ' near' : '';
    const badge = p.toGo == null ? '' : p.toGo === 0 ? '🎉' : p.toGo === 1 ? `🔥 ${esc(t('oneToGo'))}` : esc(t('toGo', { n: p.toGo }));
    return `<div class="pchip${near}${p.id === v.me.id ? ' me' : ''}${v.winnerId === p.id ? ' winner' : ''}" style="--pc:${p.color}">
      <span class="av">${AVATARS[p.avatar] || '🙂'}</span><span class="pn">${esc(p.name)}${p.isBot ? ' 🤖' : ''}${p.auto ? ' 💤' : ''}${p.online ? '' : ' 📴'}</span>
      <span class="tg">${badge}</span>${p.wins ? `<span class="wins">👑${p.wins}</span>` : ''}</div>`;
  }).join('');

  // --- "1 to go!" sound for me ---
  const meP = v.players.find(p => p.id === v.me.id);
  if (meP && meP.toGo === 1 && lastToGo !== 1 && v.status === 'playing') audio.play('near');
  lastToGo = meP ? meP.toGo : null;

  // --- BINGO button ---
  const canWin = v.status === 'playing' && !!findWin(v.me.card, validMarks(v.me.card, marks, calledSet), s);
  const bb = $('#btn-bingo');
  bb.classList.toggle('ready', canWin && hintsOn);
  bb.classList.toggle('cool', v.me.cooldown > 0);
  bb.disabled = v.status !== 'playing';
  if (canWin && hintsOn && lastHintBall !== 'bingo:' + v.called.length) { lastHintBall = 'bingo:' + v.called.length; showHint(t('pressBingo'), 4000); }

  // --- pause overlay ---
  const po = $('#pause-ov');
  po.classList.toggle('hidden', !(v.paused && v.status === 'playing'));
  $('#btn-resume').classList.toggle('hidden', !isHost);
  $('#pause-wait').classList.toggle('hidden', isHost);

  // --- board overlay (if open) ---
  if (!$('#board-ov').classList.contains('hidden')) renderBoard();

  if (renderer) renderer.setView(v, viewCtx());
}

function onNewBall(num, v, marks) {
  const s = v.settings;
  const label = ballLabel(num, s);
  audio.play('ball');
  setTimeout(() => audio.announce(label, num), 450);
  if (renderer) renderer.onBall(num, label, ballColor(num, s));
  const idx = v.me.card.indexOf(num);
  if (idx >= 0 && settings.autoDaub && !marks.has(idx)) setTimeout(() => daub(idx, true, true), 900);
  if (settings.hints || v.practice) {
    if (idx >= 0) showHint(t('tapIt', { n: `${label} ${num}` }), 2500);
    else showHint(t('notOnCard', { n: `${label} ${num}` }), 2500);
  }
}

let hintTimer = null;
function showHint(text, ms) {
  const h = $('#hint');
  h.textContent = text;
  h.classList.remove('hidden');
  h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => h.classList.add('hidden'), ms);
}

function daub(i, on, auto = false) {
  const v = view; if (!v || v.status !== 'playing' || !session) return;
  const num = v.me.card[i];
  if (!num) return;
  const cellEl = $(`#card .cell[data-i="${i}"]`);
  if (on && !v.called.includes(num)) {
    // Not called yet: wobble instead of marking (kind, no penalty).
    if (cellEl) { cellEl.classList.remove('wobble'); void cellEl.offsetWidth; cellEl.classList.add('wobble'); }
    audio.play('oops');
    return;
  }
  pending.set(i, { on, until: performance.now() + 4000 });
  audio.play(on ? 'daub' : 'undaub');
  if (on && cellEl) {
    const r = cellEl.getBoundingClientRect();
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, auto ? 10 : 18);
    if (renderer && renderer.onDaub) renderer.onDaub();
  }
  session.daub(i, on);
  renderGame();
}

async function claimBingo() {
  const v = view; if (!v || v.status !== 'playing' || !session) return;
  const bb = $('#btn-bingo');
  bb.classList.remove('press'); void bb.offsetWidth; bb.classList.add('press');
  // Push any just-tapped daubs before claiming (LAN).
  try {
    const r = await session.claim();
    const c = r && r.claim;
    if (c === 'win') { audio.play('bingo'); return; }
    if (c === 'not_yet') { audio.play('oops'); toast(t('notYet')); shake(bb); }
    else if (c === 'daub_more') { audio.play('oops'); toast(t('daubMore')); shake(bb); }
    else if (c === 'cooldown') toast(t('cooldown'), 1200);
  } catch (e) { toast(errText(e)); }
}
function shake(e) { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); }

function renderBoard() {
  const v = view; if (!v) return;
  const s = v.settings, ct = cardType(s), set = new Set(v.called), last = v.called[v.called.length - 1];
  const box = $('#board');
  box.style.setProperty('--n', ct.size);
  let html = '';
  for (let c = 0; c < ct.size; c++) {
    html += `<div class="bcol" style="--cc:${COLUMN_COLORS[c]}"><b>${ct.letters[c]}</b>`;
    for (let n = c * ct.span + 1; n <= (c + 1) * ct.span; n++) html += `<span class="${set.has(n) ? 'on' : ''}${n === last ? ' last' : ''}">${n}</span>`;
    html += '</div>';
  }
  box.innerHTML = html;
}

// ---------------------------------------------------------------- per-frame UI timers (countdown, next-ball ring)
function uiLoop() {
  requestAnimationFrame(uiLoop);
  const v = view;
  if (!v || current !== 'game') return;
  const age = performance.now() - (v.receivedAt || performance.now());
  // countdown
  const cd = $('#countdown');
  if (v.status === 'playing' && v.countdown > 0 && !v.paused) {
    const left = v.countdown - age;
    const n = left > 0 ? Math.ceil(left / 1000) : 0;
    if (n !== lastCountdownN) {
      lastCountdownN = n;
      cd.classList.remove('hidden');
      const span = cd.querySelector('span');
      span.textContent = n > 0 ? n : t('go');
      span.classList.remove('pop'); void span.offsetWidth; span.classList.add('pop');
      audio.play(n > 0 ? 'count' : 'go');
      if (renderer && renderer.onCountdown) renderer.onCountdown(n);
      if (n === 0) setTimeout(() => cd.classList.add('hidden'), 700);
    }
  } else if (lastCountdownN !== null && lastCountdownN > 0) {
    lastCountdownN = 0; cd.querySelector('span').textContent = t('go'); setTimeout(() => cd.classList.add('hidden'), 600);
  }
  // next-ball ring
  const ring = $('#next-ring-fg');
  const iv = SPEEDS[v.settings.speed] || 5500;
  if (v.status === 'playing' && v.nextIn != null && !v.paused && v.countdown <= 0) {
    const left = Math.max(0, v.nextIn - age);
    const frac = 1 - Math.min(1, left / iv);
    ring.style.strokeDashoffset = String(100.5 * (1 - frac));
    $('#next-ring').classList.remove('hidden');
  } else $('#next-ring').classList.add('hidden');
}

// ================================================================ GAME OVER / RESULTS
async function onGameOver() {
  const v = view;
  const iWon = v.winnerId === v.me.id;
  if (iWon) { audio.play('win'); fx.confetti(180); fx.fireworks(3); }
  else if (v.winnerId) { audio.play('bingo'); fx.confetti(60); }
  if (renderer && renderer.celebrate) renderer.celebrate(iWon ? 'me' : 'other');
  const w = v.players.find(p => p.id === v.winnerId);
  showHint(w ? t('someoneWins', { name: w.name }) : t('noWinner'), 2500);
  if (w) audio.say(iWon ? 'Bingo! You win!' : `Bingo! ${w.name}!`);
  await sleep(2600);
  if (view && view.status === 'over' && current === 'game') { show('results'); renderResults(); if (!iWon) audio.play('lose'); }
}

function renderResults() {
  const v = view; if (!v) return;
  const iWon = v.winnerId === v.me.id;
  const w = v.players.find(p => p.id === v.winnerId);
  const meP = v.players.find(p => p.id === v.me.id) || {};
  $('#res-title').textContent = iWon ? t('bingoWin') : w ? t('bingoWin') : '🎱';
  $('#res-winner').innerHTML = w ? `<span class="av big" style="--pc:${w.color}">${AVATARS[w.avatar]}</span><b>${esc(w.name)}</b>` : '';
  const stars = iWon ? 3 : (meP.toGo != null && meP.toGo <= 1) ? 2 : 1;
  $('#res-stars').innerHTML = [1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}" style="animation-delay:${i * 0.2}s">⭐</span>`).join('');
  $('#res-msg').textContent = iWon ? t('youWin') : w ? `${t('someoneWins', { name: w.name })} ${t('greatTry')}` : `${t('noWinner')} ${t('greatTry')}`;
  if (w && w.card) drawMiniCard($('#res-card'), w.card, v.settings, w.card.map((n, i) => i), v.winnerCells);
  else $('#res-card').innerHTML = '';
  $('#res-scores').innerHTML = [...v.players].sort((a, b) => b.wins - a.wins).map(p =>
    `<li style="--pc:${p.color}"><span class="av">${AVATARS[p.avatar]}</span><span>${esc(p.name)}</span><b>👑 ${p.wins}</b></li>`).join('');
  const isHost = v.hostId === v.me.id;
  $('#btn-again').classList.toggle('hidden', !isHost);
  $('#res-wait').classList.toggle('hidden', isHost);
}

async function leaveGame(confirmFirst = true) {
  if (confirmFirst && session && view && view.status === 'playing') {
    const wasLocal = session.isLocal;
    if (wasLocal) session.pause();
    const ok = await dialog(t('quitGame'), { yes: t('yes'), no: t('stay'), icon: '🏠' });
    if (!ok) { if (wasLocal) session.resume(); return; }
  }
  if (session && !session.isLocal) await session.leave();
  endSession();
  show('menu');
}

// ================================================================ HOW TO PLAY (animated tutorial)
const HOWTO = [
  { key: 'tut1', art: () => miniArt([7, 22, 0, 51, 68], [2]) },
  { key: 'tut2', art: () => `<div class="art-ball bounce" style="--bc:${COLUMN_COLORS[1]}"><small>I</small>22</div>` },
  { key: 'tut3', art: () => miniArt([7, 22, 0, 51, 68], [1, 2], 1) },
  { key: 'tut4', art: () => miniArt([7, 22, 0, 51, 68], [0, 1, 2, 3, 4]) },
  { key: 'tut5', art: () => '<div class="art-bingo pulse">BINGO!</div>' },
];
function miniArt(nums, marked, tapAt = -1) {
  return `<div class="art-row">${nums.map((n, i) => `<span class="cell${marked.includes(i) ? ' marked' : ''}${i === tapAt ? ' tap-me' : ''}" style="--cc:${COLUMN_COLORS[i]}"><span class="num">${n || '⭐'}</span>${i === tapAt ? '<span class="finger">👆</span>' : ''}</span>`).join('')}</div>`;
}
let howtoStep = 0, howtoNext = null;
function openHowto(next = null) { howtoNext = next; howtoStep = 0; drawHowto(); show('howto'); }
function drawHowto() {
  const s = HOWTO[howtoStep];
  $('#howto-art').innerHTML = s.art();
  $('#howto-text').textContent = t(s.key);
  $('#howto-dots').innerHTML = HOWTO.map((_, i) => `<span class="${i === howtoStep ? 'on' : ''}"></span>`).join('');
  $('#howto-prev').classList.toggle('invisible', howtoStep === 0);
  const last = howtoStep === HOWTO.length - 1;
  $('#howto-next').querySelector('[data-i18n]').textContent = last ? (howtoNext ? t('letsPlay') : t('tryPractice')) : t('next');
  audio.say(t(s.key).replace(/[^\p{L}\p{N}\s.,!?']/gu, ''));
}
function howtoAdvance() {
  if (howtoStep < HOWTO.length - 1) { howtoStep++; drawHowto(); audio.play('tap'); return; }
  window.speechSynthesis && window.speechSynthesis.cancel();
  const next = howtoNext; howtoNext = null;
  if (next) next(); else needProfile(startPractice);
}

// ================================================================ SETTINGS
function openSettings() {
  settingsReturn = current === 'settings' ? settingsReturn : current;
  buildSettings();
  show('settings');
}
function buildSettings() {
  const body = $('#settings-body');
  body.innerHTML = '';
  const section = (icon, title) => { const p = el('div', 'card-panel'); p.appendChild(el('h3', null, `<span class="ic">${icon}</span> ${esc(title)}`)); body.appendChild(p); return p; };
  const tileRow = (parent, items, value, onPick, cls = '') => { const b = el('div', 'tiles ' + cls); parent.appendChild(b); tiles(b, items, value, onPick); };
  const slider = (parent, label, value, onInput) => {
    const w = el('label', 'slider', `<span>${esc(label)}</span>`);
    const r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = Math.round(value * 100);
    r.addEventListener('input', () => onInput(r.value / 100));
    r.addEventListener('change', () => audio.play('tap'));
    w.appendChild(r); parent.appendChild(w);
  };
  const onOff = (parent, label, value, onPick) => {
    parent.appendChild(el('h4', null, esc(label)));
    tileRow(parent, [{ value: true, label: t('on'), icon: '✅' }, { value: false, label: t('off'), icon: '⛔' }], value, onPick, 'small');
  };

  const g = section('🎨', t('graphics'));
  tileRow(g, [{ value: 'cartoon', label: t('cartoon'), icon: '🧸' }, { value: 'voxel', label: t('voxel'), icon: '🧱' }, { value: 'anime', label: t('anime'), icon: '🌸' }],
    settings.style, async v => { settings.style = v; saveSettings(); applyStyleClass(); await ensureRenderer(); }, 'big-tiles');
  g.appendChild(el('h4', null, esc(t('quality'))));
  tileRow(g, ['low', 'medium', 'high', 'auto'].map(q => ({ value: q, label: t(q), icon: { low: '🔋', medium: '⚖️', high: '💎', auto: '✨' }[q] })),
    settings.quality, v => { settings.quality = v; saveSettings(); fx.setQuality(effectiveQuality()); if (renderer) renderer.setQuality(effectiveQuality()); }, 'small');

  const a = section('🔊', t('sound'));
  slider(a, t('sound'), settings.sfx, v => { settings.sfx = v; saveSettings(); audio.setVolumes(settings.sfx, settings.music); });
  slider(a, t('music'), settings.music, v => { settings.music = v; saveSettings(); audio.setVolumes(settings.sfx, settings.music); });
  onOff(a, t('music'), settings.musicOn, v => { settings.musicOn = v; saveSettings(); v ? audio.startMusic() : audio.stopMusic(); });
  onOff(a, t('voice'), settings.voice, v => { settings.voice = v; saveSettings(); audio.voiceOn = v; if (v) audio.announce('B', 7); });

  const l = section('🌏', t('language'));
  tileRow(l, Object.entries(LANGS).map(([k, x]) => ({ value: k, label: x.label, icon: k === 'fil' ? '🇵🇭' : '🇬🇧' })), settings.lang,
    v => { settings.lang = v; saveSettings(); setLang(v); audio.lang = v; applyI18n(); buildSettings(); });

  const p = section('🎮', t('settings'));
  p.appendChild(el('h4', null, esc(t('hand'))));
  tileRow(p, [{ value: 'left', label: t('left'), icon: '🫲' }, { value: 'right', label: t('right'), icon: '🫱' }], settings.hand,
    v => { settings.hand = v; saveSettings(); document.body.classList.toggle('hand-left', v === 'left'); document.body.classList.toggle('hand-right', v === 'right'); }, 'small');
  onOff(p, t('autoDaub'), settings.autoDaub, v => { settings.autoDaub = v; saveSettings(); });
  onOff(p, t('hints'), settings.hints, v => { settings.hints = v; saveSettings(); });

  const gr = section('👨‍👩‍👧', t('parents'));
  gr.appendChild(el('h4', null, esc(t('reminder'))));
  tileRow(gr, [0, 20, 30, 45, 60].map(m => ({ value: m, label: m ? t('minutes', { n: m }) : t('off'), icon: m ? '⏰' : '⛔' })), settings.reminder,
    v => { settings.reminder = v; saveSettings(); playStart = Date.now(); }, 'small');
  gr.appendChild(el('h4', null, esc(t('server'))));
  const srv = el('input', 'text-in'); srv.value = settings.server; srv.placeholder = '192.168.1.20'; srv.autocomplete = 'off'; srv.spellcheck = false;
  srv.addEventListener('change', () => { settings.server = srv.value.trim().replace(/[^\w.:\/\-\[\]]/g, ''); saveSettings(); });
  gr.appendChild(srv);
  gr.appendChild(el('p', 'tiny muted', esc(t('serverHint'))));
  const rt = el('button', 'btn', `<span class="ic">🎓</span><span>${esc(t('resetTutorial'))}</span>`);
  tap(rt, () => { settings.tutorialSeen = false; saveSettings(); toast('✅'); });
  gr.appendChild(rt);
}

// ---------------------------------------------------------------- play-time reminder (parents)
let playStart = Date.now();
setInterval(async () => {
  if (!settings.reminder) return;
  const mins = (Date.now() - playStart) / 60000;
  if (mins >= settings.reminder) {
    playStart = Date.now();
    if (session && session.isLocal && view && view.status === 'playing') session.pause();
    await dialog(t('timeUp', { n: settings.reminder }), { yes: t('okay'), no: null, icon: '⏰' });
  }
}, 20000);

// ---------------------------------------------------------------- tab hidden / shown
document.addEventListener('visibilitychange', () => {
  const hidden = document.hidden;
  if (hidden) {
    audio.suspend();
    if (renderer) renderer.pause();
    if (session && session.isLocal && view && view.status === 'playing') session.pause();
    if (session && !session.isLocal) session.setBackground(true);
  } else {
    audio.resume();
    if (renderer) renderer.resume();
    if (session && !session.isLocal) session.setBackground(false);
    // Local games stay paused; the pause screen lets the child carry on when ready.
  }
});

// ================================================================ WIRING
function wire() {
  tap('#btn-tap', () => {
    audio.unlock();
    audio.play('join');
    if (settings.musicOn) audio.startMusic();
    const params = new URLSearchParams(location.search);
    const join = (params.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (join.length === 4) {
      history.replaceState(null, '', location.pathname);
      needProfile(() => joinRoom(join));
    } else if (!profile.name) openProfile(() => show('menu'));
    else show('menu');
  });

  tap('#btn-profile', () => openProfile());
  tap('#btn-dice', () => { $('#in-name').value = randomName(); audio.play('tap'); });
  tap('#btn-profile-ok', saveProfile);
  $('#in-name').addEventListener('keydown', e => { if (e.key === 'Enter') saveProfile(); });
  tap('#btn-settings', openSettings);
  tap('#btn-game-settings', openSettings);
  $$('[data-go]').forEach(b => tap(b, () => {
    audio.play('tap');
    const go = b.dataset.go;
    if (go === 'solo') needProfile(() => needTutorial(openSolo));
    else if (go === 'lan') needProfile(() => show('lan'));
    else if (go === 'howto') openHowto();
  }));
  tap('#btn-practice', () => needProfile(() => needTutorial(startPractice)));
  $$('[data-back]').forEach(b => tap(b, () => {
    audio.play('tap');
    if (current === 'settings') { show(settingsReturn === 'settings' ? 'menu' : settingsReturn); if (current === 'game') renderGame(); }
    else { window.speechSynthesis && window.speechSynthesis.cancel(); show('menu'); }
  }));
  tap('#btn-rejoin', () => { const s = loadSession(); if (s) needProfile(() => joinRoom(s.code, s)); });

  // solo
  tap('#bots-minus', () => { soloPrefs.bots = Math.max(1, soloPrefs.bots - 1); $('#bots-n').textContent = soloPrefs.bots; store.set('solo', soloPrefs); audio.play('tap'); });
  tap('#bots-plus', () => { soloPrefs.bots = Math.min(5, soloPrefs.bots + 1); $('#bots-n').textContent = soloPrefs.bots; store.set('solo', soloPrefs); audio.play('tap'); });
  tap('#btn-solo-go', startSolo);

  // LAN
  tap('#btn-host', hostRoom);
  tap('#btn-join', () => joinRoom($('#in-code').value));
  const codeIn = $('#in-code');
  codeIn.addEventListener('input', () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
  codeIn.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(codeIn.value); });

  // lobby
  tap('#btn-lobby-leave', async () => {
    if (await dialog(t('leaveRoom'), { icon: '🚪' })) { if (session) await session.leave(); endSession(); show('menu'); }
  });
  tap('#btn-addbot', () => session && session.addBot(lanPrefs.botLevel).catch(e => toast(errText(e))));
  tap('#btn-newcard', () => session && session.newCard().then(() => audio.play('daub')).catch(e => toast(errText(e))));
  tap('#btn-ready', () => session && view && session.setReady(!view.me.ready).then(() => audio.play('tap')).catch(e => toast(errText(e))));
  tap('#btn-start', () => session && session.start().catch(e => toast(errText(e))));

  // game — one delegated tap handler for the whole card (fast and reliable on every touch screen)
  onTap($('#card'), target => {
    const c = target.closest && target.closest('.cell');
    if (!c || !view) return;
    audio.unlock();
    document.body.classList.remove('kbd');
    const i = +c.dataset.i;
    focusCell = i;
    daub(i, !myMarks(view).has(i));
  });
  tap('#btn-bingo', claimBingo);
  tap('#btn-game-menu', () => leaveGame(true));
  tap('#btn-pause', () => session && session.pause());
  tap('#btn-resume', () => session && session.resume());
  tap('#btn-board', () => { renderBoard(); $('#board-ov').classList.remove('hidden'); });
  tap('#btn-board-close', () => $('#board-ov').classList.add('hidden'));
  tap('#board-ov', tg => { if (tg === $('#board-ov')) $('#board-ov').classList.add('hidden'); });

  // results
  tap('#btn-again', async () => {
    if (!session) return;
    try { await session.again(); if (session.isLocal) { resultsShown = -1; } } catch (e) { toast(errText(e)); }
  });
  tap('#btn-res-menu', () => leaveGame(false));

  // how-to
  tap('#howto-next', howtoAdvance);
  tap('#howto-prev', () => { if (howtoStep > 0) { howtoStep--; drawHowto(); } });

  // dialog
  tap('#dialog-yes', () => closeDialog(true));
  tap('#dialog-no', () => closeDialog(false));

  // keyboard / gamepad
  input.setHandlers({
    move(dx, dy) {
      if (!view) return;
      document.body.classList.add('kbd');
      const n = cardType(view.settings).size;
      let r = Math.floor(focusCell / n) + dy, c = (focusCell % n) + dx;
      r = (r + n) % n; c = (c + n) % n;
      focusCell = r * n + c;
      renderGame();
    },
    press() { if (view) daub(focusCell, !myMarks(view).has(focusCell)); },
    bingo: claimBingo,
    pause() { if (view && view.hostId === view.me.id) (view.paused ? session.resume() : session.pause()); },
    back() { if (!$('#board-ov').classList.contains('hidden')) $('#board-ov').classList.add('hidden'); else leaveGame(true); },
  });

  // iOS: make sure the very first touch anywhere unlocks sound (touchend/click count as a gesture).
  const unlockOnce = () => audio.unlock();
  document.addEventListener('touchend', unlockOnce, { capture: true, passive: true });
  document.addEventListener('click', unlockOnce, { capture: true });

  window.addEventListener('resize', () => { if (renderer) renderer.resize(); });
  window.addEventListener('orientationchange', () => setTimeout(() => { fx.resize(); if (renderer) renderer.resize(); }, 300));
}

// ================================================================ BOOT
function boot() {
  setLang(settings.lang);
  applyI18n();
  audio.lang = settings.lang;
  audio.voiceOn = settings.voice;
  audio.setVolumes(settings.sfx, settings.music);
  document.body.classList.toggle('hand-left', settings.hand === 'left');
  document.body.classList.toggle('hand-right', settings.hand !== 'left');
  installTouchGuards();
  fx.attach($('#fx'));
  applyStyleClass();
  refreshProfileChip();
  wire();
  requestAnimationFrame(uiLoop);
  // Warm up the chosen renderer quietly so the first game starts fast.
  setTimeout(() => ensureRenderer(), 300);
}

window.addEventListener('error', e => console.warn('Bingo error:', e.message));
window.addEventListener('unhandledrejection', e => { if (e.reason instanceof NetError) e.preventDefault(); });
boot();
// Exposed for quick debugging from the browser console.
window.__bingo = { get view() { return view; }, settings, CARD_TYPES, maxBall };
