// Pusoy Dos (Filipino "Big Two")
import { rank, suit, card, fullDeck, shuffle, removeCards, hasAll, combos, btn, seatSummaries, rankResults, label } from './cards.js?v=20261206b';

const pr = r => (r === 2 ? 12 : r - 3);           // 3 lowest ... A, 2 highest
const pv = c => pr(rank(c)) * 4 + suit(c);        // value of one card (0..51)
const CAT = ['', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const CAT_FIL = ['', 'Istret', 'Plas', 'Pul Haws', 'Kwatro', 'Istret Plas'];

export function classify(cards) {
  const n = cards.length;
  if (![1, 2, 3, 5].includes(n)) return null;
  const rs = cards.map(rank);
  if (n === 1) return { kind: 1, key: pv(cards[0]), name: 'Single', fil: 'Isa' };
  if (n === 2 || n === 3) {
    if (!rs.every(r => r === rs[0])) return null;
    return n === 2
      ? { kind: 2, key: Math.max(...cards.map(pv)), name: 'Pair', fil: 'Pares' }
      : { kind: 3, key: pr(rs[0]), name: 'Three of a kind', fil: 'Trio' };
  }
  // five cards
  const counts = {};
  rs.forEach(r => counts[r] = (counts[r] || 0) + 1);
  const groups = Object.entries(counts).map(([r, k]) => [+r, k]).sort((a, b) => b[1] - a[1]);
  const flush = cards.every(c => suit(c) === suit(cards[0]));
  const nat = [...rs].sort((a, b) => a - b);
  let straightTop = 0;
  if (groups.length === 5) {
    if (nat[4] - nat[0] === 4) straightTop = nat[4];
    else if (nat.join() === '2,3,4,5,14') straightTop = 5;
  }
  const topOfStraight = () => { const c = cards.find(x => rank(x) === straightTop); return straightTop * 4 + suit(c); };
  let cat = 0, key = 0;
  if (straightTop && flush) { cat = 5; key = topOfStraight(); }
  else if (groups[0][1] === 4) { cat = 4; key = pr(groups[0][0]); }
  else if (groups[0][1] === 3 && groups[1][1] === 2) { cat = 3; key = pr(groups[0][0]); }
  else if (flush) { cat = 2; key = Math.max(...cards.map(pv)); }
  else if (straightTop) { cat = 1; key = topOfStraight(); }
  else return null;
  return { kind: 5, cat, key: cat * 1000 + key, name: CAT[cat], fil: CAT_FIL[cat] };
}

const beats = (a, b) => !b || (a.kind === b.kind && a.key > b.key);

function nextActive(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (s.hands[i].length) return i; }
  return from;
}

export function legalPlays(s, seat) {
  const hand = s.hands[seat];
  const out = [];
  for (const k of [1, 2, 3, 5]) {
    if (s.table && s.table.kind !== k) continue;
    for (const cs of combos(hand, k)) {
      const t = classify(cs);
      if (!t) continue;
      if (s.firstPlay && !cs.includes(s.startCard)) continue;
      if (s.table && !beats(t, s.table)) continue;
      out.push({ cards: cs, t });
    }
  }
  return out;
}

const sortHand = h => h.sort((a, b) => pv(a) - pv(b));

