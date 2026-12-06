// =====================================================================
//  Marble Race — main.js : boot, menus, state machine, glue
// =====================================================================
import { Race, NetView, DT } from './game.js';
import { buildTrack, WIDTHS, DEFAULT_WIDTH, sanitizeDef } from './tracks.js';
import { COLORS, DESIGNS, randomName, cleanName } from './data.js';
import { makeBots, LEVELS, Commentator } from './ai.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { drawQR } from './qr.js';
import { PhpTransport, HostTransport, RoomClient, discoverServer, IS_APP, setManualServer, cleanCode } from './net.js';
import { Editor, loadMyTracks, esc } from './editor.js';
import { t, setLang, applyI18n, ordinal } from './i18n.js';
import { Renderer2D } from './renderer2d.js';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('mr_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mr_' + k, JSON.stringify(v)); } catch { } },
};
const S = {
  style: store.get('style', 'real'), quality: store.get('quality', 'auto'), vol: store.get('vol', 0.9), music: store.get('music', 0.35),
  lang: store.get('lang', 'en'), hand: store.get('hand', 'right'), names: store.get('names', 1), reminder: store.get('reminder', 0),
  color: store.get('color', '#2f8bff'), design: store.get('design', 'swirl'), name: store.get('name', randomName()),
  width: store.get('width', DEFAULT_WIDTH), racers: store.get('racers', 8), level: store.get('level', 'normal'), trackId: store.get('trackId', 'map01'),
  bots: store.get('bots', 3), max: store.get('max', 16), seenHow: store.get('seenHow', false), muted: store.get('muted', false),
};
const save = k => store.set(k, S[k]);
setLang(S.lang);

// ------------------------------------------------------------------ globals
const sound = new Sound();
const user = { yaw: 0, pitch: 0, zoom: 1 };
let R = null, rStyle = null, Q = S.quality === 'auto' ? 'high' : S.quality;
let maps = [], tempDef = null;                 // tempDef: track being tested from the builder
let tk = null, view = null, playerId = 0, followId = 0;
let mode = 'menu', state = 'boot', camMode = 'me', speed = 1, paused = false;
let countT = 0, lastBeep = 9, resultsShown = false, doneAt = 0, comment = null, lbToken = null;
let transport = null, client = null, hostTr = null, lastRoom = null, raceSeedSeen = null, startAtLocal = 0, lastSnapPush = 0, netEvents = [], lastSnapAt = 0, finishSent = false;
let setupMode = 'solo', lanTimer = null, wakeLock = null, sessionStart = Date.now(), breaksShown = 0;

// ------------------------------------------------------------------ helpers
function toast(msg, ms = 1800) { const el = $('toast'); el.textContent = msg; el.style.display = 'block'; clearTimeout(el._h); el._h = setTimeout(() => el.style.display = 'none', ms); }
const SCREENS = ['menu', 'setup', 'lan', 'lobby', 'hud', 'board', 'settingsScr', 'editor'];
function show(...ids) {
  for (const s of SCREENS) $(s).style.display = 'none';
  for (const id of ids) $(id).style.display = ['setup', 'lobby'].includes(id) ? 'flex' : id === 'hud' ? 'block' : 'flex';
  if (!ids.includes('editor') && editor) editor.hide();
  $('results').style.display = 'none'; $('pause').style.display = 'none';
}
function nav(name) { try { history.pushState({ s: name }, ''); } catch { } }
function errMsg(e) { return t(e && e.code && t(e.code) !== e.code ? e.code : e && e.message && t(e.message) !== e.message ? e.message : 'offline'); }
function trackHash(def) { let h = 5381; const s = def.pieces.map(p => p.t).join(','); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'c' + (h >>> 0).toString(36); }
function boardKey(def) { return (def.custom ? trackHash(def) : def.id) + ':' + S.width; }
function getDef(id) {
  if (tempDef && tempDef.id === id) return tempDef;
  const m = maps.find(x => x.id === id); if (m) return m.def;
  const c = loadMyTracks().find(x => x.id === id); if (c) return c;
  return maps[0].def;
}
function myMeta() { return { name: S.name, color: S.color, design: S.design, me: true }; }

// ------------------------------------------------------------------ renderer
async function setRenderer(style) {
  if (R && rStyle === style) return;
  if (R) { try { R.dispose(); } catch { } R = null; }
  const stage = $('stage'); stage.innerHTML = '';
  let cv = document.createElement('canvas'); stage.appendChild(cv);
  let r = null;
  if (style !== 'anime') {
    try {
      const mod = style === 'voxel' ? await import('./rendererVoxel.js') : await import('./renderer3d.js');
      r = style === 'voxel' ? new mod.RendererVoxel(cv, { quality: Q }) : new mod.Renderer3D(cv, { quality: Q });
      await r.init();
    } catch (e) {
      console.warn('3D unavailable, using 2D:', e);
      toast(t('missing3d'), 6000); r = null; style = 'anime';
      stage.innerHTML = ''; cv = document.createElement('canvas'); stage.appendChild(cv);
    }
  }
  if (!r) { r = new Renderer2D(cv, { quality: Q }); await r.init(); }
  R = r; rStyle = style; R.labelsOn = !!S.names;
  resize();
  if (tk) { R.setTrack(tk); if (view) R.setRacers(view, playerId); }
}
function resize() { if (R) R.resize(innerWidth, innerHeight); }
addEventListener('resize', resize);

function setTrackDef(def, width = S.width) {
  tk = buildTrack(def, width);
  if (R) R.setTrack(tk);
  return tk;
}
function setView(v, pid) { view = v; playerId = pid; followId = pid; if (R) R.setRacers(view, playerId); }

