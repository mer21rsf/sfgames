// session.js — LocalSession: you vs a computer captain, entirely in the browser.
// Exposes the same interface as NetSession (net.js) so main.js doesn't care which one it talks to.
import { LocalGame, buildView, randomFleet, sunkShips } from './game.js';
import { Ai, knowledge } from './ai.js';

const AI_NAMES = ['Captain Bolt', 'Admiral Pickles', 'Robo Skipper', 'Commander Byte', 'Sir Splash'];

export class LocalSession {
  constructor({ me, level = 'normal', practice = false }) {
    this.kind = 'local';
    this.level = level;
    this.practice = practice;
    this.ai = new Ai(level);
    this.round = 1;
    this.info = [
      { ...me, ai: false },
      { name: '🤖 ' + AI_NAMES[Math.floor(Math.random() * AI_NAMES.length)], avatar: '🤖', color: '#e74c3c', ai: true },
    ];
    this.game = new LocalGame();
    this.onUpdate = () => {};
    this.onStatus = () => {};
    this.aiTimer = null;
    this.animating = false;
  }

  start() {
    this.game.place(1, randomFleet());
    this.emit();
  }

  view() {
    return buildView(this.game, 0, this.info, { round: this.round, local: true, practice: this.practice, level: this.level });
  }

  emit() { this.onUpdate(this.view()); }

  place(fleet) {
    const ok = this.game.place(0, fleet);
    this.emit();
    return Promise.resolve(ok);
  }

  fire(r, c) {
    const shot = this.game.fire(0, r, c);
    this.emit();
    return Promise.resolve(!!shot);
  }

  /** main.js calls this whenever its animation queue becomes empty. */
  animationsDone() {
    const g = this.game;
    if (g.status !== 'playing' || g.turn !== 1 || this.aiTimer) return;
    const think = 650 + Math.random() * 700;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (g.status !== 'playing' || g.turn !== 1) return;
      const target = g.players[0];
      const k = knowledge(target.shotsOn, sunkShips(target.fleet, target.shotsOn));
      const [r, c] = this.ai.choose(k);
      g.fire(1, r, c);
      this.emit();
    }, think);
  }

  rematch() {
    clearTimeout(this.aiTimer); this.aiTimer = null;
    this.round++;
    this.game.reset();
    this.game.place(1, randomFleet());
    this.emit();
    return Promise.resolve(true);
  }

  setHidden() {}
  leave() { clearTimeout(this.aiTimer); this.aiTimer = null; }
}
