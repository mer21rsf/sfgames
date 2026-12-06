// Card Hall — boot, menus, lobby, game screen and the solo / host / client loops.
import { GAMES, GAME_BY_ID } from './games/index.js?v=20261206b';
import { rank, suit, label, makeRng, clone, SUITS, SUIT_NAMES } from './games/cards.js?v=20261206b';
import { Session } from './game.js?v=20261206b';
import { BotRunner } from './ai.js?v=20261206b';
import { Net } from './net.js?v=20261206b';
import { Audio } from './audio.js?v=20261206b';
import { drawQR } from './qr.js?v=20261206b';
import { layoutTable } from './layout.js?v=20261206b';
import { Renderer2D } from './renderer2d.js?v=20261206b';
import { bindTap, bindKeys, preventZoom } from './input.js?v=20261206b';
import { t, L, setLang, getLang, LANGS } from './i18n.js?v=20261206b';
import { Social } from './social.js?v=20261206b';
import { cardCanvas } from './cardArt.js?v=20261206b';

// ---------------------------------------------------------------- helpers
const $ = s => document.querySelector(s);
// safe binder: a missing element (old cached page) must never stop the other buttons from working
const on = (sel, fn) => { const e = document.querySelector(sel); if (e) e.onclick = fn; else console.warn('missing', sel); };
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const AVATARS = ['🐱', '🐶', '🐼', '🦊', '🐰', '🐸', '🐵', '🦁', '🐯', '🐨', '🐷', '🦄', '🐲', '🐧', '🐙', '🦖'];
const COLORS = ['#e8743b', '#3b8fe8', '#d94f9a', '#1fa3a3', '#8a5ae8', '#2f9e6a', '#f0a020', '#e2334a'];
const BOTS = [['Bunso', '🐶'], ['Lola', '🐼'], ['Kuya', '🦊'], ['Ate', '🐨'], ['Tito', '🐯'], ['Ninang', '🐸'], ['Pogi', '🐵'], ['Ganda', '🦄']];
const ADJ = ['Happy', 'Speedy', 'Lucky', 'Sunny', 'Jolly', 'Brave', 'Bouncy', 'Sparkly', 'Mighty', 'Silly'];
const NOUN = ['Panda', 'Tiger', 'Kitten', 'Puppy', 'Dragon', 'Mango', 'Turtle', 'Bunny', 'Rocket', 'Ube'];
const randomName = () => ADJ[Math.floor(Math.random() * ADJ.length)] + NOUN[Math.floor(Math.random() * NOUN.length)];

// ---------------------------------------------------------------- settings
const DEFAULTS = {
  name: '', avatar: AVATARS[Math.floor(Math.random() * 8)], color: COLORS[Math.floor(Math.random() * COLORS.length)],
  style: '3d', quality: 'auto', sfx: 0.7, music: 0.25, diff: 1, lang: 'en', hand: 'right', server: '',
  breakMins: 0, seen: {}, easy: 'auto', chat: true, voice: true
};
let settings;
try { settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('cardhall.settings') || '{}') }; } catch { settings = { ...DEFAULTS }; }
if (!settings.name) settings.name = randomName();
const saveSettings = () => { try { localStorage.setItem('cardhall.settings', JSON.stringify(settings)); } catch { /* private mode */ } };
setLang(settings.lang);

// ---------------------------------------------------------------- app state
const audio = new Audio();
const net = new Net(settings.server);
const app = {
  mode: 'solo', gameId: null, session: null, bots: null, renderer: null, view: null, me: 0, viewer: 0,
  selected: new Set(), focus: -1, sortMode: 'game', localSeats: [], room: null, loops: {}, practice: false,
  resultsShown: false, version: -1, lastTurn: null, thinking: null, idle: {}, online: {}, lastErrN: 0,
  autoQ: (navigator.hardwareConcurrency || 4) >= 6 && (devicePixelRatio || 1) <= 2.5 ? 'high' : 'medium',
  started: Date.now(), dirty: false, lastPush: 0, lastAction: 0, seatMap: {}, setupOpts: {}
};
net.onStatus(on => banner(on ? '' : t('reconnecting')));

// ---------------------------------------------------------------- screens
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'scr-' + id));
  app.screen = id;
  if (id !== 'game' && app.renderer) app.renderer.pause();
}
function applyTexts() {
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  document.documentElement.lang = getLang() === 'fil' ? 'fil' : 'en';
  document.body.classList.toggle('left-hand', settings.hand === 'left');
}

let toastTimer;
function toast(msg, kind = '') {
  const e = $('#toast');
  e.textContent = msg; e.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.className = ''; }, 2600);
}
function banner(msg) { const b = $('#banner'); b.textContent = msg; b.classList.toggle('show', !!msg); }

// modal helpers
function modal(content, { dismiss = true, cls = '' } = {}) {
  const m = $('#modal'), s = $('#modal-sheet');
  s.className = 'sheet ' + cls; s.innerHTML = ''; s.append(content);
  m.classList.remove('hidden');
  m.onclick = e => { if (dismiss && e.target === m) closeModal(); };
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-sheet').innerHTML = ''; }
function choose(title, items) {      // items: [{label, value, icon}] -> Promise(value|null)
  return new Promise(res => {
    const list = h('div', { class: 'choices' }, items.map(it => h('button', { class: 'choice', onclick: () => { audio.play('click'); closeModal(); res(it.value); } }, it.icon ? h('span', { class: 'ci' }, it.icon) : null, h('span', {}, it.label))));
    modal(h('div', {}, h('h2', {}, title), list, h('button', { class: 'ghost', onclick: () => { closeModal(); res(null); } }, t('back'))));
  });
}

// small UI widgets
function stepper(value, min, max, onChange) {
  const span = h('span', { class: 'val' }, value);
  const set = v => { value = Math.max(min, Math.min(max, v)); span.textContent = value; onChange(value); };
  return h('div', { class: 'stepper' },
    h('button', { 'aria-label': '-', onclick: () => { audio.play('click'); set(value - 1); } }, '−'), span,
    h('button', { 'aria-label': '+', onclick: () => { audio.play('click'); set(value + 1); } }, '+'));
}
function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg' });
  options.forEach(([v, lab]) => {
    const b = h('button', { class: v === value ? 'on' : '', onclick: () => { audio.play('click'); value = v; [...wrap.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); onChange(v); } }, lab);
    wrap.append(b);
  });
  return wrap;
}
const field = (labelText, ctl, hint) => h('div', { class: 'field' }, h('label', {}, labelText), ctl, hint ? h('small', {}, hint) : null);
const diffOptions = () => [[0, '🐣 ' + t('diff0')], [1, '🙂 ' + t('diff1')], [2, '😎 ' + t('diff2')], [3, '🏆 ' + t('diff3')]];

// ---------------------------------------------------------------- menu & game picker
function profileChip() {
  const b = $('#btn-profile');
  b.innerHTML = '';
  b.append(h('span', { class: 'av', style: `background:${settings.color}` }, settings.avatar), h('span', {}, settings.name), h('span', { class: 'edit' }, '✏️'));
}

function showPicker(mode) {
  app.mode = mode;
  const grid = $('#game-grid'); grid.innerHTML = '';
  for (const g of GAMES) {
    if (mode === 'host' && g.maxPlayers < 2) continue;   // Solitaire is one-player
    grid.append(h('button', { class: 'game-card', style: `--c:${g.color}`, onclick: () => { audio.play('select'); pickGame(g.id); } },
      h('div', { class: 'gi' }, g.icon), h('div', { class: 'gn' }, L(g.name, g.fil)),
      h('div', { class: 'gd' }, L(g.desc, g.descFil)),
      h('div', { class: 'gp' }, `👥 ${g.minPlayers}–${g.maxPlayers}`)));
  }
  show('pick');
}

function pickGame(id) {
  app.gameId = id;
  if (app.mode === 'learn') return showHowTo(id, true);
  if (app.mode === 'host') return createRoom(id);
  showSetup(id);
}

function showHowTo(id, fromLearn = false, then = null) {
  const g = GAME_BY_ID[id];
  const steps = L(g.howTo, g.howToFil);
  let i = 0;
  const body = h('div', { class: 'howto' });
  const render = () => {
    body.innerHTML = '';
    body.append(
      h('div', { class: 'howto-icon', style: `background:${g.color}` }, g.icon),
      h('h2', {}, L(g.name, g.fil)),
      h('div', { class: 'step-dots' }, steps.map((_, k) => h('span', { class: k === i ? 'on' : '' }))),
      h('p', { class: 'step' }, h('b', {}, `${i + 1}. `), steps[i]),
      h('div', { class: 'row' },
        i > 0 ? h('button', { class: 'ghost', onclick: () => { i--; render(); } }, '◀ ' + t('back')) : null,
        i < steps.length - 1 ? h('button', { class: 'primary', onclick: () => { audio.play('click'); i++; render(); } }, t('next') + ' ▶') : null,
        i === steps.length - 1 && fromLearn ? h('button', { class: 'primary', onclick: () => { closeModal(); startPractice(id); } }, '💡 ' + t('practice')) : null,
        i === steps.length - 1 && then ? h('button', { class: 'primary', onclick: () => { closeModal(); then(); } }, '▶ ' + t('play')) : null,
        i === steps.length - 1 && !fromLearn && !then ? h('button', { class: 'primary', onclick: closeModal }, t('gotIt')) : null
      )
    );
  };
  render();
  modal(body);
  settings.seen[id] = true; saveSettings();
}

