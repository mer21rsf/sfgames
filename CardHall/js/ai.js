// Computer players: decides WHEN bots move (with a short "thinking" pause so kids can follow),
// and asks the game's own ai() WHAT to play. Also plays for humans who went idle on LAN.
import { makeRng } from './games/cards.js?v=20261206b';

const THINK = [1300, 1050, 900, 800];   // Easy, Normal, Hard, Champion (ms)

export class BotRunner {
  /** botDiff(seat) -> difficulty 0..3 if a computer should play this seat now, else null */
  constructor(session, botDiff, onThinking) {
    this.session = session; this.botDiff = botDiff; this.onThinking = onThinking || (() => {});
    this.rng = makeRng(Date.now() & 0x7fffffff);
    this.timer = null; this.key = null; this.stopped = false;
  }

  tick() {
    if (this.stopped) return;
    const s = this.session.state;
    if (s.over || s.turn < 0 || s.pending) { this.cancel(); return; }
    const seat = s.turn, diff = this.botDiff(seat);
    if (diff === null || diff === undefined) { this.cancel(); return; }
    const key = this.session.version + ':' + seat;
    if (this.key === key) return;
    this.cancel(); this.key = key;
    const quick = this.session.gameId === 'pares' ? 0.6 : (this.session.gameId === 'tongits' && s.phase === 'play') ? 0.55 : 1;
    const fast = typeof window !== 'undefined' && window.CardHall && window.CardHall.fast ? 0.05 : 1;   // test speed-up
    const wait = (THINK[diff] + this.rng() * 450) * quick * fast;
    this.onThinking(seat, true);
    this.timer = setTimeout(() => this.move(seat, diff, key), wait);
  }

  move(seat, diff, key) {
    this.timer = null;
    if (this.stopped || this.key !== key) return;
    this.onThinking(seat, false);
    const ses = this.session, mod = ses.mod;
    let r = { ok: false };
    try { r = ses.apply(seat, mod.ai(ses.state, seat, diff, this.rng)); } catch (e) { console.error(e); }
    if (!r.ok) {   // should not happen, but never get stuck: try the simplest moves
      for (const a of [{ type: 'pass' }, { type: 'stock' }, { type: 'draw' }, { type: 'check' }, { type: 'fold' }]) { r = ses.apply(seat, a); if (r.ok) break; }
    }
    this.key = null;
    this.tick();
  }

  cancel() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.key = null; }
  stop() { this.stopped = true; this.cancel(); }
}