export default {
  id: 'pusoy', name: 'Pusoy Dos', fil: 'Pusoy Dos', icon: '🃏', color: '#e8743b',
  minPlayers: 2, maxPlayers: 4, defaultPlayers: 4,
  desc: 'Get rid of all your cards first! 2 is the highest card.',
  descFil: 'Unahang maubos ang baraha! Ang 2 ang pinakamataas.',
  howTo: [
    'Everyone gets 13 cards. The player with 3♣ goes first and must play it.',
    'Play a single, a pair, three of a kind, or a 5-card hand (straight, flush, full house, four of a kind + 1, straight flush).',
    'The next player must play the SAME number of cards but higher — or Pass.',
    'Card order: 3 4 5 6 7 8 9 10 J Q K A 2. Suits: ♣ < ♠ < ♥ < ♦.',
    'If everyone passes, the last player starts fresh with anything. First to empty their hand wins!'
  ],
  howToFil: [
    'Tig-13 na baraha. Ang may 3♣ ang mauuna at dapat itong ilapag.',
    'Puwedeng isa, pares, trio, o 5 baraha (istret, plas, pul haws, kwatro + 1, istret plas).',
    'Ang susunod ay dapat maglapag ng KAPAREHONG bilang pero mas mataas — o Pass.',
    'Ayos: 3 4 5 6 7 8 9 10 J Q K A 2. Suit: ♣ < ♠ < ♥ < ♦.',
    'Kapag lahat nag-pass, bago ulit ang laro ng huling naglapag. Unang maubusan ang panalo!'
  ],

  setup(players, rng) {
    const deck = shuffle(fullDeck(), rng);
    const n = players.length;
    const hands = players.map((_, i) => sortHand(deck.slice(i * 13, i * 13 + 13)));
    // Starter: holder of 3♣, or the lowest card dealt if 3♣ is not in play.
    let startCard = card(3, 0);
    if (!hands.some(h => h.includes(startCard))) startCard = hands.flat().sort((a, b) => pv(a) - pv(b))[0];
    const turn = hands.findIndex(h => h.includes(startCard));
    return {
      game: 'pusoy', players, hands, turn, table: null, lead: turn, passes: 0,
      firstPlay: true, startCard, over: false, results: null, passed: Array(n).fill(false),
      msg: { en: `${players[turn].name} has ${label(startCard)} and starts!`, fil: `${players[turn].name} ang may ${label(startCard)} at mauuna!` }
    };
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    const P = s.players[seat].name;
    if (a.type === 'pass') {
      if (!s.table) return { ok: false, error: 'You start this round — play any cards.' };
      s.passes++; s.passed[seat] = true;
      const active = s.hands.filter(h => h.length).length;
      if (s.passes >= active - 1) {
        s.table = null; s.passes = 0; s.passed.fill(false);
        s.turn = s.hands[s.lead].length ? s.lead : nextActive(s, s.lead);
        s.msg = { en: `Everyone passed. ${s.players[s.turn].name} starts fresh!`, fil: `Lahat nag-pass. Bago ang laro ni ${s.players[s.turn].name}!` };
      } else {
        s.turn = nextActive(s, seat);
        s.msg = { en: `${P} passed.`, fil: `Nag-pass si ${P}.` };
      }
      return { ok: true, sound: 'pass' };
    }
    if (a.type === 'play') {
      const cs = (a.cards || []).map(Number);
      if (!hasAll(s.hands[seat], cs)) return { ok: false, error: 'Pick cards from your hand.' };
      const t = classify(cs);
      if (!t) return { ok: false, error: 'That is not a valid combo.' };
      if (s.firstPlay && !cs.includes(s.startCard)) return { ok: false, error: `Your first play must include ${label(s.startCard)}.` };
      if (s.table && t.kind !== s.table.kind) return { ok: false, error: `You must play ${s.table.kind} card(s).` };
      if (!beats(t, s.table)) return { ok: false, error: 'Too low! Play something higher or Pass.' };
      removeCards(s.hands[seat], cs);
      s.table = { cards: cs.sort((x, y) => pv(x) - pv(y)), kind: t.kind, key: t.key, name: t.name, fil: t.fil, owner: seat };
      s.firstPlay = false; s.lead = seat; s.passes = 0; s.passed.fill(false);
      s.msg = { en: `${P} played ${t.name}.`, fil: `${P}: ${t.fil}.` };
      if (!s.hands[seat].length) {
        s.over = true;
        s.results = rankResults(s, i => s.hands[i].length, false);
        s.msg = { en: `${P} wins! 🎉`, fil: `Panalo si ${P}! 🎉` };
        return { ok: true, sound: 'win' };
      }
      s.turn = nextActive(s, seat);
      return { ok: true, sound: 'play' };
    }
    return { ok: false, error: 'Unknown move' };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    const buttons = myTurn ? [
      btn('play', 'Play', 'Ilapag', '▶', { cards: 'many', primary: true }),
      ...(s.table ? [btn('pass', 'Pass', 'Pass', '✋')] : [])
    ] : [];
    return {
      seats: seatSummaries(s, i => ({ info: s.passed[i] ? 'Passed' : (s.table && s.table.owner === i ? 'Top play' : '') })),
      hand: me >= 0 ? s.hands[me].slice() : [],
      handSort: 'pusoy',
      center: [s.table
        ? { id: 'table', label: `${s.table.name} — ${s.players[s.table.owner].name}`, labelFil: `${s.table.fil} — ${s.players[s.table.owner].name}`, cards: s.table.cards }
        : { id: 'table', label: 'Free play — any combo', labelFil: 'Malaya — kahit ano', cards: [] }],
      buttons
    };
  },

  ai(s, seat, diff, rng) {
    const plays = legalPlays(s, seat);
    const canPass = !!s.table;
    if (!plays.length) return { type: 'pass' };
    const hand = s.hands[seat];
    const cnt = {}; hand.forEach(c => cnt[rank(c)] = (cnt[rank(c)] || 0) + 1);
    const danger = s.hands.some((h, i) => i !== seat && h.length && h.length <= 2);
    const cost = p => {
      let v = p.cards.reduce((a, c) => a + pv(c), 0) / p.cards.length;
      if (diff >= 2) {
        for (const c of p.cards) {
          if (cnt[rank(c)] > p.cards.filter(x => rank(x) === rank(c)).length) v += 10; // breaks a pair/trio
          if (rank(c) === 2 && !danger) v += 25;
        }
      }
      return v;
    };
    if (diff === 0) { // Easy: sometimes passes, plays something cheap-ish at random
      if (canPass && rng() < 0.3) return { type: 'pass' };
      plays.sort((a, b) => cost(a) - cost(b));
      return { type: 'play', cards: plays[Math.floor(rng() * Math.min(3, plays.length))].cards };
    }
    if (!s.table) {
      // Leading: dump the lowest card, inside the biggest combo that contains it
      const low = hand.slice().sort((a, b) => pv(a) - pv(b))[0];
      let opts = plays.filter(p => p.cards.includes(low));
      if (diff >= 3 && danger) {
        const multi = plays.filter(p => p.cards.length > 1);
        if (multi.length) opts = multi; else return { type: 'play', cards: [hand.slice().sort((a, b) => pv(b) - pv(a))[0]] };
      }
      if (!opts.length) opts = plays;
      opts.sort((a, b) => (b.cards.length - a.cards.length) || (cost(a) - cost(b)));
      return { type: 'play', cards: opts[0].cards };
    }
    plays.sort((a, b) => cost(a) - cost(b));
    const best = plays[0];
    // Hard+: hold big cards early unless someone is close to winning
    if (diff >= 2 && !danger && hand.length > 6 && cost(best) > 40 && rng() < 0.7) return { type: 'pass' };
    if (diff >= 3 && danger) return { type: 'play', cards: plays[plays.length - 1].cards };
    return { type: 'play', cards: best.cards };
  }
};