// ------------------------------------------------------------------ picker
function buildPicker() {
  const taken = (mode === 'lan' && lastRoom) ? lastRoom.players.filter(p => p.seat !== (client && client.seat)).map(p => p.marble && p.marble.color) : [];
  $('colors').innerHTML = ''; $('designs').innerHTML = '';
  COLORS.forEach(c => {
    const b = document.createElement('button'); b.className = 'sw' + (c === S.color ? ' on' : ''); b.style.background = `radial-gradient(circle at 35% 30%, #fff8 0 8%, ${c} 40%)`;
    b.setAttribute('aria-label', 'color'); b.disabled = taken.includes(c);
    b.onclick = () => { S.color = c; save('color'); sound.tap(); buildPicker(); pickerChanged(); };
    $('colors').appendChild(b);
  });
  DESIGNS.forEach(d => {
    const b = document.createElement('button'); b.className = 'chip' + (d.id === S.design ? ' on' : '');
    b.innerHTML = `<i style="--c:${S.color};background:${d.ico}"></i>${S.lang === 'fil' ? d.fil : d.name}`;
    b.onclick = () => { S.design = d.id; save('design'); sound.tap(); buildPicker(); pickerChanged(); };
    $('designs').appendChild(b);
  });
  $('myName').textContent = S.name;
}
$('nameDice').onclick = () => { S.name = randomName(); save('name'); sound.pop(); buildPicker(); pickerChanged(); };
function movePicker(slot) { $(slot).appendChild($('picker')); buildPicker(); }
function pickerChanged() {
  if (view && view.marbles && view.marbles[playerId] && (state === 'pick' || state === 'lobby')) {
    Object.assign(view.marbles[playerId].meta, myMeta());
    if (R) R.refreshRacer(view, playerId);
  }
  if (mode === 'lan' && client && client.code) client.action('me', { marble: { color: S.color, design: S.design } }).catch(() => { });
}

// ------------------------------------------------------------------ menu (with a demo race behind it)
function demoRace() {
  const def = getDef(S.trackId);
  setTrackDef(def, S.width);
  const r = new Race(tk, (Math.random() * 1e9) | 0);
  makeBots(8, [], 'normal').forEach(b => r.addMarble(b));
  r.start();
  setView(r, 0); camMode = 'tv';
}
function toMenu() {
  leaveLanQuietly();
  mode = 'menu'; state = 'menu'; paused = false; speed = 1; releaseWake();
  sound.musicOn = false;
  show('menu'); demoRace();
}
$('mSolo').onclick = () => { sound.tap(); nav('setup'); openSetup('solo'); };
$('mLan').onclick = () => { sound.tap(); nav('lan'); openLan(); };
$('mBuild').onclick = () => { sound.tap(); nav('editor'); openEditor(); };
$('mBoard').onclick = () => { sound.tap(); nav('board'); openBoard(); };
$('mHow').onclick = () => { sound.tap(); openHow(); };
$('mSettings').onclick = () => { sound.tap(); nav('settings'); openSettings(); };

// ------------------------------------------------------------------ setup (solo + LAN host settings)
function trackChoices() {
  const list = maps.map(m => ({ id: m.id, name: m.name, icon: m.icon, color: m.color }));
  if (tempDef) list.push({ id: tempDef.id, name: tempDef.name, icon: '🧪', color: '#ff9f1a' });
  for (const c of loadMyTracks()) if (!tempDef || c.id !== tempDef.id) list.push({ id: c.id, name: c.name, icon: '🛠️', color: c.theme.palette[0] });
  return list;
}
function renderSetup() {
  $('trackCards').innerHTML = trackChoices().map(c => `<button class="tcard ${c.id === S.trackId ? 'on' : ''}" data-id="${esc(c.id)}" style="background:linear-gradient(150deg,${c.color},#1b2a6b)"><span class="ti">${c.icon}</span>${esc(c.name)}</button>`).join('');
  $('trackCards').querySelectorAll('.tcard').forEach(b => b.onclick = () => { S.trackId = b.dataset.id; save('trackId'); sound.tap(); renderSetup(); rebuildPick(); });
  $('widthChips').innerHTML = Object.entries(WIDTHS).map(([k, w]) => `<button class="chip ${k === S.width ? 'on' : ''}" data-k="${k}">${w.icon} ${w.label}</button>`).join('');
  $('widthChips').querySelectorAll('.chip').forEach(b => b.onclick = () => { S.width = b.dataset.k; save('width'); sound.tap(); renderSetup(); rebuildPick(); });
  $('levelChips').innerHTML = Object.entries(LEVELS).map(([k, l]) => `<button class="chip ${k === S.level ? 'on' : ''}" data-k="${k}">${l.icon} ${S.lang === 'fil' ? l.fil : l.label}</button>`).join('');
  $('levelChips').querySelectorAll('.chip').forEach(b => b.onclick = () => { S.level = b.dataset.k; save('level'); sound.tap(); renderSetup(); rebuildPick(); });
  const host = setupMode !== 'solo';
  $('racersLabel').textContent = host ? t('bots') : t('racers');
  $('racersVal').textContent = host ? S.bots : S.racers;
  $('maxRow').style.display = host ? '' : 'none'; $('maxVal').textContent = S.max;
  $('setupTitle').textContent = host ? '📡 ' + t('settings') : t('chooseTrack');
  $('setupGo').innerHTML = setupMode === 'solo' ? `🏁 ${t('race')}` : setupMode === 'host' ? `➕ ${t('create')}` : `✔ ${t('save')}`;
}
$('racersMinus').onclick = () => { if (setupMode === 'solo') { S.racers = Math.max(1, S.racers - 1); save('racers'); } else { S.bots = Math.max(0, S.bots - 1); save('bots'); } renderSetup(); rebuildPick(); };
$('racersPlus').onclick = () => { if (setupMode === 'solo') { S.racers = Math.min(10, S.racers + 1); save('racers'); } else { S.bots = Math.min(10, S.bots + 1); save('bots'); } renderSetup(); rebuildPick(); };
$('maxMinus').onclick = () => { S.max = Math.max(2, S.max - 1); save('max'); renderSetup(); };
$('maxPlus').onclick = () => { S.max = Math.min(16, S.max + 1); save('max'); renderSetup(); };