// ---------------------------------------------------------------- solo setup
function showSetup(id) {
  const g = GAME_BY_ID[id];
  const o = app.setupOpts[id] || { local: 1, cpu: Math.max(0, g.defaultPlayers - 1), diff: settings.diff, extra: {}, practice: false };
  app.setupOpts[id] = o;
  const box = $('#setup-body'); box.innerHTML = '';
  $('#setup-title').textContent = `${g.icon} ${L(g.name, g.fil)}`;
  const clampCpu = () => { o.cpu = Math.max(Math.max(0, g.minPlayers - o.local), Math.min(g.maxPlayers - o.local, o.cpu)); };
  clampCpu();
  const cpuWrap = h('div');
  const drawCpu = () => { cpuWrap.innerHTML = ''; cpuWrap.append(stepper(o.cpu, Math.max(0, g.minPlayers - o.local), g.maxPlayers - o.local, v => { o.cpu = v; })); };
  drawCpu();
  box.append(
    field('🤖 ' + t('computers'), cpuWrap),
    field('🎚️ ' + t('difficulty'), seg(diffOptions(), o.diff, v => { o.diff = v; settings.diff = v; saveSettings(); })),
    field('👫 ' + t('localPlayers'), stepper(o.local, 1, Math.min(4, g.maxPlayers), v => { o.local = v; clampCpu(); drawCpu(); }), t('localHint')),
    ...(g.options || []).map(op => field('⚙️ ' + L(op.label, op.fil), seg(op.values.map(([v, lab]) => [v, lab]), o.extra[op.key] ?? op.def, v => { o.extra[op.key] = v; }))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', ...(o.practice ? { checked: true } : {}), onchange: e => { o.practice = e.target.checked; } }), ' 💡 ' + t('practice'))
  );
  $('#btn-setup-start').onclick = () => {
    audio.play('select');
    const go = () => startSolo(id, o);
    if (!settings.seen[id]) showHowTo(id, false, go); else go();
  };
  show('setup');
}

function makePlayers(local, cpu, diff) {
  const ps = [{ name: settings.name, avatar: settings.avatar, color: settings.color, bot: false }];
  for (let i = 1; i < local; i++) ps.push({ name: `${t('players').replace(/s$/, '')} ${i + 1}`, avatar: AVATARS[(AVATARS.indexOf(settings.avatar) + i * 3) % AVATARS.length], color: COLORS[(COLORS.indexOf(settings.color) + i * 2 + 1) % COLORS.length], bot: false });
  const used = new Set(ps.map(p => p.name));
  for (let i = 0, k = 0; i < cpu; k++) {
    const [n, a] = BOTS[k % BOTS.length];
    const nm = used.has(n) ? n + ' ' + (k + 1) : n;
    used.add(nm);
    ps.push({ name: nm, avatar: a, color: COLORS[(k + 3) % COLORS.length], bot: true, diff });
    i++;
  }
  return ps;
}

function startPractice(id) {
  const g = GAME_BY_ID[id];
  startSolo(id, { local: 1, cpu: Math.max(g.minPlayers - 1, Math.min(2, g.maxPlayers - 1)), diff: 0, extra: {}, practice: true });
}

function startSolo(id, o) {
  if (app.room) leaveToMenu(true);
  updateSocialUI();
  stopAll();
  app.mode = 'solo'; app.gameId = id; app.practice = !!o.practice;
  const players = makePlayers(o.local, o.cpu, o.diff);
  app.lastSetup = { id, o };
  app.session = new Session({ gameId: id, players, opts: o.extra, onChange: onSessionChange });
  app.localSeats = players.map((p, i) => p.bot ? -1 : i).filter(i => i >= 0);
  app.viewer = 0; app.me = 0;
  app.bots = new BotRunner(app.session, seat => players[seat].bot ? players[seat].diff : null, onThinking);
  saveSolo();
  enterGame().then(() => { refreshLocal(); app.bots.tick(); });
}

// ---------------------------------------------------------------- the game screen
async function enterGame() {
  app.resultsShown = false; app.lastTurn = null; app.selected.clear(); app.solSel = null; app.version = -1; app.view = null; app.lastErrN = 0;
  closeModal();
  closePanels();
  show('game');
  const g = GAME_BY_ID[app.gameId];
  $('#g-title').textContent = `${g.icon} ${L(g.name, g.fil)}` + (app.room ? ` · ${app.room.code}` : '');
  $('#g-hint').style.display = app.mode === 'solo' && app.gameId !== 'pares' ? '' : 'none';
  if (!app.renderer) await makeRenderer();
  else { app.renderer.sprites.clear(); app.renderer.resume(); app.renderer.resize(); }
  watchFps();
}

function quality() { return settings.quality === 'auto' ? app.autoQ : settings.quality; }

async function makeRenderer() {
  if (app.renderer) { app.renderer.dispose(); app.renderer = null; }
  const host = $('#stage');
  const style = settings.style;
  document.body.classList.remove('style-3d', 'style-voxel', 'style-2d');
  document.body.classList.add('style-' + style);
  let r = null;
  if (style !== '2d') {
    try {
      const mod = style === 'voxel' ? await import('./rendererVoxel.js?v=20261206b') : await import('./renderer3d.js?v=20261206b');
      const Cls = style === 'voxel' ? mod.RendererVoxel : mod.Renderer3D;
      r = new Cls(host, { quality: quality() });
      await r.init();
    } catch (e) {
      console.warn('3D unavailable, using 2D', e);
      if (r && r.dispose) try { r.dispose(); } catch { /* ignore */ }
      host.querySelectorAll('canvas').forEach(c => c.remove());
      r = null;
      if (!app.warned3d) { toast(t('threeMissing'), 'warn'); app.warned3d = true; }
    }
  }
  if (!r) {
    r = new Renderer2D(host, { quality: quality(), cardStyle: style === 'voxel' ? 'voxel' : style === '2d' ? 'anime' : 'cartoon' });
    await r.init();
  }
  app.renderer = r;
  applyEasy();
  if (app.view) render(app.view);
}

function watchFps() {
  if (settings.quality !== 'auto' || app.fpsWatching) return;
  app.fpsWatching = true;
  let frames = 0; const t0 = performance.now();
  const step = () => {
    frames++;
    const el = performance.now() - t0;
    if (el < 5000) { requestAnimationFrame(step); return; }
    app.fpsWatching = false;
    const fps = frames / (el / 1000);
    const order = ['low', 'medium', 'high'];
    const i = order.indexOf(app.autoQ);
    if (fps < 38 && i > 0 && !document.hidden) { app.autoQ = order[i - 1]; app.renderer && app.renderer.setQuality(app.autoQ); if (app.view) render(app.view); }
  };
  requestAnimationFrame(step);
}

function sortedHand(view) {
  const hand = (view.hand || []).slice();
  if (app.sortMode === 'suit') hand.sort((a, b) => (suit(a) - suit(b)) || (rank(a) - rank(b)));
  else if (app.sortMode === 'rank') {
    const rv = c => view.game === 'pusoy' ? (rank(c) === 2 ? 15 : rank(c)) : view.game === 'tongits' && rank(c) === 14 ? 1 : rank(c);
    hand.sort((a, b) => (rv(a) - rv(b)) || (suit(a) - suit(b)));
  }
  return hand;
}

function render(view) {
  if (!view || !app.renderer) return;
  const prev = app.view;
  app.view = view;
  const me = view.me;
  const handNow = new Set(view.hand || []);
  for (const c of [...app.selected]) if (!handNow.has(c)) app.selected.delete(c);
  const lv = { ...view, hand: sortedHand(view) };
  if (app.focus >= 0 && lv.hand[app.focus] === undefined) app.focus = -1;
  const layout = layoutTable(lv, me, app.selected, app.renderer.box, { easy: isEasy(), solSel: app.solSel });
  if (app.focus >= 0) { const fc = lv.hand[app.focus]; const ct = layout.cards.find(c => c.key === 'c' + fc); if (ct) ct.glow = true; }
  app.renderer.setLayout(layout);
  app.layout = layout;
  drawOverlay(view, layout);
  drawBar(view);
  $('#g-msg').textContent = view.msg ? L(view.msg.en, view.msg.fil) : '';
  // turn notice
  const myTurn = view.turn === me && !view.over;
  if (myTurn && app.lastTurn !== me) {
    audio.play('turn');
    $('#scr-game').classList.add('my-turn'); setTimeout(() => $('#scr-game').classList.remove('my-turn'), 1200);
    if (app.practice) setTimeout(() => { if (app.view === view) showHint(true); }, 1200);
  }
  app.lastTurn = view.turn;
  // remote errors (LAN client)
  if (app.mode === 'client' && view.err && view.err.n !== app.lastErrN) { if (app.lastErrN !== 0 || prev) { toast(view.err.msg, 'err'); audio.play('error'); } app.lastErrN = view.err.n; }
  else if (view.err) app.lastErrN = view.err.n;
  // celebrations
  if (view.over && !app.resultsShown) {
    app.resultsShown = true;
    const humanWon = view.results && view.results[0] && (view.results[0].seat === me || (app.mode === 'solo' && app.localSeats.includes(view.results[0].seat)));
    setTimeout(() => { if (humanWon) { app.renderer.burst('confetti'); audio.play('win'); } else audio.play('lose'); }, 300);
    setTimeout(() => { if (app.view && app.view.game === view.game && app.view.over && app.screen === 'game') showResults(app.view); }, 1700);
  }
  if (!view.over && app.resultsShown) { app.resultsShown = false; closeModal(); }
}

function drawOverlay(view, layout) {
  const ov = $('#overlay'); ov.innerHTML = '';
  const r = app.renderer;
  for (const s of layout.seats) {
    if (s.mine) continue;
    const st = view.seats[s.seat]; if (!st) continue;
    const p = r.project(s.x, s.z);
    const thinking = app.thinking === s.seat && st.isTurn;
    const offline = app.online[s.seat] === false;
    const bub = bubbleFor(st.name);
    if (bub) ov.append(h('div', { class: 'bubble', style: `left:${p.x}px;top:${p.y - 26}px` }, bub));
    const maxW = s.w ? Math.max(70, s.w * (app.renderer.box.ppu || 40) - 8) : 0;   // never wider than its seat
    ov.append(h('div', { class: 'badge' + (thinking ? ' thinking' : '') + (st.isTurn ? ' turn' : '') + (st.out ? ' out' : '') + (st.winner ? ' win' : '') + (isTalking(st.name) ? ' talking' : '') + (maxW && maxW < 160 ? ' compact' : ''), style: `left:${p.x}px;top:${p.y}px;--pc:${st.color || '#888'}` + (maxW ? `;max-width:${maxW}px` : '') },
      h('div', { class: 'bav' }, st.avatar || '🙂'),
      h('div', { class: 'bt' },
        h('div', { class: 'bn' }, st.name, st.bot ? ' 🤖' : '', offline ? ` (${t('offline')})` : ''),
        h('div', { class: 'bi' }, view.grid ? '' : (st.count !== undefined && view.game !== 'pares' ? `🂠 ${st.count} ` : ''), st.info || '', st.extra ? ' · ' + st.extra : ''))));
  }
  for (const lab of layout.labels) {
    const p = r.project(lab.x, lab.z);
    const lw = lab.w ? `;max-width:${Math.max(30, lab.w * (r.box.ppu || 40))}px;overflow:hidden;text-overflow:ellipsis` : '';
    ov.append(h('div', { class: 'plabel' + (lab.small ? ' small' : ''), style: `left:${p.x}px;top:${p.y}px${lw}` }, L(lab.text, lab.textFil)));
  }
}

function drawBar(view) {
  const me = view.me, st = view.seats[me];
  const mb = $('#me-badge'); mb.innerHTML = '';
  const myBub = st ? bubbleFor(st.name) : null;
  if (st) mb.append(h('div', { class: 'badge mine' + (st.isTurn ? ' turn' : '') + (st.winner ? ' win' : '') + (isTalking(st.name) ? ' talking' : ''), style: `--pc:${st.color}` },
    myBub ? h('div', { class: 'bubble' }, myBub) : null,
    h('div', { class: 'bav' }, st.avatar), h('div', { class: 'bt' }, h('div', { class: 'bn' }, st.name), h('div', { class: 'bi' }, st.info || '', st.extra ? ' · ' + st.extra : ''))));
  $('#hand-info').textContent = view.handInfo ? L(view.handInfo.en, view.handInfo.fil) : (view.turn === me && !view.over ? t('yourTurn') : '');
  const bar = $('#g-buttons'); bar.innerHTML = '';
  (view.buttons || []).forEach((b, i) => {
    bar.append(h('button', { class: 'act' + (b.primary ? ' primary' : '') + (CONFIRM.includes(b.type) ? ' risky' : '') + (isArmed(b.type) ? ' armed' : ''), 'data-again': t('tapAgain') + ' ✓', title: `${i + 1}`, onclick: e => pressButton(b, e.currentTarget) }, h('span', { class: 'ai' }, b.icon), h('span', { class: 'al' }, L(b.label, b.fil))));
  });
  $('#g-sort').style.display = (view.hand || []).length > 2 ? '' : 'none';
}

// ---------------------------------------------------------------- player input
// Risky moves need a second tap so a slip of the finger on a phone can't do them.
// (The "tap again" note is a bubble above the button, so nothing on screen moves.)
const CONFIRM = ['discard', 'calldraw', 'fold', 'allin'];
let armed = null, armTimer = null;          // { type, until }
const isArmed = type => armed && armed.type === type && armed.until > Date.now();
async function pressButton(b, el) {
  const v = app.view; if (!v) return;
  audio.play('click');
  if (CONFIRM.includes(b.type) && el) {
    if (!isArmed(b.type)) {
      armed = { type: b.type, until: Date.now() + 2500 };
      document.querySelectorAll('#g-buttons .act.armed').forEach(x => x.classList.remove('armed'));
      el.classList.add('armed');
      clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; document.querySelectorAll('#g-buttons .act.armed').forEach(x => x.classList.remove('armed')); }, 2500);
      return;
    }
    armed = null; clearTimeout(armTimer);
  }
  const sel = [...app.selected];
  if (b.cards === 'one' && sel.length !== 1) { toast(t('selectOne')); audio.play('error'); return; }
  if (b.cards === 'many' && !sel.length) { toast(t('selectCards')); audio.play('error'); return; }
  const action = { type: b.type };
  if (b.cards !== 'none') action.cards = sel;
  if (b.pick === 'player') {
    const opts = v.seats.map((s, i) => ({ s, i })).filter(({ s, i }) => i !== v.me && s.count > 0 && !s.out);
    if (opts.length === 1) action.target = opts[0].i;
    else {
      const ch = await choose(t('pickPlayer') + (sel.length ? ` (${label(sel[0]).slice(0, -1)})` : ''), opts.map(({ s, i }) => ({ label: `${s.name} · 🂠 ${s.count}`, icon: s.avatar, value: i })));
      if (ch === null) return; action.target = ch;
    }
  } else if (b.pick === 'meld') {
    const ms = v.melds || [];
    const fit = ms;
    if (!fit.length) { toast('No melds on the table yet.'); return; }
    const ch = await choose(t('pickMeld'), fit.map(m => ({ label: `${v.seats[m.owner].name}: ${m.cards.map(label).join(' ')}`, icon: v.seats[m.owner].avatar, value: m.id })));
    if (ch === null) return; action.target = ch;
  } else if (b.pick === 'suitIf8') {
    if (sel.length === 1 && rank(sel[0]) === 8) {
      const ch = await choose(t('pickSuit'), [0, 1, 2, 3].map(s => ({ label: SUIT_NAMES[s], icon: SUITS[s], value: s })));
      if (ch === null) return; action.suit = ch;
    }
  } else if (b.pick === 'amount') {
    const amt = await chooseAmount(b);
    if (amt === null) return; action.amount = amt;
  }
  send(action);
}

