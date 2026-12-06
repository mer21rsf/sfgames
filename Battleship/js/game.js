// game.js — Battleship rules. Pure logic: no graphics, no network.
// The PHP server (api/game_logic.php) mirrors these rules for LAN games.

export const SIZE = 10;
export const ROWS = 'ABCDEFGHIJ';

export const SHIPS = [
  { type: 'carrier', size: 5, icon: '🛳️' },
  { type: 'battleship', size: 4, icon: '⚓' },
  { type: 'cruiser', size: 3, icon: '🚢' },
  { type: 'submarine', size: 3, icon: '🐋' },
  { type: 'destroyer', size: 2, icon: '⛵' },
];
export const SHIP_SIZE = Object.fromEntries(SHIPS.map(s => [s.type, s.size]));
export const TOTAL_SHIP_CELLS = SHIPS.reduce((a, s) => a + s.size, 0);

export const cellName = (r, c) => ROWS[r] + (c + 1);
export const key = (r, c) => r * SIZE + c;

/** Cells [[r,c],...] covered by a ship {type,r,c,dir:'H'|'V'} */
export function shipCells(ship) {
  const n = SHIP_SIZE[ship.type] || 0;
  const out = [];
  for (let i = 0; i < n; i++) out.push(ship.dir === 'H' ? [ship.r, ship.c + i] : [ship.r + i, ship.c]);
  return out;
}

export function inBounds(r, c) { return r >= 0 && c >= 0 && r < SIZE && c < SIZE; }

export function fits(ship) { return shipCells(ship).every(([r, c]) => inBounds(r, c)); }

export function overlaps(ship, fleet) {
  const taken = new Set();
  for (const s of fleet) if (s.type !== ship.type) for (const [r, c] of shipCells(s)) taken.add(key(r, c));
  return shipCells(ship).some(([r, c]) => taken.has(key(r, c)));
}

export function canPlace(ship, fleet) { return fits(ship) && !overlaps(ship, fleet); }

export function validateFleet(fleet) {
  if (!Array.isArray(fleet) || fleet.length !== SHIPS.length) return false;
  const seen = new Set();
  const taken = new Set();
  for (const s of fleet) {
    if (!s || !(s.type in SHIP_SIZE) || seen.has(s.type)) return false;
    if (s.dir !== 'H' && s.dir !== 'V') return false;
    if (!Number.isInteger(s.r) || !Number.isInteger(s.c)) return false;
    seen.add(s.type);
    for (const [r, c] of shipCells(s)) {
      if (!inBounds(r, c) || taken.has(key(r, c))) return false;
      taken.add(key(r, c));
    }
  }
  return true;
}

export function randomFleet(rand = Math.random) {
  for (;;) {
    const fleet = [];
    let ok = true;
    for (const def of SHIPS) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const dir = rand() < 0.5 ? 'H' : 'V';
        const r = Math.floor(rand() * (dir === 'V' ? SIZE - def.size + 1 : SIZE));
        const c = Math.floor(rand() * (dir === 'H' ? SIZE - def.size + 1 : SIZE));
        const s = { type: def.type, r, c, dir };
        if (canPlace(s, fleet)) { fleet.push(s); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return fleet;
  }
}

export function shipAt(fleet, r, c) {
  if (!fleet) return null;
  for (const s of fleet) for (const [sr, sc] of shipCells(s)) if (sr === r && sc === c) return s;
  return null;
}

/** Ships of `fleet` that are fully hit by `shots` ([{r,c,hit}]) */
export function sunkShips(fleet, shots) {
  if (!fleet) return [];
  const hits = new Set(shots.filter(s => s.hit).map(s => key(s.r, s.c)));
  return fleet.filter(s => shipCells(s).every(([r, c]) => hits.has(key(r, c))));
}

/** Two-player local game (used for vs-computer, practice). */
export class LocalGame {
  constructor() { this.reset(); }

  reset() {
    this.players = [{ fleet: null, shotsOn: [] }, { fleet: null, shotsOn: [] }];
    this.status = 'placing';
    this.turn = 0;
    this.shots = [];
    this.seq = 0;
    this.winner = -1;
  }

  place(i, fleet) {
    if (this.status !== 'placing' || !validateFleet(fleet)) return false;
    this.players[i].fleet = fleet.map(s => ({ ...s }));
    if (this.players.every(p => p.fleet)) {
      this.status = 'playing';
      this.turn = 0; // the human always starts in local play — kid friendly
    }
    return true;
  }

  fire(i, r, c) {
    if (this.status !== 'playing' || this.turn !== i || !inBounds(r, c)) return null;
    const target = this.players[1 - i];
    if (target.shotsOn.some(s => s.r === r && s.c === c)) return null;
    const ship = shipAt(target.fleet, r, c);
    const rec = { r, c, hit: !!ship };
    target.shotsOn.push(rec);
    let sunk = null;
    if (ship && sunkShips([ship], target.shotsOn).length) sunk = { ...ship };
    const shot = { seq: ++this.seq, by: i, r, c, hit: !!ship, sunk };
    this.shots.push(shot);
    if (sunkShips(target.fleet, target.shotsOn).length === SHIPS.length) {
      this.status = 'over';
      this.winner = i;
    } else {
      this.turn = 1 - i;
    }
    return shot;
  }
}

/** Builds the same "view" object the PHP server sends, from the point of view of player `me`. */
export function buildView(g, me, info, extra = {}) {
  const opp = 1 - me;
  const oppSunk = sunkShips(g.players[opp].fleet, g.players[opp].shotsOn);
  return {
    status: g.status,
    round: extra.round || 1,
    myTurn: g.status === 'playing' && g.turn === me,
    me: { ...info[me], fleet: g.players[me].fleet, placed: !!g.players[me].fleet },
    opp: { ...info[opp], placed: !!g.players[opp].fleet, sunkShips: oppSunk, connected: true },
    shots: g.shots.map(s => ({ seq: s.seq, by: s.by === me ? 'me' : 'opp', r: s.r, c: s.c, hit: s.hit, sunk: s.sunk })),
    winner: g.status === 'over' ? (g.winner === me ? 'me' : 'opp') : null,
    seq: g.seq,
    ...extra,
  };
}

/** Score summary for the results screen. */
export function statsFor(view, who) {
  const shots = view.shots.filter(s => s.by === who);
  const hits = shots.filter(s => s.hit).length;
  const acc = shots.length ? hits / shots.length : 0;
  const stars = acc >= 0.55 ? 3 : acc >= 0.38 ? 2 : 1;
  return { shots: shots.length, hits, acc, stars };
}