function rebuildPick() {
  setTrackDef(getDef(S.trackId), S.width);
  const r = new Race(tk, (Math.random() * 1e9) | 0);
  const n = setupMode === 'solo' ? S.racers : 1 + S.bots;
  const bots = makeBots(n - 1, [S.color], S.level);
  const slot = setupMode === 'solo' ? Math.floor(Math.random() * n) : 0;
  let bi = 0;
  for (let i = 0; i < n; i++) r.addMarble(i === slot ? myMeta() : bots[bi++]);
  setView(r, slot); camMode = 'me';
}
function openSetup(m) {
  setupMode = m; mode = m === 'solo' ? 'solo' : 'lan'; state = 'pick'; paused = false;
  show('setup'); movePicker('setupPickerSlot'); renderSetup(); rebuildPick(); user.yaw = 0; user.pitch = 0; user.zoom = 1;
}
$('setupBack').onclick = () => { sound.tap(); if (setupMode === 'solo') history.back(); else if (setupMode === 'hostEdit') enterLobbyScreen(); else openLan(); };
$('setupGo').onclick = async () => {
  sound.tap();
  if (setupMode === 'solo') return startSoloCountdown();
  const settings = roomSettings();
  try {
    if (setupMode === 'host') { await client.create(S.name, { color: S.color, design: S.design }, settings); afterJoin(); }
    else { await client.action('settings', { settings }); enterLobbyScreen(); }
  } catch (e) { toast(errMsg(e), 3000); }
};

// ------------------------------------------------------------------ solo race
function startSoloCountdown() {
  if (!view || view.started) rebuildPick();
  state = 'count'; countT = 3.999; lastBeep = 9; resultsShown = false; doneAt = 0; speed = 1; paused = false;
  show('hud'); hudForMode(); camMode = 'me'; followId = playerId; user.yaw = 0; user.pitch = 0; user.zoom = 1;
  comment = new Commentator(t); sound.musicOn = true; requestWake();
  lbToken = null; api('leaderboard', { action: 'start' }, 'POST').then(r => lbToken = r.token).catch(() => { });
}
function hudForMode() {
  $('spdBtn').style.display = mode === 'solo' ? '' : 'none';
  $('myDot').style.background = S.color; $('myState').textContent = t('getReady'); $('myPlace').textContent = '–';
  $('camLbl').textContent = t('myMarble'); $('netState').style.display = 'none';
  $('namesBtn').classList.toggle('off', !S.names);
}