function chooseAmount(b) {
  return new Promise(res => {
    let val = b.def;
    const out = h('div', { class: 'amount' }, val);
    const range = h('input', { type: 'range', min: b.min, max: b.max, step: b.step, value: val, oninput: e => { val = +e.target.value; out.textContent = val; } });
    const quick = h('div', { class: 'row' }, [['Min', b.min], ['½ Pot', b.def], ['Max', b.max]].map(([n, v]) => h('button', { class: 'ghost', onclick: () => { val = v; range.value = v; out.textContent = v; } }, n)));
    modal(h('div', {}, h('h2', {}, '⬆ ' + t('raiseTo')), out, range, quick,
      h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => { closeModal(); res(null); } }, t('back')), h('button', { class: 'primary', onclick: () => { closeModal(); res(val); } }, '⬆ ' + t('raiseTo') + ' ' + '✓'))));
  });
}

async function send(action) {
  if (app.mode === 'client') {
    try {
      await net.state('act', { code: app.room.code, token: app.room.token, action });
      app.selected.clear(); app.focus = -1; if (app.view) render(app.view);
    } catch (e) { toast(e.message, 'err'); }
    return;
  }
  const seat = app.mode === 'host' ? app.me : app.viewer;
  const r = app.session.apply(seat, action);
  if (!r.ok) { toast(r.error, 'err'); audio.play('error'); return; }
  app.selected.clear(); app.focus = -1;
}

