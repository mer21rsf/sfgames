// Network helper: talks to CardHall/api/*.php with JSON over HTTP polling.
// The server address is configurable (Settings → Server) so the same code works when
// wrapped as an app (APK). Default: the folder this page was loaded from.

export class Net {
  constructor(server = '') { this.setServer(server); this.online = true; this.listeners = new Set(); }

  setServer(server) {
    let base;
    try {
      base = server ? new URL(server.replace(/\/?$/, '/'), location.href) : new URL('./', location.href);
    } catch { base = new URL('./', location.href); }
    this.api = new URL('CardHall/api/', base).href;
  }

  onStatus(fn) { this.listeners.add(fn); }
  setOnline(v) { if (v !== this.online) { this.online = v; this.listeners.forEach(f => f(v)); } }

  async call(file, body, timeoutMs = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.api + file, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: ctrl.signal, cache: 'no-store'
      });
      let data;
      try { data = await res.json(); } catch { throw new NetError('The server sent something strange. Is PHP installed?', true); }
      this.setOnline(true);
      if (!data.ok) throw new NetError(data.error || 'Something went wrong.', false, res.status);
      return data;
    } catch (e) {
      if (e instanceof NetError) { if (e.network) this.setOnline(false); throw e; }
      this.setOnline(false);
      throw new NetError(e.name === 'AbortError' ? 'The server is slow… reconnecting.' : 'Cannot reach the game server. Reconnecting…', true);
    } finally { clearTimeout(timer); }
  }

  room(a, data = {}) { return this.call('room.php', { a, ...data }); }
  state(a, data = {}) { return this.call('state.php', { a, ...data }); }
}

export class NetError extends Error {
  constructor(msg, network = false, status = 0) { super(msg); this.network = network; this.status = status; }
}