// ------------------------------------------------------------------ HUD buttons
const CAMS = ['me', 'leader', 'tv', 'top', 'overview'];
const CAM_LABEL = { me: 'myMarble', leader: 'leader', tv: 'tv', top: 'top', overview: 'overview' };
function setCam(m) { camMode = m; if (m === 'me') followId = playerId; user.yaw = 0; user.pitch = 0; user.zoom = 1; $('camLbl').textContent = followId !== playerId && m === 'me' ? view.marbles[followId].meta.name : t(CAM_LABEL[m]); }
$('camBtn').onclick = () => { setCam(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]); };
$('topBtn').onclick = () => setCam(camMode === 'top' ? 'me' : 'top');
$('spdBtn').onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('spdLbl').textContent = speed + '×'; };
$('namesBtn').onclick = () => { S.names = S.names ? 0 : 1; save('names'); if (R) R.labelsOn = !!S.names; $('namesBtn').classList.toggle('off', !S.names); };
$('sndBtn').onclick = () => toggleMute();
function toggleMute() { S.muted = !S.muted; save('muted'); sound.setVolume(S.muted ? 0 : S.vol); $('sndBtn').textContent = S.muted ? '🔇' : '🔊'; }
if (document.fullscreenEnabled) $('fsBtn').style.display = '';
$('fsBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); };
$('pauseBtn').onclick = () => openPause();
function openPause() {
  if (!['count', 'race', 'done'].includes(state)) return;
  if (mode === 'solo') paused = true;
  $('resumeBtn').style.display = ''; $('restartBtn').style.display = mode === 'solo' ? '' : 'none';
  $('pause').style.display = 'flex';
}
$('resumeBtn').onclick = () => { paused = false; $('pause').style.display = 'none'; };
$('restartBtn').onclick = () => { $('pause').style.display = 'none'; rebuildPick(); startSoloCountdown(); };
$('quitBtn').onclick = () => { $('pause').style.display = 'none'; if (mode === 'lan') { leaveRoom(); } else toMenu(); };

// ------------------------------------------------------------------ results
function showResults(list) {
  resultsShown = true; releaseWake(); sound.musicOn = false;
  const me = view.marbles[playerId];
  const place = me.done ? me.place : list.findIndex(x => x.id === playerId) + 1;
  $('resTitle').textContent = place === 1 ? t('resWin') : place <= 3 ? t('resGood', ordinal(place)) : t('resTry', ordinal(place));
  $('resSub').textContent = place === 1 ? t('resSubWin') : t('resSub');
  if (place !== 1) sound.gentle();
  $('resList').innerHTML = list.map((m, i) => `<div class="r ${m.id === playerId ? 'me' : ''}"><b>${['🥇', '🥈', '🥉'][i] || (i + 1)}</b><span class="dot" style="background:${m.color}"></span>${esc(m.name)}<span class="t">${m.time ? m.time.toFixed(1) + 's' : '—'}</span></div>`).join('');
  const lanGuest = mode === 'lan' && client && !client.isHost;
  $('againBtn').style.display = lanGuest ? 'none' : '';
  $('changeBtn').style.display = mode === 'solo' ? '' : 'none';
  $('resMenuBtn').innerHTML = mode === 'lan' ? `🚪 ${t('leave')}` : `🏠 ${t('menu')}`;
  $('results').style.display = 'flex';
  // solo leaderboard
  if (mode === 'solo' && me.done && lbToken) {
    const def = getDef(S.trackId);
    api('leaderboard', { action: 'submit', token: lbToken, name: S.name, time: Math.round(me.time * 100) / 100, track: boardKey(def), trackName: def.name, racers: view.marbles.length }, 'POST').catch(() => { });
    lbToken = null;
  }
}
function resultRows() { return view.ranking().map(m => ({ id: m.id, name: m.meta.name, color: m.meta.color, time: m.done ? m.time : 0, place: m.place })); }
$('againBtn').onclick = () => { sound.tap(); $('results').style.display = 'none'; if (mode === 'lan') client.action('lobby').catch(e => toast(errMsg(e))); else { rebuildPick(); startSoloCountdown(); } };
$('changeBtn').onclick = () => { sound.tap(); openSetup('solo'); };
$('resMenuBtn').onclick = () => { sound.tap(); if (mode === 'lan') leaveRoom(); else toMenu(); };

// ------------------------------------------------------------------ server access (leaderboard, shared tracks)
async function ensureTransport() {
  if (transport) return transport;
  if (hostTr) return (transport = hostTr);
  const base = await discoverServer(pre => { $('lanStatus').textContent = t('searching', pre ? pre + '.x' : ''); });
  if (!base) throw Object.assign(new Error('offline'), { code: 'offline' });
  transport = new PhpTransport(base);
  return transport;
}
async function api(ep, params, method = 'POST') { const tr = await ensureTransport(); return tr.call(ep, params, method); }

// ------------------------------------------------------------------ LAN
async function openLan() {
  mode = 'lan'; state = 'lan';
  show('lan'); movePicker('lanPickerSlot');
  $('hostPhoneBtn').style.display = HostTransport.available() ? '' : 'none';
  $('roomList').innerHTML = `<div class="dim">…</div>`; $('lanStatus').textContent = '';
  if (!tk) demoRace(); camMode = 'overview';
  try {
    await ensureTransport();
    if (!client || client.tr !== transport) client = newClient(transport);
    $('lanStatus').textContent = '';
    refreshRooms(); clearInterval(lanTimer); lanTimer = setInterval(() => { if (state === 'lan') refreshRooms(); else clearInterval(lanTimer); }, 3000);
    const q = new URLSearchParams(location.search).get('room');
    if (q && !openLan.autoJoined) { openLan.autoJoined = true; $('joinCode').value = cleanCode(q); joinRoom(q); }
  } catch (e) { $('lanStatus').textContent = t('noServer'); $('roomList').innerHTML = ''; }
}
function newClient(tr) {
  const c = new RoomClient(tr);
  c.onRoom = room => handleRoom(room);
  c.onSnap = snap => { lastSnapAt = performance.now(); if (view instanceof NetView) view.push(snap, performance.now()); };
  c.onStatus = st => {
    const el = $('netState');
    if (st === 'reconnecting') { el.textContent = '📶 ' + t('reconnecting'); el.style.display = 'block'; }
    else if (st === 'ok') { el.style.display = 'none'; }
    else if (st === 'gone') { toast(t('roomGone'), 3000); client.code = null; openLan(); }
  };
  return c;
}
async function refreshRooms() {
  try {
    const rooms = await client.list();
    $('roomList').innerHTML = rooms.length ? rooms.map(r => `<div class="r" data-code="${esc(r.code)}"><b class="code" style="font-size:20px">${esc(r.code)}</b> ${esc(r.host || '')} · ${esc(r.track || '')}<span class="t">👥 ${r.players}/${r.max}</span></div>`).join('') : `<div class="dim">${t('noRooms')}</div>`;
    $('roomList').querySelectorAll('.r').forEach(el => el.onclick = () => joinRoom(el.dataset.code));
  } catch { $('roomList').innerHTML = `<div class="dim">${t('offline')}</div>`; }
}
$('joinCode').oninput = e => { e.target.value = cleanCode(e.target.value); };
$('joinBtn').onclick = () => joinRoom($('joinCode').value);
$('joinCode').onkeydown = e => { if (e.key === 'Enter') joinRoom($('joinCode').value); };
async function joinRoom(code) {
  code = cleanCode(code); if (code.length !== 4) return toast(t('joinCode') + '?');
  sound.tap();
  try { await ensureTransport(); if (!client) client = newClient(transport); await client.join(code, S.name, { color: S.color, design: S.design }); afterJoin(); }
  catch (e) { toast(errMsg(e), 3000); }
}
$('createBtn').onclick = async () => { sound.tap(); try { await ensureTransport(); if (!client) client = newClient(transport); openSetup('host'); } catch (e) { toast(errMsg(e), 3000); } };
$('hostPhoneBtn').onclick = () => {
  hostTr = hostTr || new HostTransport();
  if (!hostTr.start(8080)) return toast(t('offline'));
  transport = hostTr; client = newClient(hostTr);
  toast(t('hostPhoneOn', hostTr.address), 4000);
  openSetup('host');
};
$('lanBack').onclick = () => { sound.tap(); history.back(); };
function roomSettings() {
  const def = getDef(S.trackId);
  return { trackId: def.id, trackName: def.name, trackDef: { name: def.name, theme: def.theme.id || def.theme, pieces: def.pieces }, width: S.width, bots: S.bots, level: S.level, max: S.max };
}
function afterJoin() { clearInterval(lanTimer); history.replaceState({ s: 'lobby' }, ''); lastRoom = null; enterLobbyScreen(); }
function enterLobbyScreen() {
  state = 'lobby'; setupMode = 'host'; lobbySig = '';
  show('lobby'); movePicker('lobbyPickerSlot');
  $('lobbyCode').textContent = client.code;
  const url = (IS_APP ? '' : location.origin + location.pathname) + (IS_APP ? '' : '?room=' + client.code);
  $('lobbyUrl').textContent = IS_APP ? (hostTr ? hostTr.address : '') : url;
  try { if (!IS_APP) drawQR($('qr'), url, 280); $('qr').style.display = IS_APP ? 'none' : ''; } catch { $('qr').style.display = 'none'; }
  if (lastRoom) renderLobby(lastRoom);
  camMode = 'overview';
}
$('lobbyLeave').onclick = () => leaveRoom();
$('lobbyEdit').onclick = () => { if (!lastRoom) return; const st = lastRoom.settings; S.trackId = st.trackId; S.width = st.width; S.bots = st.bots; S.level = st.level; S.max = st.max; openSetup('hostEdit'); };
$('readyBtn').onclick = () => { const me = lastRoom && lastRoom.players.find(p => p.seat === client.seat); client.action('me', { ready: !(me && me.ready) }).catch(e => toast(errMsg(e))); };
$('startBtn').onclick = async () => {
  if (!lastRoom) return; sound.tap();
  const st = lastRoom.settings, humans = lastRoom.players.slice().sort((a, b) => a.seat - b.seat);
  const racers = humans.map(p => ({ name: p.name, color: p.marble.color, design: p.marble.design, seat: p.seat }));
  makeBots(Math.max(0, Math.min(st.bots, 16 - racers.length)), racers.map(r => r.color), st.level).forEach(b => racers.push({ ...b, seat: -1 }));
  try { await client.action('start', { seed: (Math.random() * 1e9) | 0, racers }); } catch (e) { toast(errMsg(e)); }
};
async function leaveRoom() { const c = client; releaseWake(); sound.musicOn = false; if (c && c.code) await c.leave(); lastRoom = null; raceSeedSeen = null; openLan(); }
function leaveLanQuietly() { if (client && client.code) client.leave(); lastRoom = null; raceSeedSeen = null; clearInterval(lanTimer); }

let lobbySig = '';
function renderLobby(room) {
  const me = room.players.find(p => p.seat === client.seat), isHost = room.hostSeat === client.seat;
  $('lobbyCount').textContent = `(${room.players.length}/${room.settings.max || 16})`;
  $('lobbyPlayers').innerHTML = room.players.map(p => `<div class="r ${p.seat === client.seat ? 'me' : ''}"><span class="dot" style="background:${p.marble ? p.marble.color : '#888'}"></span>${esc(p.name)}
    ${p.seat === room.hostSeat ? `<span class="badge gold">${t('host')}</span>` : ''}${p.seat === client.seat ? `<span class="badge">${t('you')}</span>` : ''}
    <span class="t">${p.online ? (p.ready || p.seat === room.hostSeat ? '✅' : '⏳') : '📴'}</span></div>`).join('');
  const st = room.settings, lv = LEVELS[st.level] || LEVELS.normal;
  $('lobbySettings').textContent = `🛤️ ${st.trackName} · ${(WIDTHS[st.width] || WIDTHS.wide).label} · 🤖 ${st.bots} ${lv.icon}`;
  $('lobbyEdit').style.display = isHost ? '' : 'none';
  $('startBtn').style.display = isHost ? '' : 'none';
  $('readyBtn').style.display = isHost ? 'none' : '';
  $('readyBtn').textContent = me && me.ready ? '✅ ' + t('readyQ') : '⏳ ' + t('notReady');
  $('readyBtn').classList.toggle('on', !!(me && me.ready));
  $('waitHost').style.display = isHost ? 'none' : '';
  // my color taken by someone else? pick a free one
  const taken = room.players.filter(p => p.seat !== client.seat).map(p => p.marble && p.marble.color);
  if (taken.includes(S.color)) { S.color = COLORS.find(c => !taken.includes(c)) || S.color; save('color'); pickerChanged(); toast(t('colorTaken')); }
  buildPicker();
  // background preview: the room's track with everyone's marble at the start
  const sig = JSON.stringify([st.trackDef, st.width, room.players.map(p => [p.name, p.marble])]);
  if (sig !== lobbySig && state === 'lobby') {
    lobbySig = sig;
    setTrackDef(sanitizeDef(st.trackDef), st.width);
    const r = new Race(tk, 1);
    room.players.slice().sort((a, b) => a.seat - b.seat).forEach(p => r.addMarble({ name: p.name, color: p.marble.color, design: p.marble.design, me: p.seat === client.seat }));
    setView(r, Math.max(0, room.players.slice().sort((a, b) => a.seat - b.seat).findIndex(p => p.seat === client.seat)));
    camMode = 'overview';
  }
}
function handleRoom(room) {
  lastRoom = room;
  if (room.status === 'lobby') {
    raceSeedSeen = null; finishSent = false;
    if (['count', 'race', 'done'].includes(state) || $('results').style.display === 'flex') { $('results').style.display = 'none'; enterLobbyScreen(); }
    if (state === 'lobby') renderLobby(room);
  } else if (room.status === 'racing' && room.race && raceSeedSeen !== room.race.seed) {
    startLanRace(room);
  } else if (room.status === 'results' && room.results && !resultsShown && ['race', 'done', 'count'].includes(state)) {
    state = 'done'; showResults(room.results);
  }
}
function startLanRace(room) {
  raceSeedSeen = room.race.seed; finishSent = false; resultsShown = false; doneAt = 0;
  const st = room.settings;
  setTrackDef(sanitizeDef(st.trackDef), st.width);
  const racers = room.race.racers.map(r => ({ ...r, me: r.seat === client.seat }));
  const pid = Math.max(0, racers.findIndex(r => r.seat === client.seat));
  if (client.isHost) { const r = new Race(tk, room.race.seed); racers.forEach(m => r.addMarble(m)); setView(r, pid); }
  else { setView(new NetView(tk, racers), pid); lastSnapAt = performance.now(); }
  startAtLocal = Date.now() + (room.race.startAt - client.serverNow());
  state = 'count'; lastBeep = 9; paused = false; netEvents = [];
  show('hud'); hudForMode(); camMode = 'me'; followId = pid; user.yaw = 0; user.pitch = 0; user.zoom = 1;
  comment = new Commentator(t); sound.musicOn = true; requestWake();
}

// ------------------------------------------------------------------ leaderboard screen
let boardTrack = 'map01', boardPeriod = 'today';
function openBoard() {
  mode = 'menu'; state = 'board'; show('board');
  $('boardTracks').innerHTML = maps.map(m => `<button class="chip ${m.id === boardTrack ? 'on' : ''}" data-id="${m.id}">${m.icon} ${esc(m.name)}</button>`).join('');
  $('boardTracks').querySelectorAll('.chip').forEach(b => b.onclick = () => { boardTrack = b.dataset.id; openBoard(); });
  $('boardWidths').innerHTML = Object.entries(WIDTHS).map(([k, w]) => `<button class="chip ${k === S.width ? 'on' : ''}" data-k="${k}">${w.icon} ${w.label}</button>`).join('');
  $('boardWidths').querySelectorAll('.chip').forEach(b => b.onclick = () => { S.width = b.dataset.k; save('width'); openBoard(); });
  $('tabToday').classList.toggle('on', boardPeriod === 'today'); $('tabAll').classList.toggle('on', boardPeriod === 'all');
  $('boardList').innerHTML = '<div class="dim">…</div>';
  api('leaderboard', { action: 'top', track: boardTrack + ':' + S.width, period: boardPeriod }, 'GET').then(r => {
    const rows = r.top || [];
    $('boardList').innerHTML = rows.length ? rows.map((x, i) => `<div class="r ${x.name === S.name ? 'me' : ''}"><b>${['🥇', '🥈', '🥉'][i] || i + 1}</b>${esc(x.name)}<span class="t">⏱ ${(+x.time).toFixed(2)}s</span></div>`).join('') : `<div class="dim">${t('noScores')}</div>`;
  }).catch(() => { $('boardList').innerHTML = `<div class="dim">${t('offline')}</div>`; });
}
$('tabToday').onclick = () => { boardPeriod = 'today'; openBoard(); };
$('tabAll').onclick = () => { boardPeriod = 'all'; openBoard(); };
$('boardBack').onclick = () => history.back();

// ------------------------------------------------------------------ settings screen
function chips(id, items, cur, onPick) {
  $(id).innerHTML = items.map(([v, label]) => `<button class="chip ${String(v) === String(cur) ? 'on' : ''}" data-v="${v}">${label}</button>`).join('');
  $(id).querySelectorAll('.chip').forEach(b => b.onclick = () => { onPick(b.dataset.v); sound.tap(); openSettings(); });
}
function openSettings() {
  state = 'settings'; show('settingsScr');
  chips('styleChips', [['real', '✨ ' + t('style_real')], ['voxel', '🧱 ' + t('style_voxel')], ['anime', '🎨 ' + t('style_anime')]], S.style, v => { S.style = v; save('style'); setRenderer(v); });
  chips('qualityChips', ['auto', 'high', 'medium', 'low'].map(q => [q, t('q_' + q)]), S.quality, v => { S.quality = v; save('quality'); Q = v === 'auto' ? 'high' : v; if (R) R.setQuality(Q, view); });
  chips('langChips', [['en', '🇬🇧 English'], ['fil', '🇵🇭 Filipino']], S.lang, v => { S.lang = v; save('lang'); setLang(v); applyI18n(); });
  chips('handChips', [['right', t('rightHand')], ['left', t('leftHand')]], S.hand, v => { S.hand = v; save('hand'); document.body.classList.toggle('lefty', v === 'left'); });
  chips('namesChips', [[1, '🏷️ ON'], [0, 'OFF']], S.names, v => { S.names = +v; save('names'); if (R) R.labelsOn = !!S.names; });
  chips('remChips', [[0, t('off')], [20, t('minutes', 20)], [30, t('minutes', 30)], [45, t('minutes', 45)], [60, t('minutes', 60)]], S.reminder, v => { S.reminder = +v; save('reminder'); });
  $('volSound').value = S.vol; $('volMusic').value = S.music;
  $('serverAddr').value = store.get('server_manual_ui', '');
}
$('volSound').oninput = e => { S.vol = +e.target.value; save('vol'); if (!S.muted) sound.setVolume(S.vol); };
$('volMusic').oninput = e => { S.music = +e.target.value; save('music'); sound.setMusic(S.music); };
$('serverSave').onclick = () => { const v = $('serverAddr').value.trim(); store.set('server_manual_ui', v); setManualServer(v); transport = null; client = null; toast('✔'); };
$('setBack').onclick = () => history.back();

// ------------------------------------------------------------------ how to play
let howStep = 0;
const HOW = [['🎨', 'how1'], ['🛤️', 'how2'], ['🏁', 'how3'], ['🎥', 'how4']];
function openHow() { howStep = 0; renderHow(); $('howScr').style.display = 'flex'; }
function renderHow() { const [ic, k] = HOW[howStep]; $('howIcon').textContent = ic; $('howText').textContent = t(k); $('howDots').innerHTML = HOW.map((_, i) => `<i class="${i === howStep ? 'on' : ''}"></i>`).join(''); $('howNext').textContent = howStep === HOW.length - 1 ? t('done') : t('next'); }
$('howNext').onclick = () => { sound.tap(); if (++howStep >= HOW.length) { $('howScr').style.display = 'none'; S.seenHow = true; save('seenHow'); } else renderHow(); };

// ------------------------------------------------------------------ track builder
let editor = null;
function openEditor(def) {
  mode = 'editor'; state = 'editor'; show('editor');
  editor.open(def);
  camMode = 'overview';
}
function initEditor() {
  editor = new Editor({ t, toast, sound }, {
    preview: def => { setTrackDef(def, S.width); const r = new Race(tk, 1); r.addMarble(myMeta()); setView(r, 0); return tk; },
    test: def => { tempDef = sanitizeDef(def); tempDef.id = def.id; S.trackId = def.id; openSetup('solo'); },
    share: def => api('tracks', { action: 'save', name: def.name, theme: def.theme.id || def.theme, pieces: def.pieces, author: S.name }),
    listShared: () => api('tracks', { action: 'list' }, 'GET').then(r => r.tracks || []),
    getShared: id => api('tracks', { action: 'get', id }, 'GET').then(r => r.track),
    close: () => history.back(),
  });
}

// ------------------------------------------------------------------ back button / history
addEventListener('popstate', () => {
  if (['count', 'race'].includes(state)) { nav('race'); openPause(); return; }
  if ($('howScr').style.display === 'flex') { $('howScr').style.display = 'none'; return; }
  if (state === 'lobby' || (mode === 'lan' && ['done'].includes(state))) { leaveRoom(); return; }
  if (state !== 'menu' && state !== 'boot') toMenu();
});

// ------------------------------------------------------------------ wake lock, visibility, break reminder
async function requestWake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { } }
function releaseWake() { try { wakeLock && wakeLock.release(); } catch { } wakeLock = null; }
let hiddenTimer = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    sound.suspend();
    if (mode === 'solo' && ['count', 'race'].includes(state)) paused = true;
    // LAN host keeps the race running in the background (slower timer) so guests aren't frozen
    if (mode === 'lan' && client && client.isHost && view instanceof Race) hiddenTimer = setInterval(() => logic(0.1, performance.now()), 100);
  } else {
    sound.resume(); clearInterval(hiddenTimer); hiddenTimer = null;
    if (mode === 'solo' && paused && ['count', 'race'].includes(state)) openPause();
    if (wakeLock === null && ['count', 'race'].includes(state)) requestWake();
  }
});
setInterval(() => {
  if (!S.reminder || ['count', 'race'].includes(state)) return;
  const mins = (Date.now() - sessionStart) / 60000;
  if (mins >= S.reminder * (breaksShown + 1)) { breaksShown++; $('breakText').textContent = t('breakText', Math.round(mins)); $('breakModal').style.display = 'flex'; sound.gentle(); }
}, 20000);
$('breakOk').onclick = () => { $('breakModal').style.display = 'none'; };