function onTapStage(x, y) {
  audio.unlock();
  const v = app.view; if (!v || !app.renderer) return;
  const hit = app.renderer.hit(x, y);
  if (!hit) return;
  const myTurn = v.turn === v.me && !v.over;
  const btns = v.buttons || [];
  if (hit.kind === 'hand') {
    const c = hit.card;
    const cardBtns = btns.filter(b => b.cards !== 'none');
    const single = cardBtns.length > 0 && cardBtns.every(b => b.cards === 'one');
    if (single) {
      if (app.selected.has(c)) { const p = cardBtns.find(b => b.primary) || cardBtns[0]; pressButton(p); return; }
      app.selected.clear(); app.selected.add(c);
    } else if (app.selected.has(c)) app.selected.delete(c); else app.selected.add(c);
    app.focus = sortedHand(v).indexOf(c);
    audio.play('select'); render(v);
  } else if (hit.kind === 'cell') {
    if (myTurn && v.gridActive) send({ type: 'flip', cell: hit.i });
  } else if (hit.kind === 'pile') {
    if (hit.id === 'stock') { const b = btns.find(b => b.type === 'stock' || b.type === 'draw'); if (b) pressButton(b); return; }
    if (hit.id === 'discard') { const b = btns.find(b => b.type === 'take'); if (b && app.selected.size) { pressButton(b); return; } }
    zoomView(hit.id);                         // tap table cards to see them big
  } else if (hit.kind === 'meld') {
    const b = btns.find(b => b.type === 'sapaw');
    if (b && app.selected.size) send({ type: 'sapaw', cards: [...app.selected], target: hit.id });
    else zoomView('meld' + hit.id);
  } else if (hit.kind === 'zoom') zoomView('seat' + hit.seat);
  else if (hit.kind === 'sol') solTap(hit);
}

function onKey(k) {
  if (app.screen !== 'game' || !app.view || !$('#modal').classList.contains('hidden')) return;
  const v = app.view, hand = sortedHand(v);
  if (k === 'left' || k === 'right') { if (!hand.length) return; app.focus = app.focus < 0 ? 0 : (app.focus + (k === 'left' ? -1 : 1) + hand.length) % hand.length; render(v); }
  else if (k === 'select' && app.focus >= 0) { const c = hand[app.focus]; const single = (v.buttons || []).filter(b => b.cards !== 'none').every(b => b.cards === 'one'); if (single) { const had = app.selected.has(c); app.selected.clear(); if (!had) app.selected.add(c); } else if (app.selected.has(c)) app.selected.delete(c); else app.selected.add(c); audio.play('select'); render(v); }
  else if (k === 'primary') { const b = (v.buttons || []).find(b => b.primary) || (v.buttons || [])[0]; if (b) pressButton(b); }
  else if (k === 'clear') { app.selected.clear(); render(v); }
  else if (k === 'hint' && app.mode === 'solo') showHint();
  else if (k === 'sort') cycleSort();
  else if (k.startsWith('btn')) { const b = (v.buttons || [])[+k.slice(3) - 1]; if (b) pressButton(b); }
}

function cycleSort() {
  app.sortMode = { game: 'suit', suit: 'rank', rank: 'game' }[app.sortMode];
  toast(t('sort') + ': ' + { game: '★', suit: '♣♠♥♦', rank: '2→A' }[app.sortMode]);
  if (app.view) render(app.view);
}

function showHint(auto = false) {
  const ses = app.session, v = app.view;
  if (!ses || !v || v.turn !== v.me || v.over) { if (!auto) toast(t('waitTurn')); return; }
  if (ses.gameId === 'pares') { if (!auto) toast('🧠 Remember where the cards were!'); return; }
  let a;
  try { a = ses.mod.ai(clone(ses.state), app.viewer, 3, makeRng(Date.now() & 0xffff)); } catch { return; }
  const b = (v.buttons || []).find(x => x.type === a.type);
  if (ses.gameId === 'solitaire') {
    if (a.type === 'move') { app.solSel = a.from; render(v); toast('💡 ' + t('solHintMove'), 'hint'); }
    else toast('💡 ' + (a.type === 'draw' ? t('solHintDraw') : t('solHintStuck')), 'hint');
    return;
  }
  if (a.cards && a.cards.length) { app.selected = new Set(a.cards.map(Number)); render(v); }
  const tip = b ? L(b.label, b.fil) : a.type;
  toast(`💡 ${t('hint')}: ${a.cards && a.cards.length ? a.cards.map(label).join(' ') + ' → ' : ''}${tip}`, 'hint');
}

// ---------------------------------------------------------------- local / host session updates
function onSessionChange(r) {
  if (r.sound) audio.play(r.sound);
  if (app.mode === 'solo') saveSolo();
  if (app.mode === 'host') { app.dirty = true; refreshHost(); }
  else refreshLocal();
  if (app.bots) app.bots.tick();
}
function onThinking(seat, on) { app.thinking = on ? seat : null; if (app.view) drawOverlay(app.view, app.layout); }

function refreshLocal() {
  const ses = app.session; if (!ses) return;
  const turn = ses.state.turn;
  const hidden = ses.gameId !== 'pares';
  if (app.localSeats.includes(turn) && turn !== app.viewer && !ses.state.over) {
    if (app.localSeats.length > 1 && hidden) return curtain(turn);
    app.viewer = turn;
  }
  render(ses.view(app.viewer));
}

function curtain(seat) {
  const p = app.session.players[seat];
  render(app.session.view(-1));
  modal(h('div', { class: 'curtain', onclick: () => { audio.unlock(); closeModal(); app.viewer = seat; render(app.session.view(seat)); } },
    h('div', { class: 'cav', style: `background:${p.color}` }, p.avatar),
    h('h2', {}, `${t('passTo')} ${p.name}`), h('p', { class: 'big-emoji' }, '👉📱'), h('button', { class: 'primary big' }, t('tapReady'))), { dismiss: false, cls: 'full' });
}

function showResults(view) {
  const g = GAME_BY_ID[view.game];
  const res = view.results || [];
  const me = view.me;
  const iWon = res[0] && (res[0].seat === me || (app.mode === 'solo' && app.localSeats.length > 1 && app.localSeats.includes(res[0].seat)));
  const medals = ['🥇', '🥈', '🥉'];
  const list = h('div', { class: 'results' }, res.map(r => {
    const s = view.seats[r.seat];
    const stars = r.place === 1 ? '⭐⭐⭐' : r.place === 2 ? '⭐⭐' : '⭐';
    return h('div', { class: 'rrow' + (r.seat === me ? ' me' : '') },
      h('span', { class: 'rp' }, medals[r.place - 1] || r.place), h('span', { class: 'rav', style: `background:${s.color}` }, s.avatar),
      h('span', { class: 'rn' }, s.name, h('small', {}, r.note ? ' · ' + r.note : '')),
      h('span', { class: 'rs' }, `${r.score} ${L(view.scoreLabel, view.scoreFil)}`), h('span', { class: 'rst' }, stars));
  }));
  const btns = h('div', { class: 'row wrap' });
  if (app.mode === 'solo') btns.append(h('button', { class: 'primary big', onclick: () => { closeModal(); startSolo(app.lastSetup.id, app.lastSetup.o); } }, '🔁 ' + t('playAgain')));
  if (app.mode === 'host') {
    btns.append(h('button', { class: 'primary big', onclick: () => { closeModal(); hostPlayAgain(); } }, '🔁 ' + t('playAgain')));
    btns.append(h('button', { class: 'ghost', onclick: () => { closeModal(); hostBackToLobby(); } }, '🏠 ' + t('backLobby')));
  }
  if (app.mode === 'client') btns.append(h('p', { class: 'muted' }, t('waitingHost')));
  btns.append(h('button', { class: 'ghost', onclick: () => toMenu() }, '☰ ' + t('mainMenu')));
  modal(h('div', {}, h('div', { class: 'res-title' }, iWon ? t('youWin') : t('greatTry')), h('p', { class: 'muted' }, `${g.icon} ${L(g.name, g.fil)}`), list, btns), { dismiss: false });
}



// ---------------------------------------------------------------- Solitaire taps
// Tap a card → it jumps to the best place. If it can't, it gets selected; tap where it should go.
function solTap(hit) {
  const v = app.view; if (!v || v.over) return;
  if (hit.area === 'stock') { app.solSel = null; send({ type: 'draw' }); return; }
  const spot = { area: hit.area, i: hit.i, j: hit.j };
  if (app.solSel) {
    const from = app.solSel; app.solSel = null;
    const same = from.area === spot.area && from.i === spot.i && (from.area !== 'tab' || from.j === spot.j);
    if (!same && (spot.area === 'tab' || spot.area === 'found')) { send({ type: 'move', from, to: { area: spot.area, i: spot.i } }); return; }
    render(v); return;
  }
  if (hit.area === 'tab' && hit.j < 0) return;           // empty column, nothing selected
  const r = app.session ? app.session.apply(0, { type: 'auto', from: spot }) : { ok: false };
  if (!r.ok) { app.solSel = spot; audio.play('select'); toast(t('solPick')); render(v); }
}

// ---------------------------------------------------------------- easy view (phones)
function isEasy() {
  if (settings.easy === 'on') return true;
  if (settings.easy === 'off') return false;
  return Math.min(window.innerWidth, window.innerHeight) < 600;   // auto: phones
}
function applyEasy() {
  const on = isEasy();
  document.body.classList.toggle('easy', on);
  if (app.renderer && app.renderer.setEasy) app.renderer.setEasy(on);
}

