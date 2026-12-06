// Game session: runs the rules for one game on THIS device (solo, pass-and-play, or LAN host).
// Rules live in js/games/*.js and never depend on graphics or networking.
import { GAME_BY_ID } from './games/index.js?v=20261206b';
import { makeRng, clone } from './games/cards.js?v=20261206b';

export const SYSTEM_MOVES = ['hide', 'next'];

export class Session {
  constructor({ gameId, players, opts = {}, seed, saved, onChange }) {
    this.onChange = onChange || (() => {});
    this.timers = new Set();
    if (saved) {
      Object.assign(this, { gameId: saved.gameId, players: saved.players, opts: saved.opts, state: saved.state, version: saved.version, lastSeat: saved.lastSeat, errors: saved.errors || {} });
      this.mod = GAME_BY_ID[this.gameId];
      // a "flip back" or "next hand" may have been pending when the host reloaded
      if (this.state.pending && this.gameId === 'pares') this.later(800, { type: 'hide' });
      if (this.state.showdown && this.state.turn < 0 && this.gameId === 'poker' && !this.state.over) this.later(1500, { type: 'next' });
      if (this.gameId === 'hearts' && this.state.turn < 0 && !this.state.over) this.later(1200, { type: 'next' });
      return;
    }
    this.gameId = gameId; this.mod = GAME_BY_ID[gameId];
    if (!this.mod) throw new Error('Unknown game ' + gameId);
    this.players = players; this.opts = opts;
    this.state = this.mod.setup(clone(players), makeRng(seed ?? (Date.now() & 0x7fffffff)), opts);
    this.version = 1; this.lastSeat = undefined; this.errors = {};
  }

  /** Apply a move. seat = game seat (0..n-1). System moves only come from timers. */
  apply(seat, action, sys = false) {
    if (!action || typeof action !== 'object') return { ok: false, error: 'Bad move' };
    if (SYSTEM_MOVES.includes(action.type) && !sys) return { ok: false, error: 'Not allowed' };
    let r;
    try { r = this.mod.apply(this.state, seat, action); }
    catch (e) { console.error(e); r = { ok: false, error: 'Oops — that move did not work.' }; }
    if (!r.ok) {
      if (seat >= 0) this.errors[seat] = { n: ((this.errors[seat] || {}).n || 0) + 1, msg: r.error };
      return r;
    }
    this.version++;
    if (!sys) this.lastSeat = seat;
    if (r.next) this.later(r.delay || 1000, r.next);
    this.onChange(r, seat);
    return r;
  }

  later(ms, action) {
    const id = setTimeout(() => { this.timers.delete(id); this.apply(-1, action, true); }, ms);
    this.timers.add(id);
  }

  view(seat) {
    const s = this.state, mod = this.mod;
    const v = mod.view(s, seat);
    return {
      ...v, game: this.gameId, me: seat, turn: s.turn, over: !!s.over, msg: s.msg, version: this.version,
      lastSeat: this.lastSeat, results: s.results, scoreLabel: mod.scoreLabel || 'cards left', scoreFil: mod.scoreFil || 'natitira',
      err: this.errors[seat] || null
    };
  }

  isTurn(seat) { return !this.state.over && this.state.turn === seat; }
  toJSON() { return { gameId: this.gameId, players: this.players, opts: this.opts, state: this.state, version: this.version, lastSeat: this.lastSeat, errors: this.errors }; }
  dispose() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); this.onChange = () => {}; }
}