// ------------------------------------------------------------------ events → sound / toasts
let lastPop = 0;
function handleEvents() {
  if (!view.events.length) return;
  const L = R.listenerPos();
  for (const e of view.events) {
    const m = view.marbles[e.id]; if (!m) continue;
    const d = Math.hypot(m.pos[0] - L[0], m.pos[1] - L[1], m.pos[2] - L[2]), att = 1 / (1 + d * d * 0.03), mine = e.id === playerId;
    if (e.t === 'hit') { if (att > 0.04) sound.click(Math.min(1, e.v * 0.35) * att, !e.mm); if (e.v > 2.2 && R.popup && performance.now() - lastPop > 700 && att > .2) { lastPop = performance.now(); R.popup(e.id, '!'); } }
    else if (e.t === 'drop') { if (att > .05) sound.plunk(); if (mine) toast(t('downWhirl')); }
    else if (e.t === 'land') { if (att > .05) sound.thud(e.v); }
    else if (e.t === 'funnel') { if (mine) toast(t('whirlpool')); }
    else if (e.t === 'finish') {
      if (mine) { sound.fanfare(); R.confetti(); toast(e.place === 1 ? t('youWin') : t('youFinished', ordinal(e.place)), 2600); R.popup && R.popup(e.id, e.place === 1 ? '🏆' : '★'); }
      else if (e.place === 1) { sound.ding(); sound.cheer(); toast(t('wins', m.meta.name)); }
      else sound.ding();
    }
  }
  if (mode === 'lan' && client && client.isHost) netEvents.push(...view.events);
  view.events.length = 0;
}

