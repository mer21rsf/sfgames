// ai.js — computer captains. Easy makes visible kid-friendly mistakes, Champion plays near-optimally.
import { SIZE, SHIPS, shipCells } from './game.js';

const UNKNOWN = 0, MISS = 1, HIT = 2, SUNK = 3;

/** Knowledge of the target board from the shooter's point of view. */
export function knowledge(shotsOnTarget, sunkShipsList) {
  const grid = new Uint8Array(SIZE * SIZE);
  for (const s of shotsOnTarget) grid[s.r * SIZE + s.c] = s.hit ? HIT : MISS;
  for (const ship of sunkShipsList) for (const [r, c] of shipCells(ship)) grid[r * SIZE + c] = SUNK;
  const sunkTypes = new Set(sunkShipsList.map(s => s.type));
  const remaining = SHIPS.filter(s => !sunkTypes.has(s.type)).map(s => s.size);
  return { grid, remaining };
}

const pick = (arr, rand) => arr[Math.floor(rand() * arr.length)];
const at = (g, r, c) => (r < 0 || c < 0 || r >= SIZE || c >= SIZE) ? -1 : g[r * SIZE + c];

function unknownCells(g) {
  const out = [];
  for (let i = 0; i < SIZE * SIZE; i++) if (g[i] === UNKNOWN) out.push([Math.floor(i / SIZE), i % SIZE]);
  return out;
}

function openHits(g) {
  const out = [];
  for (let i = 0; i < SIZE * SIZE; i++) if (g[i] === HIT) out.push([Math.floor(i / SIZE), i % SIZE]);
  return out;
}

/** Cells that extend a line of 2+ hits (strong), or touch a single hit (weak). */
function targetCells(g) {
  const hits = openHits(g);
  const strong = [], weak = [];
  const seen = new Set();
  const add = (list, r, c) => { const k = r * SIZE + c; if (at(g, r, c) === UNKNOWN && !seen.has(k)) { seen.add(k); list.push([r, c]); } };
  for (const [r, c] of hits) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      if (at(g, r + dr, c + dc) === HIT || at(g, r - dr, c - dc) === HIT) {
        let a = 0; while (at(g, r - dr * (a + 1), c - dc * (a + 1)) === HIT) a++;
        let b = 0; while (at(g, r + dr * (b + 1), c + dc * (b + 1)) === HIT) b++;
        add(strong, r - dr * (a + 1), c - dc * (a + 1));
        add(strong, r + dr * (b + 1), c + dc * (b + 1));
      }
    }
  }
  for (const [r, c] of hits) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) add(weak, r + dr, c + dc);
  return { strong, weak: weak.filter(([r, c]) => !strong.some(([a, b]) => a === r && b === c)) };
}

/** Probability density: how many legal ship placements cover each unknown cell. */
export function densityMap(k) {
  const { grid, remaining } = k;
  const score = new Float64Array(SIZE * SIZE);
  const hasOpen = grid.some(v => v === HIT);
  for (const size of remaining) {
    for (const dir of ['H', 'V']) {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (dir === 'H' && c + size > SIZE) continue;
        if (dir === 'V' && r + size > SIZE) continue;
        let ok = true, cover = 0;
        for (let i = 0; i < size; i++) {
          const v = grid[(dir === 'V' ? r + i : r) * SIZE + (dir === 'H' ? c + i : c)];
          if (v === MISS || v === SUNK) { ok = false; break; }
          if (v === HIT) cover++;
        }
        if (!ok) continue;
        const w = hasOpen ? (cover ? Math.pow(25, cover) : 0.05) : 1;
        for (let i = 0; i < size; i++) {
          const idx = (dir === 'V' ? r + i : r) * SIZE + (dir === 'H' ? c + i : c);
          if (grid[idx] === UNKNOWN) score[idx] += w;
        }
      }
    }
  }
  return score;
}

export class Ai {
  constructor(level = 'normal', rand = Math.random) {
    this.level = level;
    this.rand = rand;
  }

  /** Returns [r, c] of the next shot. */
  choose(k) {
    const g = k.grid, rand = this.rand;
    const unknown = unknownCells(g);
    if (!unknown.length) return [0, 0];
    const t = targetCells(g);

    switch (this.level) {
      case 'easy': {
        // Wanders a lot, sometimes forgets to follow up on hits.
        if (rand() < 0.62) return pick(unknown, rand);
        if (t.strong.length && rand() < 0.5) return pick(t.strong, rand);
        if (t.weak.length && rand() < 0.5) return pick(t.weak, rand);
        return pick(unknown, rand);
      }
      case 'normal': {
        if (t.strong.length) return pick(t.strong, rand);
        if (t.weak.length) return pick(t.weak, rand);
        return pick(unknown, rand);
      }
      case 'hard': {
        if (t.strong.length) return pick(t.strong, rand);
        if (t.weak.length) return pick(t.weak, rand);
        const min = Math.min(...k.remaining);
        const parity = unknown.filter(([r, c]) => (r + c) % min === 0);
        return pick(parity.length ? parity : unknown, rand);
      }
      default: { // champion
        const score = densityMap(k);
        let best = -1, bestCells = [];
        for (const [r, c] of unknown) {
          const s = score[r * SIZE + c] + rand() * 1e-6;
          if (s > best + 1e-9) { best = s; bestCells = [[r, c]]; }
          else if (Math.abs(s - best) < 1e-9) bestCells.push([r, c]);
        }
        return pick(bestCells.length ? bestCells : unknown, rand);
      }
    }
  }
}
