// =====================================================================
//  Bingo Party — computer players.
//  Bingo is mostly luck, so difficulty is about how quickly (and how
//  reliably) a computer friend notices its BINGO. Easy friends are slow
//  and often miss a ball, so kids get plenty of chances to win.
//  Mirrors plan_bot() in api/config.php.
// =====================================================================
import { findWin, SPEEDS } from './game.js';

export const BOT_LEVELS = {
  easy:     { react: [5000, 8000], miss: 0.40, icon: '🐢' },
  normal:   { react: [2500, 4000], miss: 0.15, icon: '🙂' },
  hard:     { react: [1200, 2000], miss: 0.05, icon: '😎' },
  champion: { react: [500, 900],   miss: 0.0,  icon: '🏆' },
};

export const BOT_NAMES = ['Robo Rex', 'Beep Boop', 'Captain Chip', 'Sir Bolt', 'Pixel Pip', 'Turbo Tin',
  'Gizmo Gus', 'Sparky', 'Professor Bits', 'Lady Gear', 'Nano Nell', 'Widget'];

/**
 * Work out when a computer player will shout BINGO.
 * @returns {{ball:number, at:number, level:string, misses:number}} at = game ms
 */
export function planBot(card, seq, settings, level, fromBall = 0, rng = Math.random) {
  const lv = BOT_LEVELS[level] || BOT_LEVELS.normal;
  const marked = new Set();
  let winAt = seq.length - 1;
  for (let k = 0; k < seq.length; k++) {
    const idx = card.indexOf(seq[k]);
    if (idx >= 0) marked.add(idx);
    if (findWin(card, marked, settings)) { winAt = k; break; }
  }
  let misses = 0;
  while (misses < 3 && rng() < lv.miss) misses++;
  const ball = Math.min(seq.length - 1, Math.max(winAt, fromBall) + misses);
  const react = lv.react[0] + Math.floor(rng() * (lv.react[1] - lv.react[0] + 1));
  const interval = SPEEDS[settings.speed] || SPEEDS.normal;
  return { ball, at: ball * interval + react, level, misses, winAt };
}

/** Friendly little thought bubbles computer friends show while playing (solo mode). */
export const BOT_THOUGHTS = {
  easy: ['🤔', '😅', '💤', '🙈'],
  normal: ['🙂', '👀', '✨'],
  hard: ['😎', '👀', '⚡'],
  champion: ['🏆', '🔥', '⚡'],
};