// ------------------------------------------------------------------ rank HUD
let lastRankUI = 0;
function updateRankUI() {
  const rk = view.ranking(), small = innerWidth < 560;
  let rows = rk.map((m, i) => ({ m, i }));
  const meI = rows.findIndex(r => r.m.id === playerId);
  if (rows.length > (small ? 5 : 10)) { const n = small ? 4 : 9; rows = rows.slice(0, n).concat(meI >= n ? [rows[meI]] : [rows[n]]); }
  $('rank').innerHTML = rows.map(({ m, i }) => `<div class="r ${m.id === playerId ? 'me' : ''} ${m.id === followId && camMode === 'me' ? 'follow' : ''}" data-id="${m.id}">
    <span class="pos">${i + 1}</span><span class="dot" style="background:${m.meta.color}"></span><span class="nm">${esc(m.meta.name)}${m.id === playerId ? ' ⭐' : ''}</span>
    ${m.done ? `<span class="fin">🏁 ${m.time.toFixed(1)}s</span>` : m.mode === 'funnel' ? '<span class="fin">🌀</span>' : ''}</div>`).join('');
  $('rank').querySelectorAll('.r').forEach(el => el.onclick = () => { followId = +el.dataset.id; camMode = camMode === 'top' ? 'top' : 'me'; user.yaw = 0; $('camLbl').textContent = followId === playerId ? t('myMarble') : view.marbles[followId].meta.name; });
  const me = view.marbles[playerId], place = rk.indexOf(me) + 1;
  $('myPlace').textContent = ordinal(place);
  $('myState').textContent = me.done ? t('finished') : me.mode === 'funnel' ? t('inWhirl') : me.mode === 'drop' ? t('downHole') : state === 'count' ? t('getReady') : t('rolling');
}

