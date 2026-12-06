// =====================================================================
//  Marble Race — ai.js : computer marbles + race commentator
//  Physics is the same for everyone. Difficulty only nudges the computer
//  marbles' rolling luck a tiny bit: on Easy they roll a little slower
//  (kids win more often), on Champion a little faster.
// =====================================================================
import { COLORS, DESIGNS, BOT_NAMES } from './data.js';

export const LEVELS = {
  easy:     { luck: 0.965, label: 'Easy',     fil: 'Madali',  icon: '🙂' },
  normal:   { luck: 1.0,   label: 'Normal',   fil: 'Normal',  icon: '😎' },
  hard:     { luck: 1.015, label: 'Hard',     fil: 'Mahirap', icon: '🔥' },
  champion: { luck: 1.03,  label: 'Champion', fil: 'Kampeon', icon: '🏆' },
};

/** Make n computer marbles that don't reuse taken colors/names. */
export function makeBots(n, taken = [], level = 'normal', r = Math.random) {
  const lv = LEVELS[level] || LEVELS.normal;
  const colors = COLORS.filter(c => !taken.includes(c)).sort(() => r() - .5);
  const names = BOT_NAMES.slice().sort(() => r() - .5);
  const bots = [];
  for (let i = 0; i < n; i++) bots.push({
    name: names[i % names.length], color: colors[i % Math.max(1, colors.length)] || COLORS[i % COLORS.length],
    design: DESIGNS[(r() * DESIGNS.length) | 0].id, bot: true, luck: lv.luck,
  });
  return bots;
}

/** Watches the race and produces short, fun lines for the toast. */
export class Commentator {
  constructor(t) { this.t = t; this.leader = -1; this.cool = 0; this.cand = -1; this.candT = 0; }
  update(view, dt, playerId) {
    if (!view.started) return null;
    const rk = view.ranking(); if (!rk.length) return null;
    this.cool -= dt;
    const lead = rk[0];
    // announce a new leader only after they hold first place for 1.5 s (whirlpools shuffle places a lot)
    if (lead.id !== this.cand) { this.cand = lead.id; this.candT = 0; }
    this.candT += dt;
    if (lead.id !== this.leader && !lead.done && this.candT > 1.5) {
      const first = this.leader === -1; this.leader = lead.id; this.cool = 4;
      if (first) return null;
      return lead.id === playerId ? this.t('youLead') : this.t('takesLead', lead.meta.name);
    }
    if (this.cool > 0) return null;
    if (rk.length > 1 && !rk[0].done && Math.abs(rk[0].prog - rk[1].prog) < 0.35 && Math.random() < 0.02) { this.cool = 6; return this.t('neckNeck', rk[0].meta.name, rk[1].meta.name); }
    return null;
  }
}