// "Big view": every card on the table, large, in one pop-up (tap a pile/meld or the 🔍 button)
function zoomView(focus = '') {
  const v = app.view; if (!v) return;
  const style = settings.style === 'voxel' ? 'voxel' : settings.style === '2d' ? 'anime' : 'cartoon';
  const img = c => { const src = cardCanvas(c, style, 0.7, false); const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height; cv.getContext('2d').drawImage(src, 0, 0); return cv; };
  const secs = [];
  const sec = (key, title, cards) => { if (cards && cards.length) secs.push({ key, el: h('div', { class: 'zoom-sec' + (key === focus ? ' focus' : '') }, h('h3', {}, title), h('div', { class: 'zoom-cards' }, cards.map(img))) }); };
  (v.center || []).forEach(p => sec(p.id, L(p.label, p.labelFil), p.cards));
  (v.melds || []).forEach(m => sec('meld' + m.id, `${v.seats[m.owner].avatar} ${v.seats[m.owner].name} — meld`, m.cards));
  v.seats.forEach((st, i) => { if (st.revealed && st.revealed.length) sec('seat' + i, `${st.avatar} ${st.name}`, st.revealed); });
  if (v.grid) {   // Pares Pares: pairs each player found
    const by = {}; v.grid.cells.forEach(c => { if (c.st === 'gone') (by[c.by] = by[c.by] || []).push(c.c); });
    Object.entries(by).forEach(([seat, cs]) => sec('pairs' + seat, `${v.seats[seat].avatar} ${v.seats[seat].name} — ${t('pairsFound')}`, cs));
  }
  sec('hand', '🖐️ ' + t('yourHand'), sortedHand(v));
  if (!secs.length) { toast(t('nothingToZoom')); return; }
  secs.sort((a, b) => (b.key === focus) - (a.key === focus));
  modal(h('div', { style: `--zw:${window.innerWidth < 600 ? '21vw' : '104px'}` }, h('h2', {}, '🔍 ' + t('bigView')), secs.map(x => x.el),
    h('button', { class: 'primary', onclick: closeModal }, t('close'))), { cls: 'tall' });
}

// ---------------------------------------------------------------- chat + voice (LAN rooms only)
const QUICK = {
  en: ['👋 Hi!', '👍 Nice!', '😂', '😮', '🎉 Good game!', '⏰ Your turn!', '🙏 Wait lang', '😅 Oops', '❤️'],
  fil: ['👋 Hello!', '👍 Galing!', '😂', '😮', '🎉 Good game!', '⏰ Turno mo na!', '🙏 Sandali lang', '😅 Ay mali', '❤️']
};
app.chat = []; app.unread = 0; app.bubbles = {}; app.voice = []; app.speaking = {};
const social = new Social(net, {
  onChat: (msgs, first) => onChat(msgs, first),
  onVoice: members => { app.voice = members; updateSocialUI(); if (panelOpen('voice')) drawVoicePanel(); },
  onSpeaking: map => { app.speaking = map; if (app.view && app.layout && app.screen === 'game') { drawOverlay(app.view, app.layout); drawBar(app.view); } if (panelOpen('voice')) drawVoicePanel(); },
  onError: code => { if (code === 'mic-https') showMicHelp(); else if (code === 'mic-denied') toast(t('micDenied'), 'err'); else toast(code, 'err'); },
  onNeedTap: () => showTapToHear()
});
const panelOpen = n => !$('#' + n + '-panel').classList.contains('hidden');
function closePanels() { $('#chat-panel').classList.add('hidden'); $('#voice-panel').classList.add('hidden'); }

function startSocial() {
  if (!app.room || (!settings.chat && !settings.voice)) { social.stop(); updateSocialUI(); return; }
  social.start(app.room);
  updateSocialUI();
}
function stopSocial() {
  social.stop(); app.chat = []; app.unread = 0; app.bubbles = {}; app.voice = []; app.speaking = {};
  closePanels(); updateSocialUI();
}

function updateSocialUI() {
  const inRoom = !!app.room;
  document.querySelectorAll('#g-chat, #l-chat').forEach(b => { b.style.display = inRoom && settings.chat ? '' : 'none'; const d = b.querySelector('.dot'); d.textContent = app.unread > 9 ? '9+' : app.unread; d.classList.toggle('show', app.unread > 0); });
  document.querySelectorAll('#g-voice, #l-voice').forEach(b => { b.style.display = inRoom && settings.voice ? '' : 'none'; b.classList.toggle('in-voice', social.inVoice); b.textContent = social.inVoice ? '🎧' : '🎧'; });
  document.querySelectorAll('#g-mic, #l-mic').forEach(b => { b.style.display = inRoom && settings.voice && social.inVoice ? '' : 'none'; b.textContent = social.muted ? '🔇' : '🎤'; b.classList.toggle('live', !social.muted); });
}

function talkingNames() {
  const names = new Set();
  for (const m of app.voice) if (app.speaking[m.seat]) names.add(m.name);
  return names;
}
const isTalking = name => talkingNames().has(name);
function bubbleFor(name) { const b = app.bubbles[name]; return b && b.until > Date.now() ? b.text : null; }

function onChat(msgs, first) {
  for (const m of msgs) {
    app.chat.push(m);
    if (first) continue;
    const mine = m.seat === social.me;
    app.bubbles[m.name] = { text: m.text, until: Date.now() + 4500 };
    if (!mine && !panelOpen('chat')) { app.unread++; popChat(m); }
    if (!mine) audio.play('select');
  }
  if (app.chat.length > 120) app.chat = app.chat.slice(-120);
  if (panelOpen('chat')) renderChat();
  updateSocialUI();
  if (!first && app.view && app.layout && app.screen === 'game') { drawOverlay(app.view, app.layout); drawBar(app.view); setTimeout(() => { if (app.view && app.layout) { drawOverlay(app.view, app.layout); drawBar(app.view); } }, 4600); }
}

let popTimer;
function popChat(m) {
  const e = $('#chat-pop');
  e.textContent = `${m.avatar} ${m.name}: ${m.text}`;
  e.classList.add('show');
  clearTimeout(popTimer); popTimer = setTimeout(() => e.classList.remove('show'), 3500);
}

function openChat() {
  if (panelOpen('chat')) { closePanels(); return; }
  closePanels();
  $('#chat-panel').classList.remove('hidden');
  app.unread = 0; updateSocialUI();
  $('#chat-input').placeholder = t('chatPlaceholder');
  const q = $('#chat-quick'); q.innerHTML = '';
  (QUICK[getLang()] || QUICK.en).forEach(txt => q.append(h('button', { type: 'button', onclick: () => sendChat(txt) }, txt)));
  renderChat();
  if (!matchMedia('(pointer: coarse)').matches) $('#chat-input').focus();
}
function renderChat() {
  const list = $('#chat-list'); list.innerHTML = '';
  if (!app.chat.length) list.append(h('div', { class: 'chat-empty' }, t('chatEmpty')));
  for (const m of app.chat) {
    list.append(h('div', { class: 'msg' + (m.seat === social.me ? ' mine' : '') },
      h('span', { class: 'rav', style: `background:${m.color}` }, m.avatar || '🙂'),
      h('div', { class: 'mb' }, h('div', { class: 'mn' }, m.name), h('div', { class: 'mt' }, m.text))));
  }
  list.scrollTop = list.scrollHeight;
}
async function sendChat(text) {
  text = (text || '').trim(); if (!text) return;
  audio.play('click');
  try { await social.sendChat(text); } catch (e) { toast(e.message, 'err'); }
}

function openVoice() {
  if (panelOpen('voice')) { closePanels(); return; }
  closePanels();
  $('#voice-panel').classList.remove('hidden');
  drawVoicePanel();
}
function drawVoicePanel() {
  const list = $('#voice-list'); list.innerHTML = '';
  const talking = talkingNames();
  if (!app.voice.length) list.append(h('div', { class: 'muted' }, t('voiceNobody')));
  for (const m of app.voice) {
    list.append(h('div', { class: 'vm' + (talking.has(m.name) ? ' talking' : '') },
      h('span', { class: 'rav', style: `background:${m.color}` }, m.avatar || '🙂'),
      h('span', {}, m.name + (m.seat === social.me ? ` (${t('you')})` : '')),
      h('span', {}, m.muted ? '🔇' : (talking.has(m.name) ? '🗣️' : '🎤'))));
  }
  const note = $('#voice-note');
  note.textContent = !social.inVoice ? t('voiceNote') : (!social.canTalk ? t('micHttpsShort') : '');
  const mic = $('#voice-mic');
  mic.style.display = social.inVoice ? '' : 'none';
  mic.textContent = social.muted ? t('micOff') : t('micOn');
  mic.classList.toggle('live', !social.muted);
  $('#voice-join').textContent = social.inVoice ? t('leaveVoice') : t('joinVoice');
  $('#voice-join').classList.toggle('primary', !social.inVoice);
}
async function toggleVoiceJoin() {
  audio.unlock();
  if (social.inVoice) { await social.leaveVoice(); toast(t('leftVoice')); }
  else if (await social.joinVoice()) toast(t('joinedVoice'));
  updateSocialUI(); drawVoicePanel();
}
async function toggleMic() {
  if (!social.inVoice) { openVoice(); return; }
  const m = await social.setMuted(!social.muted);
  updateSocialUI(); if (panelOpen('voice')) drawVoicePanel();
  toast(m ? t('micOff') : t('micOn'));
}
function showMicHelp() {
  modal(h('div', {}, h('div', { class: 'big-emoji' }, '🎤🔒'), h('h2', {}, t('micHttpsTitle')), h('p', { style: 'text-align:left;font-size:18px' }, t('micHttps')),
    h('button', { class: 'primary', onclick: closeModal }, t('gotIt'))));
}
let tapAsked = 0;
function showTapToHear() {
  if (Date.now() - tapAsked < 15000) return;
  tapAsked = Date.now();
  modal(h('div', {}, h('div', { class: 'big-emoji' }, '🔊'), h('button', { class: 'primary big', onclick: () => { social.resumeAudio(); closeModal(); } }, t('tapHear'))));
}