// ------------------------------------------------------------------ main loop
let lastT = performance.now(), fpsAcc = 0, fpsN = 0, slowSecs = 0, acc = 0;
function logic(dt, now) {
  if (!view) return;
  if (state === 'menu') {
    acc += dt; let n = 0; while (acc >= DT && n < 20) { view.step(DT); n++; acc -= DT; } view.events.length = 0;
    if (view.allDone || view.time > 400) demoRace();
    return;
  }
  if (state === 'count' || state === 'race' || state === 'done') {
    const isNet = view instanceof NetView, lanHost = mode === 'lan' && client && client.isHost;
    // countdown
    if (state === 'count') {
      const left = mode === 'lan' ? (startAtLocal - Date.now()) / 1000 : (countT -= dt * (paused ? 0 : 1));
      const n = Math.ceil(left);
      if (n !== lastBeep && n >= 0 && n <= 3) { lastBeep = n; if (n > 0) sound.beep(false); }
      $('count').style.display = 'block'; $('count').textContent = n > 0 ? n : 'GO!';
      if (left <= 0 && (!isNet || view.started)) {
        state = 'race'; sound.beep(true); setTimeout(() => $('count').style.display = 'none', 700);
        if (!isNet) view.start();
      }
    }
    if (isNet) {
      view.update(performance.now());
      if (state === 'race' && performance.now() - lastSnapAt > 8000) { $('netState').textContent = '📶 ' + t('hostLeft'); $('netState').style.display = 'block'; }
    } else if (state !== 'count' && !paused) {
      acc += dt * speed; let n = 0;
      while (acc >= DT && n < 60) { view.step(DT); acc -= DT; n++; }
      if (acc > DT * 6) acc = 0;
    } else view.step(DT);
    handleEvents();
    if (lanHost && now - lastSnapPush > 100) { lastSnapPush = now; client.pushSnap(view.snapshot(netEvents)); netEvents = []; }
    // race end
    if (state !== 'count' && !resultsShown) {
      const me = view.marbles[playerId];
      if (comment) { const c = comment.update(view, dt, playerId); if (c) toast(c, 2000); }
      if (!doneAt && (view.allDone || (me.done && view.time - me.time > 15) || (view.finishOrder.length && view.time - view.marbles[view.finishOrder[0]].time > 40))) doneAt = now;
      if (doneAt && now - doneAt > 1800) {
        if (mode === 'solo') { state = 'done'; showResults(resultRows()); }
        else if (lanHost && !finishSent) { finishSent = true; client.pushSnap(view.snapshot(netEvents)); client.action('finish', { results: resultRows() }).catch(() => { finishSent = false; }); }
      }
    }
    return;
  }
  view.step(DT);
  view.events.length = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!R || !tk || !view || document.hidden) return;
  input.poll(dt);
  logic(dt, now);
  const camState = state === 'count' || state === 'race' || state === 'done' ? 'race' : state === 'pick' ? 'pick' : state === 'editor' ? 'editor' : 'race';
  const cm = ['menu', 'lan', 'lobby', 'board', 'settings'].includes(state) ? (state === 'menu' ? 'tv' : 'overview') : camMode;
  R.frame(view, dt * (paused ? 0 : 1), now, { mode: cm, followId: state === 'pick' ? playerId : followId, user, state: camState, speed });
  // continuous sound layers
  let roll = 0, whirl = 0, pitch = 0;
  if (['race', 'done'].includes(state) && !paused) {
    const L = R.listenerPos();
    for (const m of view.marbles) {
      const sp = Math.hypot(m.vel[0], m.vel[1], m.vel[2]), d = Math.hypot(m.pos[0] - L[0], m.pos[1] - L[1], m.pos[2] - L[2]), att = 1 / (1 + d * d * 0.05);
      if (m.mode === 'track' && sp > 0.15) roll += sp * att;
      if (m.mode === 'funnel') { whirl += sp * att; pitch = Math.max(pitch, 1 - m.r / tk.funnels[m.seg].Rf); }
    }
  }
  sound.update(roll, whirl, pitch);
  if (['count', 'race', 'done'].includes(state) && now - lastRankUI > 250) { lastRankUI = now; updateRankUI(); }
  // FPS + auto quality
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 1) {
    const fps = fpsN / fpsAcc; $('fps').textContent = Math.round(fps) + ' ' + t('fps') + ' · ' + Q;
    if (S.quality === 'auto' && state === 'race') {
      slowSecs = fps < 38 ? slowSecs + 1 : 0;
      if (slowSecs >= 3 && Q !== 'low') { Q = Q === 'high' ? 'medium' : 'low'; slowSecs = 0; R.setQuality(Q, view); }
    }
    fpsAcc = 0; fpsN = 0;
  }
}

