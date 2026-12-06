// =====================================================================
//  Bingo Party — LAN networking (HTTP polling to the PHP API).
//  RemoteGame exposes the same "session" interface as LocalGame.
//  The server address is configurable (Settings → Server) so the game
//  can later be wrapped as an APK; by default it uses the page's own server.
// =====================================================================

const SAVED_KEY = 'bingo.lanSession';

/** Base URL of the API, e.g. "Bingo/api/" or "http://192.168.1.20/Bingo/api/". */
export function apiBase(serverSetting) {
  let s = (serverSetting || '').trim();
  if (!s) return 'Bingo/api/';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  if (!s.endsWith('/')) s += '/';
  return s + 'Bingo/api/';
}

export class NetError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

export class Api {
  constructor(serverSetting) { this.base = apiBase(serverSetting); }

  async request(file, data = null, timeoutMs = 6000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let res;
      if (data && data.method !== 'GET') {
        res = await fetch(this.base + file, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data), signal: ctrl.signal, cache: 'no-store',
        });
      } else {
        const q = data ? '?' + new URLSearchParams(Object.entries(data).filter(([k]) => k !== 'method')).toString() : '';
        res = await fetch(this.base + file + q, { signal: ctrl.signal, cache: 'no-store' });
      }
      let json = null;
      try { json = await res.json(); } catch { throw new NetError('offline', res.status); }
      if (!json.ok) throw new NetError(json.error || 'server', res.status);
      return json;
    } catch (e) {
      if (e instanceof NetError) throw e;
      throw new NetError('offline');
    } finally {
      clearTimeout(timer);
    }
  }

  listRooms() { return this.request('room.php', { method: 'GET', action: 'list' }).then(r => r.rooms); }
  create(profile, settings) {
    return this.request('room.php', { action: 'create', name: profile.name, avatar: profile.avatar, color: profile.color, settings });
  }
  join(code, profile, saved = null) {
    const d = { action: 'join', code, name: profile.name, avatar: profile.avatar, color: profile.color };
    if (saved && saved.code === code) { d.playerId = saved.playerId; d.token = saved.token; }
    return this.request('room.php', d);
  }
}

// ---------- remember the last LAN room so a refresh / dropped Wi-Fi can rejoin ----------
export function saveSession(s) { try { localStorage.setItem(SAVED_KEY, JSON.stringify({ ...s, at: Date.now() })); } catch {} }
export function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED_KEY) || 'null');
    if (s && Date.now() - s.at < 6 * 3600 * 1000) return s;
  } catch {}
  return null;
}
export function clearSession() { try { localStorage.removeItem(SAVED_KEY); } catch {} }

/**
 * A live connection to one LAN room.
 * Events: onUpdate(view), onConnection(ok:boolean), onGone(code)
 */
export class RemoteGame {
  constructor(api, { code, playerId, token }) {
    this.isLocal = false;
    this.api = api;
    this.code = code;
    this.playerId = playerId;
    this.token = token;
    this.view = null;
    this.listeners = new Set();
    this.connListeners = new Set();
    this.goneListeners = new Set();
    this.connected = true;
    this.fails = 0;
    this.stopped = false;
    this.inFlight = false;
    this.paused = false;
    saveSession({ code, playerId, token });
    this._poll();
  }

  get meId() { return this.playerId; }
  onUpdate(cb) { this.listeners.add(cb); if (this.view) cb(this.view); return () => this.listeners.delete(cb); }
  onConnection(cb) { this.connListeners.add(cb); return () => this.connListeners.delete(cb); }
  onGone(cb) { this.goneListeners.add(cb); return () => this.goneListeners.delete(cb); }

  _auth(extra = {}) { return { code: this.code, playerId: this.playerId, token: this.token, ...extra }; }

  /** How often to ask the server: faster while balls are being called. */
  _delay() {
    if (!this.connected) return Math.min(4000, 1000 + this.fails * 500);
    const v = this.view;
    if (!v) return 600;
    if (v.status === 'playing') {
      if (v.nextIn !== null && v.nextIn < 900) return Math.max(150, v.nextIn + 60); // catch the new ball quickly
      return 500;
    }
    if (v.status === 'over') return 1500;
    return 1000;
  }

  async _poll() {
    if (this.stopped) return;
    if (!this.paused && !this.inFlight) {
      this.inFlight = true;
      try {
        const r = await this.api.request('state.php', { method: 'GET', ...this._auth() });
        this._apply(r.room);
      } catch (e) {
        this._handleError(e);
      } finally {
        this.inFlight = false;
      }
    }
    // Always keep exactly one pending poll (actions may have asked for an early one).
    clearTimeout(this._timer);
    if (!this.stopped) this._timer = setTimeout(() => this._poll(), this._refreshPending ? 60 : this._delay());
    this._refreshPending = false;
  }

  _apply(room) {
    if (!room) return;
    room.receivedAt = performance.now();
    this.view = room;
    if (!this.connected) { this.connected = true; this.connListeners.forEach(cb => cb(true)); }
    this.fails = 0;
    this.listeners.forEach(cb => cb(room));
  }

  _handleError(e) {
    if (e.code === 'auth' || e.code === 'no_room') {
      this.stop();
      clearSession();
      this.goneListeners.forEach(cb => cb(e.code));
      return;
    }
    this.fails++;
    if (this.connected && this.fails >= 2) { this.connected = false; this.connListeners.forEach(cb => cb(false)); }
  }

  async _act(file, extra) {
    try {
      const r = await this.api.request(file, this._auth(extra));
      if (r.room) this._apply(r.room);
      else this._refreshSoon();
      return r;
    } catch (e) {
      this._handleError(e);
      throw e;
    }
  }

  _refreshSoon() {
    if (this.inFlight) { this._refreshPending = true; return; }
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this._poll(), 60);
  }

  /** Pause polling while the tab is hidden; the server keeps the game going. */
  setBackground(hidden) { this.paused = hidden; if (!hidden) this._refreshSoon(); }

  // ---------- session interface ----------
  daub(cell, on) { return this._act('state.php', { action: 'daub', cell, on: !!on }).catch(() => {}); }
  claim() { return this._act('state.php', { action: 'claim' }); }
  pause() { return this._act('state.php', { action: 'pause' }).catch(() => {}); }
  resume() { return this._act('state.php', { action: 'resume' }).catch(() => {}); }
  start() { return this._act('room.php', { action: 'start' }); }
  again() { return this._act('room.php', { action: 'again' }); }
  setSettings(settings) { return this._act('room.php', { action: 'settings', settings }); }
  newCard() { return this._act('room.php', { action: 'newCard' }); }
  setReady(ready) { return this._act('room.php', { action: 'ready', ready: !!ready }); }
  addBot(level) { return this._act('room.php', { action: 'addBot', level }); }
  removeBot(botId) { return this._act('room.php', { action: 'removeBot', botId }); }
  botLevel(botId, level) { return this._act('room.php', { action: 'botLevel', botId, level }); }

  async leave() {
    this.stop();
    clearSession();
    try { await this.api.request('room.php', this._auth({ action: 'leave' }), 3000); } catch {}
  }

  stop() { this.stopped = true; clearTimeout(this._timer); }
  destroy() { this.stop(); this.listeners.clear(); this.connListeners.clear(); this.goneListeners.clear(); }
}
