// Solitaire (Klondike) — one player. Build each suit from Ace to King on the 4 foundations.
// Tap a card: it jumps to the best place. Or tap a card, then tap where it should go.
import { rank, suit, isRed, fullDeck, shuffle, btn, clone } from './cards.js?v=20261206b';

const val = c => (rank(c) === 14 ? 1 : rank(c));          // Ace = 1 here
const SNAP_MAX = 60;

function snapshot(s) {
  const { history, ...rest } = s;
  s.history.push(JSON.stringify({ tab: rest.tab, stock: rest.stock, waste: rest.waste, found: rest.found, moves: rest.moves, passes: rest.passes }));
  if (s.history.length > SNAP_MAX) s.history.shift();
}
const canFound = (s, c) => s.found[suit(c)].length === val(c) - 1;
function canTab(s, i, c) {
  const col = s.tab[i];
  if (!col.length) return val(c) === 13;
  const top = col[col.length - 1];
  return top.up && isRed(top.c) !== isRed(c) && val(top.c) === val(c) + 1;
}
function flipTop(col) { if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true; }
// cards that would move, given a "from" spot
function moving(s, from) {
  if (!from) return null;
  if (from.area === 'waste') return s.waste.length ? [s.waste[s.waste.length - 1]] : null;
  if (from.area === 'found') { const f = s.found[from.i]; return f && f.length ? [f[f.length - 1]] : null; }
  if (from.area === 'tab') {
    const col = s.tab[from.i]; if (!col) return null;
    const j = from.j ?? col.length - 1;
    if (j < 0 || j >= col.length || !col[j].up) return null;
    return col.slice(j).map(x => x.c);
  }
  return null;
}
function removeFrom(s, from, n) {
  if (from.area === 'waste') s.waste.pop();
  else if (from.area === 'found') s.found[from.i].pop();
  else { s.tab[from.i].splice(s.tab[from.i].length - n, n); flipTop(s.tab[from.i]); }
}
function tryMove(s, from, to) {
  const cs = moving(s, from);
  if (!cs || !to) return false;
  if (to.area === 'found') {
    if (cs.length !== 1 || !canFound(s, cs[0])) return false;
    removeFrom(s, from, 1); s.found[suit(cs[0])].push(cs[0]); return true;
  }
  if (to.area === 'tab') {
    if (from.area === 'tab' && from.i === to.i) return false;
    if (!canTab(s, to.i, cs[0])) return false;
    removeFrom(s, from, cs.length); s.tab[to.i].push(...cs.map(c => ({ c, up: true }))); return true;
  }
  return false;
}
// best place for a card: foundation first, then a tableau column (not an empty one for non-Kings)
function bestTarget(s, from) {
  const cs = moving(s, from);
  if (!cs) return null;
  if (cs.length === 1 && canFound(s, cs[0]) && from.area !== 'found') return { area: 'found', i: suit(cs[0]) };
  const order = [...Array(7).keys()].sort((a, b) => (s.tab[b].length > 0) - (s.tab[a].length > 0));
  for (const i of order) {
    if (from.area === 'tab' && from.i === i) continue;
    // don't shuffle a King from one empty spot to another
    if (!s.tab[i].length && from.area === 'tab' && from.j === 0) continue;
    if (canTab(s, i, cs[0])) return { area: 'tab', i };
  }
  return null;
}
const won = s => s.found.every(f => f.length === 13);
const allUp = s => s.tab.every(col => col.every(x => x.up));

function finishIfWon(s) {
  if (!won(s)) return false;
  s.over = true; s.turn = -1;
  s.results = [{ seat: 0, score: s.moves, place: 1, note: 'All cards home!' }];
  s.msg = { en: `You did it in ${s.moves} moves! 🎉`, fil: `Natapos mo sa ${s.moves} galaw! 🎉` };
  return true;
}