// ---------------------------------------------------------------- LAN: rooms & lobby
function saveRoom() { try { sessionStorage.setItem('cardhall.room', JSON.stringify(app.room)); } catch { /* ignore */ } }
function clearRoom() { app.room = null; try { sessionStorage.removeItem('cardhall.room'); } catch { /* ignore */ } }

function showLan(prefill = '') {
  $('#join-code').value = prefill;
  show('lan');
  loadRooms();
}
async function loadRooms() {
  const list = $('#room-list');
  list.innerHTML = '<div class="muted">' + t('loading') + '</div>';
  try {
    const res = await net.room('list');
    list.innerHTML = '';
    if (!res.rooms.length) list.append(h('div', { class: 'muted' }, t('noRooms')));
    res.rooms.forEach(r => {
      const g = GAME_BY_ID[r.game];
      list.append(h('button', { class: 'room', onclick: () => joinRoom(r.code) },
        h('span', { class: 'ri' }, g ? g.icon : '🃏'), h('span', { class: 'rn' }, `${g ? L(g.name, g.fil) : r.game} · ${r.host}`),
        h('span', { class: 'rc' }, r.code), h('span', { class: 'rp' }, `👥 ${r.players}/${r.max}`)));
    });
  } catch (e) { list.innerHTML = ''; list.append(h('div', { class: 'muted' }, e.message)); }
}

async function createRoom(gameId) {
  if (gameActive() || app.room) await leaveToMenu(true);
  clearSolo();
  try {
    const res = await net.room('create', { game: gameId, name: settings.name, avatar: settings.avatar, color: settings.color });
    app.room = { code: res.code, token: res.token, seat: res.seat, host: true, game: gameId };
    app.gameId = gameId; saveRoom();
    app.lobbyOpts = { bots: 0, diff: settings.diff, extra: {} };
    showLobby();
  } catch (e) { toast(e.message, 'err'); }
}

