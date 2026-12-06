// =====================================================================
//  Bingo Party — game rules + the offline (solo / practice) game engine.
//  Rules mirror api/config.php so solo and LAN play behave the same.
//  Nothing in here knows about graphics or the network.
// =====================================================================
import { BOT_LEVELS, BOT_NAMES, planBot } from './ai.js';

export const CARD_TYPES = {
  classic: { size: 5, span: 15, letters: ['B', 'I', 'N', 'G', 'O'] },
  mini:    { size: 3, span: 10, letters: ['F', 'U', 'N'] },
};
export const SPEEDS = { slow: 8000, normal: 5500, fast: 3500 };
export const PATTERNS = ['line', 'corners', 'full'];
export const COUNTDOWN_MS = 3500;
export const NO_WINNER_GRACE_MS = 30000;
export const FALSE_CLAIM_COOLDOWN_MS = 3000;
// One cheerful colour per column (B I N G O / F U N)
export const COLUMN_COLORS = ['#ff5d8f', '#ffb020', '#3ccf6e', '#36a3ff', '#a66bff'];
export const AVATARS = ['🐱', '🐶', '🐰', '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🦄', '🐲', '🤖', '👾', '🚀', '⭐'];
export const PLAYER_COLORS = ['#ff5d8f', '#ff8a3d', '#ffc93c', '#3ccf6e', '#2ec4b6', '#36a3ff', '#7b6cff', '#c86bff'];

export function cardType(settings) { return CARD_TYPES[settings.cardType] || CARD_TYPES.classic; }
export function maxBall(settings) { const t = cardType(settings); return t.size * t.span; }

/** Column index of a ball number (0-based). */
export function columnOf(num, settings) { return Math.floor((num - 1) / cardType(settings).span); }
/** "B 7" style label for a ball. */
export function ballLabel(num, settings) { return cardType(settings).letters[columnOf(num, settings)] || ''; }
export function ballColor(num, settings) { return COLUMN_COLORS[columnOf(num, settings) % COLUMN_COLORS.length]; }

/** Small seeded random generator (mulberry32) so solo games are reproducible if needed. */
export function makeRng(seed = (Math.random() * 2 ** 32) >>> 0) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

/** Row-major card; centre is FREE (0). Column c holds c*span+1 .. c*span+span. */
export function makeCard(settings, rng = Math.random) {
  const { size: n, span } = cardType(settings);
  const cols = [];
  for (let c = 0; c < n; c++) cols.push(shuffle(range(c * span + 1, c * span + span), rng).slice(0, n));
  const cells = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells.push(cols[c][r]);
  cells[Math.floor((n * n) / 2)] = 0;
  return cells;
}

export function patternLines(n, pattern) {
  if (pattern === 'corners') return [[0, n - 1, n * (n - 1), n * n - 1]];
  if (pattern === 'full') return [range(0, n * n - 1)];
  const lines = [];
  for (let r = 0; r < n; r++) lines.push(range(0, n - 1).map(c => r * n + c));
  for (let c = 0; c < n; c++) lines.push(range(0, n - 1).map(r => r * n + c));
  lines.push(range(0, n - 1).map(i => i * n + i));
  lines.push(range(0, n - 1).map(i => i * n + (n - 1 - i)));
  return lines;
}

/** marked: Set of cell indexes. Returns the winning cells or null. */
export function findWin(card, marked, settings) {
  const n = cardType(settings).size;
  for (const line of patternLines(n, settings.pattern)) {
    if (line.every(i => card[i] === 0 || marked.has(i))) return line;
  }
  return null;
}

export function cellsToGo(card, marked, settings) {
  const n = cardType(settings).size;
  let best = Infinity;
  for (const line of patternLines(n, settings.pattern)) {
    let miss = 0;
    for (const i of line) if (card[i] !== 0 && !marked.has(i)) miss++;
    best = Math.min(best, miss);
  }
  return best;
}

export function calledMarks(card, calledSet) {
  const m = new Set();
  card.forEach((num, i) => { if (num !== 0 && calledSet.has(num)) m.add(i); });
  return m;
}