// ------------------------------------------------------------------ boot
const input = new Input($('stage'), user, {
  camera: () => { if (['count', 'race', 'done'].includes(state)) $('camBtn').click(); },
  top: () => { if (['count', 'race', 'done'].includes(state)) $('topBtn').click(); },
  mute: () => toggleMute(), speed: () => { if (mode === 'solo' && state === 'race') $('spdBtn').click(); },
  menu: () => { if (['count', 'race'].includes(state)) openPause(); else if (state !== 'menu') history.back(); },
});

async function boot() {
  applyI18n();
  document.body.classList.toggle('lefty', S.hand === 'left');
  try {
    const idx = await (await fetch('MarbleRace/maps/index.json', { cache: 'no-store' })).json();
    maps = await Promise.all(idx.maps.map(async m => ({ ...m, def: (await import('../maps/' + m.file)).default })));
  } catch (e) { $('splashMsg').textContent = 'Could not load maps: ' + e.message; return; }
  maps.forEach(m => { m.def = { ...sanitizeDef(m.def), id: m.id, custom: false }; });
  initEditor();
  await setRenderer(S.style);
  demoRace();
  state = 'boot';
  $('splashMsg').textContent = t('ready');
  requestAnimationFrame(frame);
}
$('splashBtn').onclick = () => {
  sound.init(); sound.setVolume(S.muted ? 0 : S.vol); sound.setMusic(S.music); sound.tap();
  $('splash').style.display = 'none';
  history.replaceState({ s: 'menu' }, '');
  if (new URLSearchParams(location.search).get('room')) { nav('lan'); openLan(); }
  else { toMenu(); if (!S.seenHow) openHow(); }
};
$('sndBtn').textContent = S.muted ? '🔇' : '🔊';
boot();