async function joinRoom(code) {
  code = (code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { toast(t('code') + ': 4 letters', 'err'); return; }
  if ((gameActive() || app.room) && !(app.room && app.room.code === code)) await leaveToMenu(true);
  try {
    const res = await net.room('join', { code, name: settings.name, avatar: settings.avatar, color: settings.color });
    app.room = { code: res.code, token: res.token, seat: res.seat, host: res.host, game: res.game };
    app.gameId = res.game; saveRoom();
    audio.play('good');
    if (res.status === 'playing' || res.status === 'done') {
      if (res.host) return hostResume();
      return startClient();
    }
    showLobby();
  } catch (e) { toast(e.message, 'err'); audio.play('error'); }
}

function joinUrl() {
  const base = settings.server ? new URL(settings.server.replace(/\/?$/, '/'), location.href).href + 'CardHall.html' : location.origin + location.pathname;
  return base + '?join=' + app.room.code;
}

function showLobby() {
  stopAll();
  app.mode = app.room.host ? 'host' : 'client';
  const g = GAME_BY_ID[app.room.game];
  $('#lobby-game').textContent = `${g.icon} ${L(g.name, g.fil)}`;
  $('#lobby-code').textContent = app.room.code;
  const url = joinUrl();
  $('#lobby-url').textContent = url;
  try { drawQR($('#lobby-qr'), url, 5); } catch { /* too long */ }
  $('#lobby-tip').textContent = /localhost|127\.0\.0\.1/.test(url) ? t('shareTip') : t('lanNote');
  const hostBox = $('#lobby-host'); hostBox.innerHTML = '';
  if (app.room.host) {
    const o = app.lobbyOpts || (app.lobbyOpts = { bots: 0, diff: settings.diff, extra: {} });
    const push = () => net.room('update', { code: app.room.code, token: app.room.token, opts: o }).catch(() => {});
    hostBox.append(
      field('🤖 ' + t('bots'), stepper(o.bots, 0, g.maxPlayers - 1, v => { o.bots = v; push(); })),
      field('🎚️ ' + t('difficulty'), seg(diffOptions(), o.diff, v => { o.diff = v; push(); })),
      ...(g.options || []).map(op => field('⚙️ ' + L(op.label, op.fil), seg(op.values, o.extra[op.key] ?? op.def, v => { o.extra[op.key] = v; push(); })))
    );
    push();
  }
  $('#btn-lobby-start').style.display = app.room.host ? '' : 'none';
  $('#lobby-wait').style.display = app.room.host ? 'none' : '';
  show('lobby');
  startSocial();
  lobbyTick();
  app.loops.lobby = setInterval(lobbyTick, 1300);
}

async function lobbyTick() {
  try {
    const info = await net.room('info', { code: app.room.code, token: app.room.token });
    app.lobbyInfo = info;
    const g = GAME_BY_ID[info.game];
    const list = $('#lobby-players'); list.innerHTML = '';
    info.players.forEach(p => list.append(h('div', { class: 'lp' + (p.online ? '' : ' off') },
      h('span', { class: 'rav', style: `background:${p.color}` }, p.avatar || '🙂'), h('span', {}, p.name + (p.seat === app.room.seat ? ` (${t('you')})` : '') + (p.seat === 0 ? ' 👑' : '')),
      h('span', { class: 'muted' }, p.online ? '✅' : t('offline')))));
    const bots = info.opts && info.opts.bots || 0;
    for (let i = 0; i < bots; i++) list.append(h('div', { class: 'lp bot' }, h('span', { class: 'rav', style: `background:${COLORS[(i + 3) % 8]}` }, BOTS[i % 8][1]), h('span', {}, BOTS[i % 8][0] + ' 🤖'), h('span', { class: 'muted' }, t('diff' + (info.opts.diff ?? 1)))));
    $('#lobby-count').textContent = `👥 ${info.players.length + bots} / ${g.maxPlayers}`;
    if (!app.room.host && info.status === 'playing') startClient();
  } catch (e) {
    if (e.status === 404 || e.status === 403) { toast(e.message, 'err'); clearRoom(); leaveToMenu(); }
  }
}

async function hostStart() {
  const info = app.lobbyInfo; if (!info) return;
  const g = GAME_BY_ID[app.room.game];
  const o = app.lobbyOpts;
  const humans = info.players.slice().sort((a, b) => a.seat - b.seat);
  const total = humans.length + o.bots;
  if (total < g.minPlayers) { toast(t('needPlayers', { n: g.minPlayers }), 'err'); return; }
  if (total > g.maxPlayers) { toast(t('full'), 'err'); return; }
  const players = humans.map(p => ({ name: p.name, avatar: p.avatar || '🙂', color: p.color, bot: false, server: p.seat }));
  const used = new Set(players.map(p => p.name.toLowerCase()));
  for (let i = 0; i < o.bots; i++) { let [n, a] = BOTS[i % 8]; if (used.has(n.toLowerCase())) n += ' ' + (i + 1); players.push({ name: n, avatar: a, color: COLORS[(i + 3) % 8], bot: true, diff: o.diff }); }
  app.seatMap = {}; players.forEach((p, i) => { if (!p.bot) app.seatMap[p.server] = i; });
  try { await net.room('update', { code: app.room.code, token: app.room.token, opts: o, status: 'playing' }); } catch (e) { toast(e.message, 'err'); return; }
  const prevVersion = app.session ? app.session.version : 0;
  startHostSession(new Session({ gameId: app.room.game, players, opts: o.extra, onChange: onSessionChange }), prevVersion);
}

function startHostSession(session, prevVersion = 0) {
  stopAll();
  if (app.session && app.session !== session) app.session.dispose();
  app.mode = 'host'; app.gameId = session.gameId; app.session = session;
  if (prevVersion) session.version = prevVersion + 1;
  app.me = app.seatMap[app.room.seat] ?? 0;
  app.localSeats = [app.me]; app.viewer = app.me;
  app.bots = new BotRunner(session, seat => {
    const p = session.players[seat];
    if (p.bot) return p.diff;
    if (seat !== app.me && (app.idle[seat] || 0) > 40) return 1;   // went idle: computer helps
    return null;
  }, onThinking);
  app.dirty = true;
  enterGame().then(() => { refreshHost(); app.bots.tick(); });
  app.loops.host = setInterval(hostTick, 650);
  startSocial();
  hostTick();
}

function refreshHost() { if (app.session) render(app.session.view(app.me)); }

async function hostTick() {
  if (app.hostBusy || !app.room) return;
  app.hostBusy = true;
  try {
    const res = await net.state('actions', { code: app.room.code, token: app.room.token, after: app.lastAction });
    for (const p of res.players) {
      const g = app.seatMap[p.seat];
      if (g !== undefined) { app.online[g] = p.online; app.idle[g] = p.idle; }
    }
    for (const a of res.actions) {
      app.lastAction = Math.max(app.lastAction, a.id);
      const g = app.seatMap[a.seat];
      if (g === undefined || !a.action) continue;
      const r = app.session.apply(g, a.action);
      if (!r.ok) app.dirty = true;
    }
    app.bots && app.bots.tick();
    if (app.dirty || Date.now() - app.lastPush > 4000) {
      app.dirty = false; app.lastPush = Date.now();
      const views = {};
      for (const [srv, g] of Object.entries(app.seatMap)) views[srv] = app.session.view(g);
      await net.state('push', {
        code: app.room.code, token: app.room.token, version: app.session.version, views,
        hoststate: { saved: app.session.toJSON(), seatMap: app.seatMap, lastAction: app.lastAction, lobbyOpts: app.lobbyOpts },
        done: app.session.state.over
      });
    }
    banner('');
  } catch (e) {
    if (e.status === 404) { toast(e.message, 'err'); clearRoom(); leaveToMenu(); }
  } finally { app.hostBusy = false; }
  if (app.view) drawOverlay(app.view, app.layout);
}

async function hostResume() {
  try {
    const res = await net.state('hoststate', { code: app.room.code, token: app.room.token });
    if (!res.state || !res.state.saved) { showLobby(); return; }
    app.seatMap = res.state.seatMap; app.lastAction = res.state.lastAction || 0; app.lobbyOpts = res.state.lobbyOpts || { bots: 0, diff: 1, extra: {} };
    const s = new Session({ saved: res.state.saved, onChange: onSessionChange });
    startHostSession(s);
  } catch (e) { toast(e.message, 'err'); showLobby(); }
}

function hostPlayAgain() {
  const old = app.session;
  const fresh = new Session({ gameId: old.gameId, players: old.players, opts: old.opts, onChange: onSessionChange });
  startHostSession(fresh, old.version);
}
async function hostBackToLobby() {
  try { await net.room('update', { code: app.room.code, token: app.room.token, status: 'lobby' }); } catch { /* ignore */ }
  app.lastAction = 0;
  showLobby();
}

// ---------------------------------------------------------------- LAN: client
function startClient() {
  stopAll();
  app.mode = 'client';
  app.gameId = app.room.game;
  enterGame().then(() => { clientTick(); app.loops.client = setInterval(clientTick, 700); });
  startSocial();
}
async function clientTick() {
  if (app.clientBusy) return;
  app.clientBusy = true;
  try {
    const res = await net.state('get', { code: app.room.code, token: app.room.token, since: app.version });
    if (res.status === 'lobby') { showLobby(); return; }
    banner(res.hostOnline ? '' : t('hostAway'));
    if (res.view) {
      const changed = res.version !== app.version;
      if (changed && app.view && res.view.lastSeat !== res.view.me && res.view.msg) {
        if (res.view.version > app.version + 0) { /* sounds for other players' moves */ audio.play(res.view.over ? 'win' : 'play'); }
      }
      app.version = res.version; app.me = res.view.me;
      render(res.view);
    }
  } catch (e) {
    if (e.status === 404 || e.status === 403) { toast(e.message, 'err'); clearRoom(); leaveToMenu(); }
  } finally { app.clientBusy = false; }
}

// ---------------------------------------------------------------- leaving
function stopAll() {
  Object.values(app.loops).forEach(clearInterval); app.loops = {};
  if (app.bots) { app.bots.stop(); app.bots = null; }
  if (app.session && app.mode !== 'host') { app.session.dispose(); }
  app.hostBusy = false; app.clientBusy = false; app.thinking = null; banner('');
}
// Go to the main menu but KEEP the game running (Continue game brings you back).
function toMenu() { closeModal(); profileChip(); updateContinue(); show('menu'); }

function gameActive() { return !!(app.session || (app.room && app.mode === 'client')); }
function updateContinue() {
  const b = $('#m-continue'); if (!b) return;
  const solo = !app.session && !app.room && loadSolo();
  b.style.display = gameActive() || app.room || solo ? '' : 'none';
}
function continueGame() {
  audio.play('select');
  if (!gameActive() && !app.room) { const sv = loadSolo(); if (sv) return restoreSolo(sv); updateContinue(); return; }
  if (!app.view && app.room) { show('lobby'); return; }
  show('game');
  if (app.renderer) { app.renderer.resume(); app.renderer.resize(); }
  if (app.view) { render(app.view); if (app.view.over) showResults(app.view); }
}

// ---- solo games are saved on this device so a refresh or closed tab can continue
function saveSolo() {
  if (app.mode !== 'solo' || !app.session) return;
  try {
    if (app.session.state.over) { localStorage.removeItem('cardhall.solo'); return; }
    localStorage.setItem('cardhall.solo', JSON.stringify({ saved: app.session.toJSON(), lastSetup: app.lastSetup, localSeats: app.localSeats, viewer: app.viewer, practice: app.practice }));
  } catch { /* storage full or private mode */ }
}
function loadSolo() { try { return JSON.parse(localStorage.getItem('cardhall.solo') || 'null'); } catch { return null; } }
function clearSolo() { try { localStorage.removeItem('cardhall.solo'); } catch { /* ignore */ } }
function restoreSolo(sv) {
  stopAll();
  try {
    app.session = new Session({ saved: sv.saved, onChange: onSessionChange });
  } catch { clearSolo(); updateContinue(); return; }
  app.mode = 'solo'; app.gameId = app.session.gameId; app.lastSetup = sv.lastSetup; app.practice = !!sv.practice;
  app.localSeats = sv.localSeats || [0]; app.viewer = sv.viewer ?? 0; app.me = 0;
  const players = app.session.players;
  app.bots = new BotRunner(app.session, seat => players[seat].bot ? players[seat].diff : null, onThinking);
  enterGame().then(() => { refreshLocal(); app.bots.tick(); });
}

function quitGame() {
  modal(h('div', {}, h('h2', {}, t('quitAsk')), h('div', { class: 'row' },
    h('button', { class: 'ghost', onclick: closeModal }, t('back')),
    h('button', { class: 'primary', onclick: () => { closeModal(); leaveToMenu(); } }, '🚪 ' + t('quitGame')))));
}

async function leaveToMenu(silent = false) {
  if (app.mode === 'solo') clearSolo();
  if (app.room) {
    const r = app.room;
    if (app.mode === 'client' || (app.mode === 'host' && confirmLeaveHost())) net.room('leave', { code: r.code, token: r.token }).catch(() => {});
    clearRoom();
    stopSocial();
  }
  stopAll();
  if (app.session) { app.session.dispose(); app.session = null; }
  app.view = null; app.lastAction = 0; app.version = -1;
  if (app.renderer) app.renderer.sprites.clear();
  if (silent) return;
  closeModal(); profileChip(); updateContinue(); show('menu');
}
function confirmLeaveHost() { return true; }

function gameMenu() {
  const items = h('div', { class: 'choices' },
    h('button', { class: 'choice', onclick: () => { closeModal(); showHowTo(app.gameId); } }, h('span', { class: 'ci' }, '📖'), t('rules')),
    h('button', { class: 'choice', onclick: () => { closeModal(); zoomView(); } }, h('span', { class: 'ci' }, '🔍'), t('bigView')),
    h('button', { class: 'choice', onclick: () => { closeModal(); $('#g-sound').click(); toast(settings.sfx > 0.01 ? '🔊' : '🔇'); } }, h('span', { class: 'ci' }, settings.sfx > 0.01 ? '🔊' : '🔇'), t('soundToggle')),
    h('button', { class: 'choice', onclick: () => { closeModal(); openSettings(); } }, h('span', { class: 'ci' }, '⚙️'), t('settings')),
    app.mode === 'solo' ? h('button', { class: 'choice', onclick: () => { closeModal(); startSolo(app.lastSetup.id, app.lastSetup.o); } }, h('span', { class: 'ci' }, '🔁'), t('playAgain')) : null,
    app.mode === 'host' ? h('button', { class: 'choice', onclick: () => { closeModal(); hostBackToLobby(); } }, h('span', { class: 'ci' }, '🏠'), t('backLobby')) : null,
    h('button', { class: 'choice', onclick: () => toMenu() }, h('span', { class: 'ci' }, '🏠'), t('mainMenu')),
    h('button', { class: 'choice', onclick: () => { closeModal(); quitGame(); } }, h('span', { class: 'ci' }, '🚪'), t('quitGame')));
  modal(h('div', {}, h('h2', {}, t('menu')), items, h('button', { class: 'ghost', onclick: closeModal }, t('close'))));
}

// ---------------------------------------------------------------- settings
function openSettings() {
  const s = { ...settings };
  const nameIn = h('input', { type: 'text', maxlength: 14, value: s.name, oninput: e => { s.name = e.target.value.replace(/[<>"'`\\]/g, '').slice(0, 14); } });
  const avatars = h('div', { class: 'avatars' }, AVATARS.map(a => h('button', { class: 'avb' + (a === s.avatar ? ' on' : ''), onclick: e => { s.avatar = a; avatars.querySelectorAll('.avb').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, a)));
  const colors = h('div', { class: 'colors' }, COLORS.map(c => h('button', { class: 'cb' + (c === s.color ? ' on' : ''), style: `background:${c}`, 'aria-label': c, onclick: e => { s.color = c; colors.querySelectorAll('.cb').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } })));
  const vol = (v, f) => h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: v, oninput: e => f(+e.target.value) });
  const serverIn = h('input', { type: 'text', placeholder: 'http://192.168.1.10/', value: s.server, oninput: e => { s.server = e.target.value.trim(); } });
  const body = h('div', { class: 'settings' },
    h('h2', {}, '⚙️ ' + t('settings')),
    field(t('name'), h('div', { class: 'row' }, nameIn, h('button', { class: 'ghost', onclick: () => { s.name = randomName(); nameIn.value = s.name; } }, '🎲 ' + t('randomName')))),
    field(t('avatar'), avatars), field(t('color'), colors),
    field('🎨 ' + t('graphics'), seg([['3d', '🧸 ' + t('style3d')], ['voxel', '🧱 ' + t('styleVoxel')], ['2d', '✨ ' + t('style2d')]], s.style, v => { s.style = v; })),
    field('📶 ' + t('quality'), seg([['auto', t('qAuto')], ['low', t('qLow')], ['medium', t('qMed')], ['high', t('qHigh')]], s.quality, v => { s.quality = v; })),
    field('🔊 ' + t('sfx'), vol(s.sfx, v => { s.sfx = v; audio.setVolumes(v, s.music); audio.play('click'); })),
    field('🎵 ' + t('music'), vol(s.music, v => { s.music = v; audio.setVolumes(s.sfx, v); })),
    field('🎚️ ' + t('difficulty'), seg(diffOptions(), s.diff, v => { s.diff = v; })),
    field('🌐 ' + t('language'), seg(LANGS, s.lang, v => { s.lang = v; })),
    field('✋ ' + t('hand'), seg([['right', t('right')], ['left', t('left')]], s.hand, v => { s.hand = v; })),
    field('📱 ' + t('easyView'), seg([['auto', t('qAuto')], ['on', t('on')], ['off', t('off')]], s.easy, v => { s.easy = v; }), t('easyHint')),
    h('details', {}, h('summary', {}, '👨‍👩‍👧 ' + t('parents')),
      field('💬 ' + t('chat'), seg([[true, t('on')], [false, t('off')]], s.chat, v => { s.chat = v; })),
      field('🎧 ' + t('voice'), seg([[true, t('on')], [false, t('off')]], s.voice, v => { s.voice = v; })),
      field('⏰ ' + t('breakReminder'), seg([[0, t('off')], [20, '20 ' + t('minutes')], [30, '30'], [45, '45'], [60, '60']], s.breakMins, v => { s.breakMins = v; })),
      field('🖥️ ' + t('server'), serverIn, t('serverHint'))),
    h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: closeModal }, t('close')), h('button', { class: 'primary', onclick: async () => {
      const styleChanged = s.style !== settings.style || s.quality !== settings.quality;
      if (!s.name.trim()) s.name = randomName();
      settings = { ...settings, ...s }; saveSettings();
      setLang(settings.lang); applyTexts(); profileChip();
      audio.setVolumes(settings.sfx, settings.music);
      if (settings.music > 0.01) audio.startMusic(); else audio.stopMusic();
      net.setServer(settings.server);
      closeModal();
      applyEasy();
      if (!settings.voice && social.inVoice) await social.leaveVoice();
      if (!settings.chat) $('#chat-panel').classList.add('hidden');
      if (!settings.voice) $('#voice-panel').classList.add('hidden');
      startSocial();
      if (styleChanged && app.renderer) { await makeRenderer(); }
      if (app.view) render(app.view);
    } }, '✓ ' + t('save'))));
  modal(body, { cls: 'tall' });
}

// ---------------------------------------------------------------- boot
function boot() {
  applyTexts(); profileChip(); preventZoom();
  audio.setVolumes(settings.sfx, settings.music);
  const params = new URLSearchParams(location.search);
  const joinCode = (params.get('join') || '').toUpperCase();

  on('#btn-start', async () => {
    audio.unlock(); audio.play('magic');
    if (settings.music > 0.01) audio.startMusic();
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('cardhall.room') || 'null'); } catch { /* ignore */ }
    history.pushState({ cardhall: 1 }, '');
    if (saved && saved.code) {
      // came back after a refresh: rejoin the same room and seat
      toMenu();
      return joinRoom(saved.code);
    }
    if (joinCode) { toMenu(); showLan(joinCode); return joinRoom(joinCode); }
    toMenu();
  });
  on('#m-continue', continueGame);
  // Phone/browser Back button: never close the game — go to the menu instead
  window.addEventListener('popstate', () => {
    if (app.screen === 'splash') return;
    history.pushState({ cardhall: 1 }, '');
    if (!$('#modal').classList.contains('hidden')) { closeModal(); return; }
    if (app.screen !== 'menu') toMenu();
  });
  on('#btn-profile', () => openSettings());
  on('#m-cpu', () => { audio.play('select'); showPicker('solo'); });
  on('#m-lan', () => { audio.play('select'); showLan(); });
  on('#m-how', () => { audio.play('select'); showPicker('learn'); });
  on('#m-settings', () => openSettings());
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { audio.play('click'); if (b.dataset.back === 'menu') toMenu(); else show(b.dataset.back); }));
  on('#btn-pick-back', () => { audio.play('click'); if (app.mode === 'host' && !app.room) show('lan'); else toMenu(); });
  on('#btn-host', () => { audio.play('select'); showPicker('host'); });
  on('#btn-join', () => joinRoom($('#join-code').value));
  if ($('#join-code')) $('#join-code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(e.target.value); });
  on('#btn-refresh', loadRooms);
  on('#btn-lobby-start', () => { audio.play('select'); hostStart(); });
  on('#btn-lobby-leave', () => quitGame());
  on('#btn-copy', async () => { try { await navigator.clipboard.writeText($('#lobby-url').textContent); toast(t('copied')); } catch { toast($('#lobby-url').textContent); } });
  on('#g-menu', gameMenu);
  on('#g-settings', openSettings);
  on('#g-sound', () => {
    const on = settings.sfx > 0.01;
    settings.sfx = on ? 0 : 0.7; settings.music = on ? 0 : 0.25; saveSettings();
    audio.setVolumes(settings.sfx, settings.music);
    if (on) audio.stopMusic(); else { audio.unlock(); audio.startMusic(); }
    $('#g-sound').textContent = on ? '🔇' : '🔊';
  });
  if ($('#g-sound')) $('#g-sound').textContent = settings.sfx > 0.01 ? '🔊' : '🔇';
  on('#g-hint', () => showHint());
  on('#g-sort', cycleSort);
  on('#g-zoom', () => zoomView());
  ['#g-chat', '#l-chat'].forEach(id => on(id, () => { audio.play('click'); openChat(); }));
  ['#g-voice', '#l-voice'].forEach(id => on(id, () => { audio.play('click'); openVoice(); }));
  ['#g-mic', '#l-mic'].forEach(id => on(id, () => toggleMic()));
  on('#chat-close', closePanels); on('#voice-close', closePanels);
  on('#voice-join', toggleVoiceJoin); on('#voice-mic', toggleMic);
  on('#chat-pop', () => openChat());
  if ($('#chat-form')) $('#chat-form').addEventListener('submit', e => { e.preventDefault(); const i = $('#chat-input'); sendChat(i.value); i.value = ''; });
  updateSocialUI();
  let rt;
  if ($('#stage')) bindTap($('#stage'), onTapStage);
  if (window.ResizeObserver && $('#table-area')) new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (app.renderer && app.screen === 'game') { app.renderer.resize(); if (app.view) render(app.view); } }, 60); }).observe($('#table-area'));
  bindKeys(onKey);

  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { applyEasy(); if (app.renderer) { app.renderer.resize(); if (app.view) render(app.view); } }, 120); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { app.renderer && app.renderer.pause(); audio.suspend(); }
    else { if (app.screen === 'game' && app.renderer) app.renderer.resume(); audio.resume(); }
  });
  // parent break reminder
  setInterval(() => {
    if (!settings.breakMins) return;
    if (Date.now() - app.started >= settings.breakMins * 60000) {
      app.started = Date.now();
      modal(h('div', {}, h('div', { class: 'big-emoji' }, '🧃🤸'), h('h2', {}, t('breakTime')), h('button', { class: 'primary', onclick: closeModal }, t('gotIt'))));
    }
  }, 30000);
}

boot();
// for debugging in the browser console
window.CardHall = { app, settings: () => settings, send };