export function validMarks(card, marks, calledSet) {
  const m = new Set();
  for (const i of marks) if (card[i] && calledSet.has(card[i])) m.add(i);
  return m;
}

// =====================================================================
//  LocalGame — runs a whole game in the browser (no server needed).
//  It exposes the same "session" interface as RemoteGame in net.js,
//  and produces the same room "view" object as api/state.php.
// =====================================================================
export class LocalGame {
  /**
   * @param {object} opts { profile:{name,avatar,color}, settings, bots:[{level}], practice:bool }
   */
  constructor(opts) {
    this.isLocal = true;
    this.practice = !!opts.practice;
    this.rng = makeRng();
    this.settings = { cardType: 'classic', pattern: 'line', speed: 'normal', ...(opts.settings || {}) };
    this.listeners = new Set();
    this.round = 0;
    this.players = [];
    const me = opts.profile || { name: 'Player', avatar: 0, color: PLAYER_COLORS[0] };
    this.players.push(this._player('me', me.name, me.avatar, me.color, false, null));
    const used = new Set();
    (opts.bots || []).forEach((b, i) => {
      let name;
      do { name = BOT_NAMES[Math.floor(this.rng() * BOT_NAMES.length)]; } while (used.has(name) && used.size < BOT_NAMES.length);
      used.add(name);
      this.players.push(this._player('bot' + i, name, 12 + (i % 4), PLAYER_COLORS[(i + 3) % PLAYER_COLORS.length], true, b.level || 'normal'));
    });
    this.status = 'lobby';
    this.seq = [];
    this.clock = 0;              // game ms (negative during countdown)
    this.paused = false;
    this.endMs = null;
    this.winnerId = null;
    this.winnerCells = [];
    this._last = performance.now();
    this._timer = setInterval(() => this._tick(), 100);
    this.view = this._view();
  }

  _player(id, name, avatar, color, isBot, level) {
    return { id, name, avatar, color, isBot, level, card: makeCard(this.settings, this.rng), marks: new Set(),
      plan: null, cooldownUntil: 0, wins: 0 };
  }

  // ---------- session interface (same as RemoteGame) ----------
  onUpdate(cb) { this.listeners.add(cb); cb(this.view); return () => this.listeners.delete(cb); }
  get meId() { return 'me'; }

  async start() {
    this.round++;
    this.seq = shuffle(range(1, maxBall(this.settings)), this.rng);
    this.status = 'playing';
    this.clock = -COUNTDOWN_MS;
    this.paused = false;
    this.endMs = null;
    this.winnerId = null;
    this.winnerCells = [];
    for (const p of this.players) {
      p.marks = new Set();
      p.cooldownUntil = 0;
      p.plan = p.isBot ? planBot(p.card, this.seq, this.settings, p.level, 0, this.rng) : null;
    }
    this._emit();
  }

  async again() {
    for (const p of this.players) p.card = makeCard(this.settings, this.rng);
    this.status = 'lobby';
    this._emit();
    return this.start();
  }

  async daub(cell, on) {
    if (this.status !== 'playing') return;
    const me = this._me();
    if (!me.card[cell]) return;
    if (on) me.marks.add(cell); else me.marks.delete(cell);
    this._emit();
  }

  async claim() {
    if (this.status !== 'playing' || this.paused) return { claim: 'not_playing' };
    const me = this._me();
    if (me.cooldownUntil > this.clock) return { claim: 'cooldown' };
    const calledSet = new Set(this._called());
    const cells = findWin(me.card, validMarks(me.card, me.marks, calledSet), this.settings);
    if (cells) { this._declare(me.id, cells, this.clock); return { claim: 'win' }; }
    const could = findWin(me.card, calledMarks(me.card, calledSet), this.settings);
    me.cooldownUntil = this.clock + FALSE_CLAIM_COOLDOWN_MS;
    this._emit();
    return { claim: could ? 'daub_more' : 'not_yet' };
  }

  async pause() { if (this.status === 'playing') { this.paused = true; this._emit(); } }
  async resume() { if (this.status === 'playing') { this.paused = false; this._last = performance.now(); this._emit(); } }
  async leave() { this.destroy(); }
  destroy() { clearInterval(this._timer); this.listeners.clear(); }

