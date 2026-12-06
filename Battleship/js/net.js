// net.js — LAN networking over plain HTTP polling to the PHP API.
// No hard-coded server IP: by default the API is found next to the page; an optional
// server address (Settings → Advanced) lets an app/APK build point at the LAN server.

export class NetApi {
  constructor(serverAddress = '') {
    let base;
    if (serverAddress) {
      let s = serverAddress.trim();
      if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
      if (!s.endsWith('/')) s += '/';
      base = new URL('Battleship/api/', s);
    } else {
      base = new URL('Battleship/api/', location.href);
    }
    this.base = base.href;
  }

  async call(file, body, { timeout = 8000 } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(this.base + file, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
        signal: ctrl.signal,
        cache: 'no-store',
      });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { throw new NetError('bad_response'); }
      if (!data.ok) throw new NetError(data.error || 'server');
      return data;
    } catch (e) {
      if (e instanceof NetError) throw e;
      throw new NetError('offline');
    } finally {
      clearTimeout(timer);
    }
  }

  info() { return this.call('room.php', { action: 'info' }); }
  list() { return this.call('room.php', { action: 'list' }); }
  create(profile) { return this.call('room.php', { action: 'create', ...profile }); }
  join(code, profile) { return this.call('room.php', { action: 'join', code, ...profile }); }
}

export class NetError extends Error {
  constructor(code) { super(code); this.code = code; }
}

/** One player's connection to one room. Same interface as LocalSession. */
export class NetSession {
  constructor(api, { code, token }) {
    this.kind = 'net';
    this.api = api;
    this.code = code;
    this.token = token;
    this.onUpdate = () => {};
    this.onStatus = () => {};   // 'ok' | 'reconnecting' | 'gone'
    this.onClosed = () => {};
    this.hidden = false;
    this.stopped = false;
    this.failures = 0;
    this.lastView = null;
    this.timer = null;
  }

  start() { this.poll(); }

  interval() {
    if (this.hidden) return 3000;
    const v = this.lastView;
    if (!v) return 700;
    if (v.status === 'lobby') return 1000;
    if (v.status === 'playing') return v.myTurn ? 1000 : 500;
    return 800;
  }

  schedule(ms) {
    clearTimeout(this.timer);
    if (!this.stopped) this.timer = setTimeout(() => this.poll(), ms);
  }

  async poll() {
    if (this.stopped) return;
    try {
      const data = await this.api.call('state.php', { code: this.code, token: this.token });
      this.ok(data);
    } catch (e) {
      this.handleError(e);
    }
    this.schedule(this.failures ? Math.min(5000, 800 * this.failures) : this.interval());
  }

  ok(data) {
    if (this.failures) this.onStatus('ok');
    this.failures = 0;
    if (data.closed) { this.stop(); this.onClosed('closed'); return; }
    if (data.view) { this.lastView = data.view; this.onUpdate(data.view); }
  }

  handleError(e) {
    if (e.code === 'no_room' || e.code === 'not_in_room') { this.stop(); this.onClosed(e.code); return; }
    this.failures++;
    this.onStatus('reconnecting');
  }

  async action(action, extra = {}) {
    try {
      const data = await this.api.call('state.php', { code: this.code, token: this.token, action, ...extra });
      this.ok(data);
      this.schedule(this.interval());
      return true;
    } catch (e) {
      if (e.code === 'offline') this.handleError(e);
      else if (e.code === 'no_room' || e.code === 'not_in_room') this.handleError(e);
      return false;
    }
  }

  place(fleet) { return this.action('place', { fleet }); }
  fire(r, c) { return this.action('fire', { r, c }); }
  rematch() { return this.action('rematch'); }
  addComputer(level) { return this.action('addComputer', { level }); }
  animationsDone() {}
  setHidden(h) { this.hidden = h; if (!h) this.schedule(50); }

  async leave() {
    this.stop();
    try { await this.api.call('state.php', { code: this.code, token: this.token, action: 'leave' }, { timeout: 3000 }); } catch { /* ignore */ }
  }

  stop() { this.stopped = true; clearTimeout(this.timer); }
}
