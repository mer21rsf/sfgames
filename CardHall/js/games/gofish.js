// Go Fish
import { rank, suit, fullDeck, shuffle, hasAll, btn, seatSummaries, rankResults, rankName } from './cards.js?v=20261206b';

const sortHand = h => h.sort((a, b) => (rank(a) - rank(b)) || (suit(a) - suit(b)));

function makeBooks(s, seat) {
  const h = s.hands[seat], made = [];
  for (let r = 2; r <= 14; r++) {
    const set = h.filter(c => rank(c) === r);
    if (set.length === 4) { s.books[seat].push(r); s.hands[seat] = h.filter(c => rank(c) !== r); made.push(r); return made.concat(makeBooks(s, seat)); }
  }
  return made;
}

function nextTurn(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (s.hands[i].length || s.stock.length) return i;
  }
  return -1;
}

function checkOver(s) {
  const total = s.books.reduce((a, b) => a + b.length, 0);
  if (total === 13 || (!s.stock.length && s.hands.every(h => !h.length))) {
    s.over = true;
    s.results = rankResults(s, i => s.books[i].length, true);
    const w = s.results[0].seat;
    s.msg = { en: `${s.players[w].name} wins with ${s.books[w].length} books! 🎉`, fil: `Panalo si ${s.players[w].name} sa ${s.books[w].length} libro! 🎉` };
    return true;
  }
  return false;
}

// When it becomes a player's turn with an empty hand they draw one first.
function prepTurn(s) {
  let guard = 0;
  while (!s.over && !s.hands[s.turn].length && guard++ < 20) {
    if (s.stock.length) { s.hands[s.turn].push(s.stock.pop()); sortHand(s.hands[s.turn]); makeBooks(s, s.turn); }
    if (checkOver(s)) return;
    if (!s.hands[s.turn].length) { const nt = nextTurn(s, s.turn); if (nt < 0) { checkOver(s); return; } s.turn = nt; }
  }
}