export default {
  id: 'solitaire', name: 'Solitaire', fil: 'Solitaire', icon: '🂡', color: '#2f7fd9',
  minPlayers: 1, maxPlayers: 1, defaultPlayers: 1, solo: true, scoreLabel: 'moves', scoreFil: 'galaw',
  options: [{ key: 'draw', label: 'Draw', fil: 'Bunot', values: [[1, '1 card (easier)'], [3, '3 cards (classic)']], def: 1 }],
  desc: 'Classic one-player game. Sort every suit from Ace to King!',
  descFil: 'Klasikong laro para sa isa. Ayusin ang bawat suit mula Ace hanggang King!',
  howTo: [
    'Goal: move all cards to the 4 spots at the top right, one suit each, from Ace up to King.',
    'In the 7 columns, put a card on one that is ONE higher and the OTHER color (black 6 on red 7).',
    'Tap a card and it jumps to the best place. Or tap a card, then tap where you want it.',
    'Only a King can go into an empty column. Tap the deck (top left) to turn over new cards.',
    'Made a mistake? Tap ↩ Undo. Stuck? Tap 💡 for a hint.'
  ],
  howToFil: [
    'Layunin: ilipat lahat sa 4 na puwesto sa itaas-kanan, isang suit bawat isa, mula Ace hanggang King.',
    'Sa 7 hanay, ipatong ang baraha sa mas mataas ng ISA at IBANG kulay (itim na 6 sa pulang 7).',
    'Pindutin ang baraha at lilipat ito sa pinakamagandang puwesto. O pindutin, tapos pindutin kung saan ilalagay.',
    'King lang ang puwede sa bakanteng hanay. Pindutin ang deck (itaas-kaliwa) para bumunot.',
    'Nagkamali? Pindutin ang ↩ Undo. Naipit? Pindutin ang 💡 para sa payo.'
  ],

  setup(players, rng, opts = {}) {
    const deck = shuffle(fullDeck(), rng);
    const tab = [];
    for (let i = 0; i < 7; i++) { tab.push(deck.splice(0, i + 1).map((c, k) => ({ c, up: k === i }))); }
    return {
      game: 'solitaire', players: players.slice(0, 1), tab, stock: deck, waste: [], found: [[], [], [], []],
      draw: +opts.draw === 3 ? 3 : 1, moves: 0, passes: 0, history: [], turn: 0, over: false, results: null,
      msg: { en: 'Tap a card to move it. Tap the deck to draw.', fil: 'Pindutin ang baraha para ilipat. Pindutin ang deck para bumunot.' }
    };
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (seat !== 0) return { ok: false, error: 'Not your turn' };
    if (a.type === 'draw') {
      if (!s.stock.length && !s.waste.length) return { ok: false, error: 'No cards left in the deck.' };
      snapshot(s);
      if (!s.stock.length) { s.stock = s.waste.reverse(); s.waste = []; s.passes++; s.msg = { en: 'Deck turned over.', fil: 'Binaligtad ang deck.' }; return { ok: true, sound: 'deal' }; }
      for (let k = 0; k < s.draw && s.stock.length; k++) s.waste.push(s.stock.pop());
      s.moves++;
      s.msg = { en: 'Drew from the deck.', fil: 'Bumunot sa deck.' };
      return { ok: true, sound: 'draw' };
    }
    if (a.type === 'move' || a.type === 'auto') {
      const from = a.from;
      if (!moving(s, from)) return { ok: false, error: 'You can\'t move that card.' };
      const to = a.type === 'auto' ? bestTarget(s, from) : a.to;
      if (!to) return { ok: false, error: 'No place for that card yet.' };
      const before = JSON.stringify([s.tab, s.waste, s.found]);
      snapshot(s);
      if (!tryMove(s, from, to)) { s.history.pop(); return { ok: false, error: to.area === 'found' ? 'That card can\'t go home yet.' : 'It must be one lower and the other color (only Kings on empty columns).' }; }
      if (before === JSON.stringify([s.tab, s.waste, s.found])) { s.history.pop(); return { ok: false, error: 'Nothing changed.' }; }
      s.moves++;
      s.msg = to.area === 'found' ? { en: 'Home! ⭐', fil: 'Nakauwi! ⭐' } : { en: 'Moved.', fil: 'Nailipat.' };
      if (finishIfWon(s)) return { ok: true, sound: 'win' };
      return { ok: true, sound: to.area === 'found' ? 'good' : 'play' };
    }
    if (a.type === 'undo') {
      const last = s.history.pop();
      if (!last) return { ok: false, error: 'Nothing to undo.' };
      Object.assign(s, JSON.parse(last));
      s.msg = { en: 'Undone.', fil: 'Binawi.' };
      return { ok: true, sound: 'pass' };
    }
    if (a.type === 'finish') {
      if (!allUp(s)) return { ok: false, error: 'Turn over all cards first.' };
      snapshot(s);
      let guard = 0, moved = true;
      while (moved && guard++ < 200) {
        moved = false;
        while (s.stock.length) s.waste.push(s.stock.pop());
        const spots = [{ area: 'waste' }, ...[...Array(7).keys()].map(i => ({ area: 'tab', i }))];
        for (const f of spots) if (moving(s, f) && moving(s, f).length >= 1) {
          const c = moving(s, f);
          const one = f.area === 'tab' ? { area: 'tab', i: f.i, j: s.tab[f.i].length - 1 } : f;
          if (c && tryMove(s, one, { area: 'found', i: suit(c[c.length - 1]) })) { s.moves++; moved = true; }
        }
        if (!moved && s.waste.length) { s.stock = s.waste.reverse(); s.waste = []; for (let k = 0; k < s.stock.length && !moved; k++) { s.waste.push(s.stock.pop()); if (tryMove(s, { area: 'waste' }, { area: 'found', i: suit(s.waste[s.waste.length - 1]) })) { s.moves++; moved = true; } } }
      }
      if (finishIfWon(s)) return { ok: true, sound: 'win' };
      return { ok: true, sound: 'good' };
    }
    return { ok: false, error: 'Unknown move' };
  },

  view(s, me) {
    const canFinish = !s.over && allUp(s) && !won(s);
    return {
      seats: [{ name: s.players[0].name, avatar: s.players[0].avatar, color: s.players[0].color, count: 0, isTurn: !s.over, info: `⭐ ${s.found.reduce((t, f) => t + f.length, 0)}/52` }],
      hand: [],
      solitaire: {
        tab: s.tab.map(col => col.map(x => ({ c: x.up ? x.c : -1, up: x.up }))),
        stock: s.stock.length, waste: s.waste.slice(-(s.draw === 3 ? 3 : 1)), wasteCount: s.waste.length,
        found: s.found.map(f => (f.length ? f[f.length - 1] : -1)), foundCount: s.found.map(f => f.length)
      },
      handInfo: { en: `Moves: ${s.moves}`, fil: `Galaw: ${s.moves}` },
      center: [],
      buttons: s.over ? [] : [
        btn('undo', 'Undo', 'Bawi', '↩', {}),
        ...(canFinish ? [btn('finish', 'Auto finish', 'Tapusin', '⚡', { primary: true })] : [])
      ]
    };
  },

  // used for the 💡 hint button
  ai(s) {
    for (const from of [{ area: 'waste' }, ...[...Array(7).keys()].map(i => ({ area: 'tab', i, j: s.tab[i].length - 1 }))]) {
      const cs = moving(s, from);
      if (cs && cs.length === 1 && canFound(s, cs[0])) return { type: 'move', from, to: { area: 'found', i: suit(cs[0]) } };
    }
    // moves that uncover a face-down card
    for (let i = 0; i < 7; i++) {
      const col = s.tab[i], j = col.findIndex(x => x.up);
      if (j > 0) { const to = bestTarget(s, { area: 'tab', i, j }); if (to && to.area === 'tab') return { type: 'move', from: { area: 'tab', i, j }, to }; }
      if (j === 0 && col.length && val(col[0].c) !== 13) { const to = bestTarget(s, { area: 'tab', i, j: 0 }); if (to && to.area === 'tab' && s.tab[to.i].length) return { type: 'move', from: { area: 'tab', i, j: 0 }, to }; }
    }
    if (s.waste.length) { const to = bestTarget(s, { area: 'waste' }); if (to) return { type: 'move', from: { area: 'waste' }, to }; }
    if (s.stock.length || s.waste.length) return { type: 'draw' };
    return { type: 'undo' };
  }
};
export { clone };
