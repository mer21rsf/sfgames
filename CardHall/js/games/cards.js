// Shared card helpers. A card is a number 0..51.
// rank = (c >> 2) + 2  -> 2..14 (11=J, 12=Q, 13=K, 14=A)
// suit = c & 3         -> 0=♣ 1=♠ 2=♥ 3=♦  (also the Pusoy Dos suit order)
export const SUITS = ['♣', '♠', '♥', '♦'];
export const SUIT_NAMES = ['Clubs', 'Spades', 'Hearts', 'Diamonds'];
export const RANK_TXT = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export const rank = c => (c >> 2) + 2;
export const suit = c => c & 3;
export const isRed = c => suit(c) >= 2;
export const card = (r, s) => ((r - 2) << 2) | s;
export const label = c => RANK_TXT[rank(c)] + SUITS[suit(c)];
export const rankName = r => RANK_TXT[r];
export const fullDeck = () => Array.from({ length: 52 }, (_, i) => i);

// Small seeded random generator so games can be replayed / synced.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  const f = () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = n => Math.floor(f() * n);
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}

export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function removeCards(hand, cards) {
  for (const c of cards) {
    const i = hand.indexOf(c);
    if (i >= 0) hand.splice(i, 1);
  }
}
export const hasAll = (hand, cards) => cards.every(c => hand.includes(c)) && new Set(cards).size === cards.length;

export function combos(arr, k, start = 0, cur = [], out = []) {
  if (cur.length === k) { out.push(cur.slice()); return out; }
  for (let i = start; i <= arr.length - (k - cur.length); i++) {
    cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop();
  }
  return out;
}

// Deep copy for plain JSON state.
export const clone = o => JSON.parse(JSON.stringify(o));

// Helper for building a localized button descriptor.
// cards: 'none' | 'one' | 'many'   pick: null | 'player' | 'meld' | 'suit' | 'amount'
export const btn = (type, label, fil, icon, opts = {}) => ({ type, label, fil, icon, cards: 'none', pick: null, ...opts });

// Standard per-seat summary for the view.
export function seatSummaries(state, extra = () => ({})) {
  return state.players.map((p, i) => ({
    name: p.name, avatar: p.avatar, color: p.color, bot: !!p.bot,
    count: state.hands ? (state.hands[i] || []).length : 0,
    isTurn: state.turn === i && !state.over,
    ...extra(i)
  }));
}

export function rankResults(state, scoreOf, higherIsBetter) {
  const list = state.players.map((p, i) => ({ seat: i, score: scoreOf(i) }));
  list.sort((a, b) => higherIsBetter ? b.score - a.score : a.score - b.score);
  let place = 0, last = null;
  list.forEach((r, idx) => { if (r.score !== last) { place = idx + 1; last = r.score; } r.place = place; });
  return list;
}
