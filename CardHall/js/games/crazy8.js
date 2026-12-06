// Crazy Eights
import { rank, suit, fullDeck, shuffle, removeCards, hasAll, btn, seatSummaries, rankResults, label, SUITS, SUIT_NAMES } from './cards.js?v=20261206b';

const sortHand = h => h.sort((a, b) => (suit(a) - suit(b)) || (rank(a) - rank(b)));
const playable = (s, c) => rank(c) === 8 || suit(c) === s.suit || rank(c) === s.topRank;
const cardPts = c => (rank(c) === 8 ? 50 : Math.min(10, rank(c) === 14 ? 1 : rank(c)));

function refill(s) {
  if (s.stock.length || s.discard.length <= 1) return;
  const top = s.discard.pop();
  s.stock = shuffle(s.discard, s.rngSeedFn ? s.rngSeedFn : Math.random);
  s.discard = [top];
}

export default {
  id: 'crazy8', name: 'Crazy Eights', fil: 'Crazy Eights', icon: '8️⃣', color: '#d94f9a',
  minPlayers: 2, maxPlayers: 6, defaultPlayers: 4, scoreLabel: 'points left', scoreFil: 'puntos',
  desc: 'Match the suit or number. Eights are wild!',
  descFil: 'Itapat ang suit o numero. Wild ang 8!',
  howTo: [
    'Everyone gets 5 cards (7 cards if only 2 players).',
    'Play a card that matches the top card\'s SUIT or NUMBER.',
    'An 8 can be played anytime — then you choose the new suit!',
    'Can\'t play? Draw one card. If it fits you may play it, or Pass.',
    'First to play all their cards wins!'
  ],
  howToFil: [
    'Tig-5 na baraha (7 kung dalawa lang kayo).',
    'Maglapag ng barahang kapareho ng SUIT o NUMERO ng nasa itaas.',
    'Ang 8 ay puwede kahit kailan — ikaw ang pipili ng bagong suit!',
    'Walang maitapat? Bumunot ng isa. Kung pasok, ilapag, o mag-Pass.',
    'Unang maubusan ang panalo!'
  ],

  setup(players, rng) {
    const deck = shuffle(fullDeck(), rng);
    const n = players.length, k = n === 2 ? 7 : 5;
    const hands = players.map((_, i) => sortHand(deck.splice(0, k)));
    let first = deck.findIndex(c => rank(c) !== 8);
    const top = deck.splice(first, 1)[0];
    return {
      game: 'crazy8', players, hands, stock: deck, discard: [top], suit: suit(top), topRank: rank(top),
      turn: 0, drew: false, over: false, results: null,
      msg: { en: `Match ${label(top)} — suit or number!`, fil: `Itapat sa ${label(top)} — suit o numero!` }
    };
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    const P = s.players[seat].name, hand = s.hands[seat], n = s.players.length;
    if (a.type === 'draw') {
      if (s.drew) return { ok: false, error: 'You already drew. Play or Pass.' };
      refill(s);
      if (s.stock.length) { hand.push(s.stock.pop()); sortHand(hand); }
      s.drew = true;
      s.msg = { en: `${P} drew a card.`, fil: `Bumunot si ${P}.` };
      return { ok: true, sound: 'draw' };
    }
    if (a.type === 'pass') {
      if (!s.drew && (s.stock.length || s.discard.length > 1)) return { ok: false, error: 'Draw a card first.' };
      s.drew = false; s.turn = (seat + 1) % n;
      s.msg = { en: `${P} passed.`, fil: `Nag-pass si ${P}.` };
      return { ok: true, sound: 'pass' };
    }
    if (a.type === 'play') {
      const cs = (a.cards || []).map(Number);
      if (cs.length !== 1 || !hasAll(hand, cs)) return { ok: false, error: 'Pick ONE card.' };
      const c = cs[0];
      if (!playable(s, c)) return { ok: false, error: `It must match ${SUITS[s.suit]} or ${label(s.discard[s.discard.length - 1]).slice(0, -1)}.` };
      if (rank(c) === 8 && !(a.suit >= 0 && a.suit <= 3)) return { ok: false, error: 'Choose a suit for your 8.' };
      removeCards(hand, [c]); s.discard.push(c);
      s.suit = rank(c) === 8 ? +a.suit : suit(c); s.topRank = rank(c);
      s.drew = false;
      s.msg = rank(c) === 8
        ? { en: `${P} played a crazy 8 and picked ${SUITS[s.suit]} ${SUIT_NAMES[s.suit]}!`, fil: `Nag-8 si ${P} at pinili ang ${SUITS[s.suit]}!` }
        : { en: `${P} played ${label(c)}.`, fil: `Inilapag ni ${P} ang ${label(c)}.` };
      if (!hand.length) {
        s.over = true;
        s.results = rankResults(s, i => s.hands[i].reduce((t, x) => t + cardPts(x), 0), false);
        s.msg = { en: `${P} wins! 🎉`, fil: `Panalo si ${P}! 🎉` };
        return { ok: true, sound: 'win' };
      }
      s.turn = (seat + 1) % n;
      return { ok: true, sound: rank(c) === 8 ? 'magic' : 'play' };
    }
    return { ok: false, error: 'Unknown move' };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    const canDraw = s.stock.length || s.discard.length > 1;
    const buttons = myTurn ? [
      btn('play', 'Play', 'Ilapag', '▶', { cards: 'one', primary: true, pick: 'suitIf8' }),
      ...(!s.drew && canDraw ? [btn('draw', 'Draw', 'Bumunot', '🂠')] : [btn('pass', 'Pass', 'Pass', '✋')])
    ] : [];
    return {
      seats: seatSummaries(s),
      hand: me >= 0 ? s.hands[me].slice() : [],
      playableHint: myTurn ? s.hands[me].filter(c => playable(s, c)) : [],
      center: [
        { id: 'stock', label: `Deck (${s.stock.length})`, labelFil: `Deck (${s.stock.length})`, cards: [], faceDown: s.stock.length },
        { id: 'discard', label: `Now: ${SUITS[s.suit]} ${SUIT_NAMES[s.suit]}`, labelFil: `Ngayon: ${SUITS[s.suit]}`, cards: s.discard.slice(-3) }
      ],
      buttons
    };
  },

  ai(s, seat, diff, rng) {
    const hand = s.hands[seat];
    const opts = hand.filter(c => playable(s, c));
    if (!opts.length) return s.drew || !(s.stock.length || s.discard.length > 1) ? { type: 'pass' } : { type: 'draw' };
    const suitCount = [0, 0, 0, 0]; hand.forEach(c => { if (rank(c) !== 8) suitCount[suit(c)]++; });
    const bestSuit = suitCount.indexOf(Math.max(...suitCount));
    let pick;
    if (diff === 0) pick = opts[rng.int(opts.length)];
    else {
      const non8 = opts.filter(c => rank(c) !== 8);
      const danger = s.hands.some((h, i) => i !== seat && h.length <= 2);
      if (non8.length && !(diff >= 3 && danger && opts.length > non8.length && rng() < 0.5)) {
        // play from the suit we hold most of, high cards first (fewer points left)
        non8.sort((a, b) => (suitCount[suit(b)] - suitCount[suit(a)]) || (rank(b) - rank(a)));
        pick = non8[0];
      } else pick = opts.find(c => rank(c) === 8) ?? opts[0];
    }
    return { type: 'play', cards: [pick], suit: rank(pick) === 8 ? (diff === 0 ? rng.int(4) : bestSuit) : undefined };
  }
};