  // Lobby actions are not used by solo play, but keep the interface complete.
  async setSettings(s) { Object.assign(this.settings, s); for (const p of this.players) p.card = makeCard(this.settings, this.rng); this._emit(); }
  async newCard() { this._me().card = makeCard(this.settings, this.rng); this._emit(); }
  async setReady() {}
  async addBot() {}
  async removeBot() {}
  async botLevel() {}

  // ---------- internals ----------
  _me() { return this.players[0]; }
  _interval() { return SPEEDS[this.settings.speed] || SPEEDS.normal; }
  _calledCount() {
    if (this.status === 'lobby' || this.clock < 0) return 0;
    const t = this.endMs ?? this.clock;
    return Math.min(this.seq.length, Math.floor(t / this._interval()) + 1);
  }
  _called() { return this.seq.slice(0, this._calledCount()); }

  _tick() {
    const now = performance.now();
    const dt = Math.min(500, now - this._last);  // clamp: a sleeping tab does not skip balls
    this._last = now;
    if (this.status !== 'playing' || this.paused) return;
    const before = this._calledCount();
    const wasCountdown = this.clock < 0;
    this.clock += dt;

    // Computer players shout BINGO when their planned moment arrives.
    let due = null;
    for (const p of this.players) {
      if (p.plan && p.plan.at <= this.clock && (!due || p.plan.at < due.plan.at)) due = p;
    }
    if (due) {
      const calledSet = new Set(this.seq.slice(0, due.plan.ball + 1));
      const cells = findWin(due.card, calledMarks(due.card, calledSet), this.settings) || [];
      this._declare(due.id, cells, due.plan.at);
      return;
    }
    const lastCall = (this.seq.length - 1) * this._interval();
    if (this._calledCount() >= this.seq.length && this.clock > lastCall + NO_WINNER_GRACE_MS) {
      this._declare(null, [], this.clock);
      return;
    }
    // Only push a new view when something visible changed (or ~4x per second for timers).
    this._ticks = (this._ticks || 0) + 1;
    if (this._calledCount() !== before || wasCountdown || this._ticks % 3 === 0) this._emit();
  }

  _declare(id, cells, at) {
    this.status = 'over';
    this.endMs = at;
    this.winnerId = id;
    this.winnerCells = cells;
    const w = this.players.find(p => p.id === id);
    if (w) w.wins++;
    this._emit();
  }

  _emit() {
    this.view = this._view();
    for (const cb of this.listeners) cb(this.view);
  }

  _view() {
    const called = this._called();
    const calledSet = new Set(called);
    const iv = this._interval();
    const count = called.length;
    let nextIn = null;
    if (this.status === 'playing' && !this.paused && count < this.seq.length) {
      nextIn = Math.max(0, this.clock < 0 ? -this.clock : count * iv - this.clock);
    }
    const me = this._me();
    const players = this.players.map(p => {
      const marked = p.isBot ? calledMarks(p.card, calledSet) : validMarks(p.card, p.marks, calledSet);
      const v = {
        id: p.id, name: p.name, avatar: p.avatar, color: p.color, isBot: p.isBot, level: p.level,
        ready: true, auto: false, online: true, wins: p.wins, isHost: p.id === 'me',
        toGo: this.status === 'lobby' ? null : cellsToGo(p.card, marked, this.settings),
      };
      if (this.status === 'over' && this.winnerId === p.id) v.card = p.card;
      return v;
    });
    const meView = { ...players[0], card: me.card, marks: [...me.marks], cooldown: Math.max(0, me.cooldownUntil - this.clock) };
    return {
      code: null, local: true, practice: this.practice,
      status: this.status, round: this.round, settings: { ...this.settings }, hostId: 'me',
      called, total: this.seq.length || maxBall(this.settings), nextIn,
      countdown: this.status === 'playing' && this.clock < 0 ? -this.clock : 0,
      paused: this.paused, winnerId: this.winnerId, winnerCells: this.winnerCells,
      players, me: meView, serverTime: Date.now(),
    };
  }
}

export { BOT_LEVELS };
