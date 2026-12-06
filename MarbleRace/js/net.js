// =====================================================================
//  Marble Race — net.js : LAN / online rooms
//
//  One small JSON protocol, two transports:
//   • PhpTransport  — talks to MarbleRace/api/*.php (Apache or IIS + PHP)
//   • HostTransport — APK: the host phone runs the room itself
//                     (LocalRoomServer, same protocol) and serves it to the
//                     other phones on the same Wi-Fi through the App
//                     Builder's AppHostBridge (see README).
//
//  The room creator's device is the "client of record": it runs the race
//  physics and streams snapshots; everyone else shows them smoothly.
//  Kids only ever type the 4-letter room code — never an address.
// =====================================================================

import { cleanName, DESIGNS } from './data.js';
import { PIECES, WIDTHS } from './tracks.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';        // no O/0, I/1
// --- input cleaning (same rules as api/config.php)
const cleanColor = c => /^#[0-9a-fA-F]{6}$/.test(String(c)) ? String(c).toLowerCase() : '#2f8bff';
const cleanMarble = m => ({ color: cleanColor(m && m.color), design: DESIGNS.some(d => d.id === (m && m.design)) ? m.design : 'swirl' });
const cleanTrackName = n => String(n || '').replace(/[^\p{L}\p{N} '!.-]/gu, '').slice(0, 24).trim() || 'My Track';
const cleanPieces = p => (Array.isArray(p) ? p : []).slice(0, 80).filter(x => x && PIECES[x.t]).map(x => ({ t: x.t }));
function cleanSettings(s = {}) {
  const d = s.trackDef || {};
  return {
    trackId: String(s.trackId || 'map01').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24), trackName: cleanTrackName(s.trackName),
    trackDef: { name: cleanTrackName(d.name), theme: ['rainbow', 'jungle', 'ice', 'candy'].includes(d.theme) ? d.theme : 'rainbow', pieces: cleanPieces(d.pieces) },
    width: WIDTHS[s.width] ? s.width : 'wide', bots: Math.max(0, Math.min(10, s.bots | 0)),
    level: ['easy', 'normal', 'hard', 'champion'].includes(s.level) ? s.level : 'normal', max: Math.max(2, Math.min(16, (s.max | 0) || 16)),
  };
}
export const genCode = () => Array.from({ length: 4 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join('');
export const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[O0I1]/g, '').slice(0, 4);
const LS = { get(k) { try { return localStorage.getItem('mr_' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('mr_' + k, v); } catch {} } };

export const IS_APP = !/^https?:$/.test(location.protocol) || /appassets\.androidplatform\.net/.test(location.hostname) || !!window.AppHostBridge;

// ------------------------------------------------------------------ PHP / HTTP transport
export class PhpTransport {
  constructor(base) { this.base = base; this.kind = 'php'; }
  async call(ep, params = {}, method = 'POST', timeout = 6000) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    try {
      let url = this.base + ep + '.php', opt = { method, signal: ctl.signal, cache: 'no-store' };
      if (method === 'GET') url += '?' + new URLSearchParams(params).toString();
      else { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(params); }
      const res = await fetch(url, opt);
      if (res.status === 204) return { same: true };
      const j = await res.json().catch(() => ({ error: 'bad_reply' }));
      if (!res.ok || j.error) throw Object.assign(new Error(j.error || 'http_' + res.status), { code: j.error || 'http' });
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error('timeout'), { code: 'offline' });
      if (e.code) throw e;
      throw Object.assign(new Error('offline'), { code: 'offline' });
    } finally { clearTimeout(timer); }
  }
}

// ------------------------------------------------------------------ in-memory room server
/** Same rules as api/*.php, in JS. Used by the host phone (APK) and for testing. */
export class LocalRoomServer {
  constructor() { this.rooms = new Map(); this.snaps = new Map(); }
  now() { return Date.now(); }
  cleanup() { const cut = this.now() - 6 * 3600e3; for (const [k, r] of this.rooms) if (r.created < cut) { this.rooms.delete(k); this.snaps.delete(k); } }
  bump(r) { r.ver++; r.updated = this.now(); }
  pub(r) {
    const now = this.now();
    return {
      code: r.code, status: r.status, ver: r.ver, hostSeat: r.hostSeat, settings: r.settings, race: r.race, results: r.results,
      players: r.players.map(p => ({ seat: p.seat, name: p.name, marble: p.marble, ready: p.ready, online: now - p.seen < 15000 })),
    };
  }
  auth(r, token) { const p = r && r.players.find(p => p.token === token); if (!p) throw new Error('not_in_room'); p.seen = this.now(); return p; }
  hostCheck(r) {   // move host to the next online player if the host vanished
    const now = this.now(), host = r.players.find(p => p.seat === r.hostSeat);
    if (!host || now - host.seen > 20000) {
      if (r.status === 'racing') { r.status = 'lobby'; r.race = null; this.bump(r); }
      const next = r.players.find(p => now - p.seen < 15000);
      if (next && next.seat !== r.hostSeat) { r.hostSeat = next.seat; this.bump(r); }
    }
  }
  handle(ep, q) {
    this.cleanup();
    const now = this.now(), r = q.code ? this.rooms.get(cleanCode(q.code)) : null;
    const tok = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    if (ep === 'ping') return { app: 'MarbleRace', ok: true, host: 'phone', now };
    if (ep === 'room') {
      const a = q.action;
      if (a === 'list') return { now, rooms: [...this.rooms.values()].filter(x => x.status === 'lobby').map(x => ({ code: x.code, host: (x.players.find(p => p.seat === x.hostSeat) || {}).name, players: x.players.length, max: x.settings.max, track: x.settings.trackName })) };
      if (a === 'create') {
        let code; do code = genCode(); while (this.rooms.has(code));
        const p = { seat: 0, name: cleanName(q.name), marble: cleanMarble(q.marble), ready: true, token: tok(), seen: now };
        this.rooms.set(code, { code, created: now, updated: now, ver: 1, status: 'lobby', hostSeat: 0, settings: cleanSettings(q.settings), players: [p], race: null, results: null });
        return { code, token: p.token, seat: 0, now };
      }
      if (!r) throw new Error('no_room');
      if (a === 'join') {
        q.name = cleanName(q.name); q.marble = cleanMarble(q.marble);
        const old = r.players.find(p => p.name === q.name && now - p.seen > 8000);
        if (old) { old.token = tok(); old.seen = now; old.marble = q.marble || old.marble; this.bump(r); return { code: r.code, token: old.token, seat: old.seat, now }; }
        if (r.players.some(p => p.name === q.name)) throw new Error('name_taken');
        const max = Math.min(16, +r.settings.max || 16);
        if (r.players.length >= max) throw new Error('room_full');
        const seat = Math.max(-1, ...r.players.map(p => p.seat)) + 1;
        const p = { seat, name: q.name, marble: q.marble, ready: false, token: tok(), seen: now };
        r.players.push(p); this.bump(r);
        return { code: r.code, token: p.token, seat, now };
      }
      const me = this.auth(r, q.token), isHost = me.seat === r.hostSeat;
      if (a === 'me') { if (q.marble) me.marble = cleanMarble(q.marble); if (q.ready != null) me.ready = !!q.ready; this.bump(r); return { ok: true, now }; }
      if (a === 'leave') { r.players = r.players.filter(p => p !== me); if (!r.players.length) this.rooms.delete(r.code); else { this.hostCheck(r); this.bump(r); } return { ok: true, now }; }
      if (!isHost) throw new Error('not_host');
      if (a === 'settings') { r.settings = cleanSettings(q.settings); this.bump(r); return { ok: true, now }; }
      if (a === 'start') { r.status = 'racing'; const racers = (Array.isArray(q.racers) ? q.racers : []).slice(0, 16).map(x => ({ name: cleanName(x.name), ...cleanMarble(x), seat: x.seat | 0, bot: !!x.bot, luck: Math.max(0.9, Math.min(1.1, +x.luck || 1)) }));
        if (!racers.length) throw new Error('bad_racers');
        r.race = { seed: q.seed | 0, racers, startAt: now + 4500 }; r.results = null; this.snaps.delete(r.code); this.bump(r); return { ok: true, now, startAt: r.race.startAt }; }
      if (a === 'finish') { r.status = 'results'; r.results = (Array.isArray(q.results) ? q.results : []).slice(0, 16).map(x => ({ id: x.id | 0, name: cleanName(x.name), color: cleanColor(x.color), time: Math.round(Math.max(0, +x.time || 0) * 100) / 100, place: x.place | 0 })); this.bump(r); return { ok: true, now }; }
      if (a === 'lobby') { r.status = 'lobby'; r.race = null; r.results = null; this.bump(r); return { ok: true, now }; }
      throw new Error('bad_action');
    }
    if (ep === 'state') {
      if (!r) throw new Error('no_room');
      const me = this.auth(r, q.token);
      if (q.snap != null) {
        if (q.method === 'POST') { if (me.seat !== r.hostSeat) throw new Error('not_host'); const s = this.snaps.get(r.code) || { sv: 0 }; this.snaps.set(r.code, { sv: s.sv + 1, snap: q.snap }); return { sv: s.sv + 1, now }; }
        const s = this.snaps.get(r.code); if (!s || s.sv <= +q.since) return { same: true, now };
        return { sv: s.sv, snap: s.snap, now };
      }
      this.hostCheck(r);
      if (r.ver <= +q.since) return { same: true, now };
      return { ver: r.ver, now, room: this.pub(r) };
    }
    throw new Error('bad_endpoint');
  }
}

/** APK host phone: runs LocalRoomServer and shares it on the Wi-Fi via the App Builder bridge. */
export class HostTransport {
  constructor(server) { this.server = server || new LocalRoomServer(); this.kind = 'host'; this.started = false; }
  static available() { return !!(window.AppHostBridge && window.AppHostBridge.startServer); }
  start(port = 8080) {
    if (this.started || !HostTransport.available()) return false;
    window.mrHostRequest = (reqId, method, path, query, body) => {
      let status = 200, out;
      try {
        const ep = (String(path).match(/(\w+)\.php/) || [])[1] || '';
        const q = Object.fromEntries(new URLSearchParams(query || ''));
        let b = {}; if (body) try { b = JSON.parse(body); } catch { }
        const res = this.server.handle(ep, { ...q, ...b, method });
        if (res.same) status = 204; out = res.same ? '' : JSON.stringify(res);
      } catch (e) { status = 400; out = JSON.stringify({ error: e.message }); }
      window.AppHostBridge.respond(reqId, status, 'application/json', out);
    };
    this.started = !!window.AppHostBridge.startServer(port, 'mrHostRequest');
    return this.started;
  }
  async call(ep, params = {}, method = 'POST') {
    try {
      const res = this.server.handle(ep, JSON.parse(JSON.stringify({ ...params, method })));
      return JSON.parse(JSON.stringify(res));                     // same shape as over HTTP
    } catch (e) { throw Object.assign(new Error(e.message), { code: e.message }); }
  }
  get address() { try { return window.AppHostBridge.getLocalIp() + ':8080'; } catch { return ''; } }
}

// ------------------------------------------------------------------ finding the server
async function ping(base, timeout = 900) {
  try { const j = await new PhpTransport(base).call('ping', {}, 'GET', timeout); return j && j.app === 'MarbleRace' ? base : null; } catch { return null; }
}
/**
 * Browser: the API is always next to the page (relative URL).
 * APK: last server used → quick parallel scan of the local /24 → (Advanced) manual address.
 */
export async function discoverServer(onProgress) {
  if (!IS_APP) return 'MarbleRace/api/';
  const manual = LS.get('server_manual');
  const cand = [];
  if (manual) cand.push(normBase(manual));
  const last = LS.get('server_last'); if (last) cand.push(last);
  for (const c of cand) { const ok = await ping(c); if (ok) { LS.set('server_last', ok); return ok; } }
  let prefixes = [];
  try { const ip = window.AppHostBridge && window.AppHostBridge.getLocalIp && window.AppHostBridge.getLocalIp(); if (ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) prefixes.push(ip.split('.').slice(0, 3).join('.')); } catch { }
  for (const p of ['192.168.1', '192.168.0', '192.168.254', '192.168.18', '192.168.100', '10.0.0']) if (!prefixes.includes(p)) prefixes.push(p);
  for (const pre of prefixes) {
    onProgress && onProgress(pre);
    const bases = [];
    for (let i = 1; i < 255; i++) { bases.push(`http://${pre}.${i}/MarbleRace/api/`); bases.push(`http://${pre}.${i}:8080/MarbleRace/api/`); }
    const found = await scan(bases, 48);
    if (found) { LS.set('server_last', found); return found; }
  }
  return null;
}
function normBase(addr) {
  let a = String(addr).trim(); if (!/^https?:\/\//.test(a)) a = 'http://' + a;
  a = a.replace(/\/+$/, ''); if (!/MarbleRace\/api$/.test(a)) a += '/MarbleRace/api';
  return a + '/';
}
async function scan(bases, conc) {
  let i = 0, found = null;
  const worker = async () => { while (!found && i < bases.length) { const b = bases[i++]; const ok = await ping(b, 700); if (ok && !found) found = ok; } };
  await Promise.all(Array.from({ length: conc }, worker));
  return found;
}
export function setManualServer(addr) { LS.set('server_manual', addr ? addr : ''); }

// ------------------------------------------------------------------ room client
export class RoomClient {
  constructor(transport) {
    this.tr = transport; this.code = null; this.token = null; this.seat = -1; this.room = null;
    this.ver = 0; this.sv = 0; this.offset = 0; this.alive = false; this.fails = 0;
    this.onRoom = () => {}; this.onSnap = () => {}; this.onStatus = () => {};
  }
  get isHost() { return this.room ? this.room.hostSeat === this.seat : this.seat === 0; }
  serverNow() { return Date.now() + this.offset; }
  async req(ep, params, method = 'POST') {
    const t0 = Date.now();
    const res = await this.tr.call(ep, { ...params, code: params.code || this.code, token: this.token }, method);
    if (res && res.now) { const t1 = Date.now(), est = res.now - (t0 + t1) / 2; this.offset = this.offset ? this.offset * 0.8 + est * 0.2 : est; }
    return res;
  }
  async list() { return (await this.req('room', { action: 'list' }, 'GET')).rooms || []; }
  async create(name, marble, settings) { const r = await this.req('room', { action: 'create', name, marble, settings }); this.code = r.code; this.token = r.token; this.seat = r.seat; this.start(); return r; }
  async join(code, name, marble) { const r = await this.req('room', { action: 'join', code: cleanCode(code), name, marble }); this.code = r.code; this.token = r.token; this.seat = r.seat; this.start(); return r; }
  async action(action, extra = {}) { const r = await this.req('room', { action, ...extra }); this.kick(); return r; }
  async leave() { this.alive = false; try { await this.req('room', { action: 'leave' }); } catch { } this.code = null; this.room = null; }

  start() { this.alive = true; this.ver = 0; this.sv = 0; this.loop(); this.snapLoop(); }
  kick() { this.ver = Math.min(this.ver, (this.room && this.room.ver) || 0); clearTimeout(this.t1); this.loop(); }
  racing() { return this.room && this.room.status === 'racing'; }

  async loop() {
    clearTimeout(this.t1); if (!this.alive) return;
    try {
      const r = await this.req('state', { since: this.ver }, 'GET');
      if (this.fails) { this.fails = 0; this.onStatus('ok'); }
      if (!r.same && r.room) { this.ver = r.ver; this.room = r.room; this.onRoom(r.room); }
    } catch (e) {
      if (e.code === 'not_in_room' || e.code === 'no_room') { this.alive = false; this.onStatus('gone'); return; }
      this.fails++; this.onStatus('reconnecting');
    }
    const base = this.racing() ? 1000 : 800;
    this.t1 = setTimeout(() => this.loop(), base + Math.random() * 300 - 150 + Math.min(this.fails, 5) * 500);
  }
  async snapLoop() {
    clearTimeout(this.t2); if (!this.alive) return;
    if (this.racing() && !this.isHost) {
      try { const r = await this.req('state', { snap: 1, since: this.sv }, 'GET'); if (!r.same && r.snap) { this.sv = r.sv; this.onSnap(r.snap); } } catch { }
      this.t2 = setTimeout(() => this.snapLoop(), 110 + Math.random() * 30);
    } else this.t2 = setTimeout(() => this.snapLoop(), 400);
  }
  async pushSnap(snap) { try { await this.req('state', { snap }, 'POST'); } catch { } }
}