export default {
  id: 'gofish', name: 'Go Fish', fil: 'Go Fish', icon: '🐟', color: '#1fa3a3',
  minPlayers: 2, maxPlayers: 6, defaultPlayers: 4, scoreLabel: 'books', scoreFil: 'libro',
  desc: 'Ask friends for cards and collect sets of four!',
  descFil: 'Humingi ng baraha at mangolekta ng tig-apat!',
  howTo: [
    'Everyone gets 7 cards (5 cards if 4 or more players).',
    'On your turn, tap a card in your hand, then ask a player for that number.',
    'If they have it, they give you ALL of them and you go again!',
    'If not — Go Fish! Draw a card. If you fish the number you asked for, go again.',
    'Four of the same number make a BOOK. Most books at the end wins!'
  ],
  howToFil: [
    'Tig-7 na baraha (5 kung 4 o higit pa ang manlalaro).',
    'Sa turno mo, pumili ng baraha, tapos hingin ang numerong iyon sa isang kalaro.',
    'Kung meron siya, ibibigay niya LAHAT at ikaw ulit!',
    'Kung wala — Go Fish! Bumunot. Kung nakuha mo ang hinihingi mo, ikaw ulit.',
    'Apat na parehong numero = LIBRO. Pinakamaraming libro ang panalo!'
  ],

  setup(players, rng) {
    const deck = shuffle(fullDeck(), rng);
    const n = players.length, k = n >= 4 ? 5 : 7;
    const s = {
      game: 'gofish', players, hands: players.map(() => sortHand(deck.splice(0, k))), stock: deck,
      books: players.map(() => []), turn: 0, over: false, results: null, asked: players.map(() => []),
      msg: { en: `${players[0].name} asks first!`, fil: `Si ${players[0].name} ang unang hihingi!` }
    };
    players.forEach((_, i) => makeBooks(s, i));
    prepTurn(s);
    return s;
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    if (a.type !== 'ask') return { ok: false, error: 'Unknown move' };
    const P = s.players[seat].name, t = +a.target;
    const cs = (a.cards || []).map(Number);
    if (cs.length !== 1 || !hasAll(s.hands[seat], cs)) return { ok: false, error: 'Tap one card to choose the number to ask for.' };
    if (!(t >= 0 && t < s.players.length) || t === seat || !s.hands[t].length) return { ok: false, error: 'Pick a player who still has cards.' };
    const r = rank(cs[0]), Q = s.players[t].name;
    s.asked[seat] = [...s.asked[seat].filter(x => x !== r), r];
    const got = s.hands[t].filter(c => rank(c) === r);
    let again = false, sound = 'fish';
    if (got.length) {
      s.hands[t] = s.hands[t].filter(c => rank(c) !== r);
      s.hands[seat].push(...got); sortHand(s.hands[seat]);
      s.asked[t] = s.asked[t].filter(x => x !== r);
      s.msg = { en: `${Q} gave ${P} ${got.length} × ${rankName(r)}!`, fil: `Binigyan ni ${Q} si ${P} ng ${got.length} × ${rankName(r)}!` };
      again = true; sound = 'good';
    } else {
      s.msg = { en: `${Q}: "Go Fish!" 🐟`, fil: `${Q}: "Go Fish!" 🐟` };
      if (s.stock.length) {
        const c = s.stock.pop(); s.hands[seat].push(c); sortHand(s.hands[seat]);
        if (rank(c) === r) { again = true; s.msg = { en: `${P} fished a ${rankName(r)}! Go again!`, fil: `Nakabingwit si ${P} ng ${rankName(r)}! Ulit!` }; sound = 'good'; }
      }
    }
    const books = makeBooks(s, seat);
    if (books.length) { s.msg = { en: s.msg.en + ` 📚 Book of ${books.map(rankName).join(', ')}!`, fil: s.msg.fil + ` 📚 Libro ng ${books.map(rankName).join(', ')}!` }; sound = 'win'; }
    if (checkOver(s)) return { ok: true, sound: 'win' };
    if (!again) { const nt = nextTurn(s, seat); if (nt >= 0) s.turn = nt; }
    prepTurn(s);
    checkOver(s);
    return { ok: true, sound };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    return {
      seats: seatSummaries(s, i => ({ info: `📚 ${s.books[i].length}`, books: s.books[i].slice(), out: !s.hands[i].length })),
      hand: me >= 0 ? s.hands[me].slice() : [],
      center: [
        { id: 'stock', label: `Pond (${s.stock.length})`, labelFil: `Lawa (${s.stock.length})`, cards: [], faceDown: s.stock.length, pond: true }
      ],
      buttons: myTurn ? [btn('ask', 'Ask', 'Humingi', '🙋', { cards: 'one', pick: 'player', primary: true })] : []
    };
  },

  ai(s, seat, diff, rng) {
    const hand = s.hands[seat];
    const n = s.players.length;
    const others = [...Array(n).keys()].filter(i => i !== seat && s.hands[i].length);
    const myRanks = [...new Set(hand.map(rank))];
    let r, t;
    if (diff >= 2) {
      // remember who asked for what (Hard forgets sometimes)
      for (const i of others) {
        const hit = s.asked[i].filter(x => myRanks.includes(x));
        if (hit.length && (diff >= 3 || rng() < 0.7)) { r = hit[hit.length - 1]; t = i; break; }
      }
    }
    if (r === undefined) {
      if (diff === 0) r = myRanks[rng.int(myRanks.length)];
      else { const cnt = r2 => hand.filter(c => rank(c) === r2).length; myRanks.sort((a, b) => cnt(b) - cnt(a)); r = myRanks[0]; }
      t = diff >= 1 ? others.slice().sort((a, b) => s.hands[b].length - s.hands[a].length)[rng() < 0.5 ? 0 : rng.int(others.length)] : others[rng.int(others.length)];
    }
    return { type: 'ask', cards: [hand.find(c => rank(c) === r)], target: t };
  }
};
