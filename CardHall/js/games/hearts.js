// Hearts — 4 players. Avoid hearts (1 point each) and the Queen of Spades (13 points). Lowest score wins.
import { rank, suit, card, fullDeck, shuffle, makeRng, removeCards, hasAll, btn, seatSummaries, label } from './cards.js?v=20261206b';

const QS = card(12, 1), TWO_C = card(2, 0);
const HEART = 2, SPADE = 1;
const DIRS = [1, 3, 2, 0];                       // pass left, right, across, keep
const DIR_EN = { 1: 'left', 3: 'right', 2: 'across', 0: '' }, DIR_FIL = { 1: 'kaliwa', 3: 'kanan', 2: 'katapat', 0: '' };
const sortHand = h => h.sort((a, b) => ([0, 3, 1, 2].indexOf(suit(a)) - [0, 3, 1, 2].indexOf(suit(b))) || (rank(a) - rank(b)));
const points = cards => cards.reduce((t, c) => t + (suit(c) === HEART ? 1 : c === QS ? 13 : 0), 0);

function deal(s) {
  const rng = makeRng(s.seed + s.round * 7919);
  const deck = shuffle(fullDeck(), rng);
  s.hands = [0, 1, 2, 3].map(i => sortHand(deck.slice(i * 13, i * 13 + 13)));
  s.taken = [[], [], [], []]; s.trick = []; s.heartsBroken = false; s.firstTrick = true;
  s.passDir = DIRS[s.round % 4]; s.passed = {};
  if (s.passDir) {
    s.phase = 'pass'; s.turn = 0;
    s.msg = { en: `Round ${s.round + 1}: choose 3 cards to pass ${DIR_EN[s.passDir]}.`, fil: `Round ${s.round + 1}: pumili ng 3 barahang ipapasa sa ${DIR_FIL[s.passDir]}.` };
  } else startPlay(s, { en: `Round ${s.round + 1}: no passing this time!`, fil: `Round ${s.round + 1}: walang pasahan ngayon!` });
}
function startPlay(s, msg) {
  s.phase = 'play';
  s.turn = s.leader = s.hands.findIndex(h => h.includes(TWO_C));
  s.msg = { en: (msg ? msg.en + ' ' : '') + `${s.players[s.turn].name} leads with 2♣.`, fil: (msg ? msg.fil + ' ' : '') + `Si ${s.players[s.turn].name} ang mauuna (2♣).` };
}

export function legalCards(s, seat) {
  const hand = s.hands[seat];
  if (!s.trick.length) {
    if (s.firstTrick) return hand.includes(TWO_C) ? [TWO_C] : hand;
    const nonHearts = hand.filter(c => suit(c) !== HEART);
    return s.heartsBroken || !nonHearts.length ? hand : nonHearts;
  }
  const led = suit(s.trick[0].c);
  const follow = hand.filter(c => suit(c) === led);
  if (follow.length) return follow;
  if (s.firstTrick) { const safe = hand.filter(c => suit(c) !== HEART && c !== QS); if (safe.length) return safe; }
  return hand;
}

function trickWinner(trick) {
  const led = suit(trick[0].c);
  let best = trick[0];
  for (const t of trick) if (suit(t.c) === led && rank(t.c) > rank(best.c)) best = t;
  return best.seat;
}

export default {
  id: 'hearts', name: 'Hearts', fil: 'Hearts', icon: '❤️', color: '#e2334a',
  minPlayers: 4, maxPlayers: 4, defaultPlayers: 4, scoreLabel: 'points', scoreFil: 'puntos',
  options: [{ key: 'target', label: 'Game length', fil: 'Haba', values: [[0, 'One round'], [50, 'To 50 points'], [100, 'To 100 points']], def: 50 }],
  desc: 'Don\'t take hearts or the Queen of Spades! Lowest score wins.',
  descFil: 'Iwasan ang puso at ang Reyna ng Ispada! Pinakamababang puntos ang panalo.',
  howTo: [
    'Four players, 13 cards each. First, pass 3 cards (left, right, across — every 4th round no passing).',
    'Whoever has 2♣ starts. Everyone must play the SAME suit as the first card if they can.',
    'The highest card of that suit wins the trick and starts the next one.',
    'Every ♥ you win is 1 point. The Queen of Spades (Q♠) is 13 points! You can\'t start with ♥ until a heart has been played.',
    'Take ALL the hearts and Q♠ ("shoot the moon") and everyone else gets 26 points! Lowest score at the end wins.'
  ],
  howToFil: [
    'Apat na manlalaro, tig-13 baraha. Una, ipasa ang 3 baraha (kaliwa, kanan, katapat — bawat ika-4 na round walang pasahan).',
    'Ang may 2♣ ang mauuna. Dapat sumunod sa KAPAREHONG suit kung meron.',
    'Ang pinakamataas sa suit na iyon ang panalo sa trick at siya ang susunod na mauuna.',
    'Bawat ♥ na makuha mo ay 1 puntos. Ang Reyna ng Ispada (Q♠) ay 13 puntos! Bawal magsimula ng ♥ hangga\'t walang naglalabas ng puso.',
    'Kunin LAHAT ng puso at Q♠ ("shoot the moon") at 26 puntos ang iba! Pinakamababang puntos ang panalo.'
  ],

  setup(players, rng, opts = {}) {
    const target = [0, 50, 100].includes(+opts.target) ? +opts.target : 50;
    const s = { game: 'hearts', players, seed: rng.int(1e9), round: 0, scores: [0, 0, 0, 0], target, over: false, results: null, lastTrick: null };
    deal(s);
    return s;
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (a.type === 'next') {
      if (s.phase === 'trickEnd') {
        const w = s.lastTrick.winner;
        s.taken[w].push(...s.trick.map(t => t.c));
        s.trick = []; s.firstTrick = false;
        if (s.hands.every(h => !h.length)) return endRound(s);
        s.phase = 'play'; s.turn = s.leader = w;
        s.msg = { en: `${s.players[w].name} leads.`, fil: `Si ${s.players[w].name} ang mauuna.` };
        return { ok: true };
      }
      if (s.phase === 'roundEnd') { s.round++; deal(s); return { ok: true, sound: 'deal' }; }
      return { ok: true };
    }
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    const P = s.players[seat].name;
    const cs = (a.cards || []).map(Number);
    if (a.type === 'give') {
      if (s.phase !== 'pass') return { ok: false, error: 'Not passing now.' };
      if (cs.length !== 3 || !hasAll(s.hands[seat], cs)) return { ok: false, error: 'Select exactly 3 cards to pass.' };
      removeCards(s.hands[seat], cs); s.passed[seat] = cs;
      if (Object.keys(s.passed).length < 4) {
        s.turn = (seat + 1) % 4;
        s.msg = { en: `${P} chose 3 cards. ${s.players[s.turn].name}'s turn to pass.`, fil: `Nakapili na si ${P}. Turno ni ${s.players[s.turn].name}.` };
        return { ok: true, sound: 'draw' };
      }
      for (let i = 0; i < 4; i++) s.hands[(i + s.passDir) % 4].push(...s.passed[i]);
      s.hands.forEach(sortHand);
      startPlay(s, { en: 'Cards passed!', fil: 'Naipasa na!' });
      return { ok: true, sound: 'deal' };
    }
    if (a.type === 'play') {
      if (s.phase !== 'play') return { ok: false, error: 'Wait…' };
      if (cs.length !== 1 || !hasAll(s.hands[seat], cs)) return { ok: false, error: 'Pick ONE card.' };
      const c = cs[0];
      if (!legalCards(s, seat).includes(c)) {
        const why = !s.trick.length && s.firstTrick ? 'Start with 2♣.' : !s.trick.length ? 'Hearts are not broken yet — lead another suit.'
          : s.hands[seat].some(x => suit(x) === suit(s.trick[0].c)) ? 'You must follow the suit that was led.' : 'No points on the first trick.';
        return { ok: false, error: why };
      }
      removeCards(s.hands[seat], [c]);
      s.trick.push({ seat, c });
      if (suit(c) === HEART && !s.heartsBroken) { s.heartsBroken = true; }
      if (s.trick.length < 4) {
        s.turn = (seat + 1) % 4;
        s.msg = { en: `${P} played ${label(c)}.${suit(c) === HEART ? ' ♥' : ''}`, fil: `Inilabas ni ${P} ang ${label(c)}.` };
        return { ok: true, sound: c === QS ? 'miss' : 'play' };
      }
      const w = trickWinner(s.trick), pts = points(s.trick.map(t => t.c));
      s.lastTrick = { winner: w, pts };
      s.phase = 'trickEnd'; s.turn = -1;
      s.msg = pts ? { en: `${s.players[w].name} takes the trick (+${pts}).`, fil: `Kay ${s.players[w].name} ang trick (+${pts}).` }
        : { en: `${s.players[w].name} takes the trick.`, fil: `Kay ${s.players[w].name} ang trick.` };
      return { ok: true, sound: pts ? 'miss' : 'play', delay: 1400, next: { type: 'next' } };
    }
    return { ok: false, error: 'Unknown move' };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    let buttons = [], hint = [], info = null;
    if (myTurn && s.phase === 'pass') {
      buttons = [btn('give', `Pass 3 ${DIR_EN[s.passDir]}`, `Ipasa 3 sa ${DIR_FIL[s.passDir]}`, '🎁', { cards: 'many', primary: true })];
      info = { en: `Pick 3 cards to pass ${DIR_EN[s.passDir]}`, fil: `Pumili ng 3 ipapasa sa ${DIR_FIL[s.passDir]}` };
    } else if (myTurn && s.phase === 'play') {
      buttons = [btn('play', 'Play', 'Ilabas', '▶', { cards: 'one', primary: true })];
      hint = legalCards(s, me);
    }
    if (!info && me >= 0) info = { en: `This round: ${points(s.taken[me])} pts · Total: ${s.scores[me]}`, fil: `Ngayong round: ${points(s.taken[me])} · Kabuuan: ${s.scores[me]}` };
    return {
      seats: seatSummaries(s, i => ({ info: `🏆 ${s.scores[i]}` + (points(s.taken[i]) ? ` · +${points(s.taken[i])}` : ''), winner: s.phase === 'trickEnd' && s.lastTrick && s.lastTrick.winner === i })),
      hand: me >= 0 ? s.hands[me].slice() : [],
      playableHint: hint,
      handInfo: info,
      center: [{ id: 'trick', label: s.heartsBroken ? 'Trick · ♥ broken' : 'Trick', labelFil: s.heartsBroken ? 'Trick · may ♥ na' : 'Trick', cards: s.trick.map(t => t.c), tags: s.trick.map(t => s.players[t.seat].name), slots: 4 }],
      buttons
    };
  },

  ai(s, seat, diff, rng) {
    const hand = s.hands[seat];
    if (s.phase === 'pass') {
      if (diff === 0) return { type: 'give', cards: shuffle(hand.slice(), rng).slice(0, 3) };
      const danger = c => (c === QS ? 100 : 0) + (suit(c) === SPADE && rank(c) > 12 ? 60 : 0) + (suit(c) === HEART ? 20 + rank(c) : 0) + rank(c);
      return { type: 'give', cards: hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3) };
    }
    const legal = legalCards(s, seat);
    if (diff === 0 || legal.length === 1) return { type: 'play', cards: [legal[rng.int(legal.length)]] };
    const byRank = arr => arr.slice().sort((a, b) => rank(a) - rank(b));
    if (!s.trick.length) {
      // lead the lowest safe card (keep Q♠ and high spades away from the lead)
      const safe = legal.filter(c => c !== QS && !(suit(c) === SPADE && rank(c) > 12));
      return { type: 'play', cards: [byRank(safe.length ? safe : legal)[0]] };
    }
    const led = suit(s.trick[0].c);
    const trickPts = points(s.trick.map(t => t.c));
    if (suit(legal[0]) === led) {
      const high = Math.max(...s.trick.filter(t => suit(t.c) === led).map(t => rank(t.c)));
      if (led === SPADE && legal.includes(QS) && high > 12) return { type: 'play', cards: [QS] };   // dump Q♠ safely
      const under = byRank(legal.filter(c => rank(c) < high && c !== QS));
      if (under.length) return { type: 'play', cards: [under[under.length - 1]] };                  // duck as high as possible
      if (s.trick.length === 3 && trickPts === 0) { const noQ = legal.filter(c => c !== QS); return { type: 'play', cards: [byRank(noQ.length ? noQ : legal).pop()] }; }
      const noQ = legal.filter(c => c !== QS);
      return { type: 'play', cards: [byRank(noQ.length ? noQ : legal)[0]] };
    }
    // void in the led suit: dump trouble
    if (legal.includes(QS)) return { type: 'play', cards: [QS] };
    if (diff >= 2) { const bigSp = byRank(legal.filter(c => suit(c) === SPADE && rank(c) > 12)); if (bigSp.length) return { type: 'play', cards: [bigSp.pop()] }; }
    const hearts = byRank(legal.filter(c => suit(c) === HEART));
    if (hearts.length) return { type: 'play', cards: [hearts.pop()] };
    return { type: 'play', cards: [byRank(legal).pop()] };
  }
};

function endRound(s) {
  const pts = s.taken.map(points);
  const moon = pts.findIndex(p => p === 26);
  const add = moon >= 0 ? pts.map((_, i) => (i === moon ? 0 : 26)) : pts;
  add.forEach((p, i) => { s.scores[i] += p; });
  const line = s.players.map((p, i) => `${p.name} +${add[i]}`).join(', ');
  const moonMsg = moon >= 0 ? { en: `🌙 ${s.players[moon].name} SHOT THE MOON! `, fil: `🌙 SHOOT THE MOON si ${s.players[moon].name}! ` } : { en: '', fil: '' };
  if (s.target === 0 || Math.max(...s.scores) >= s.target) {
    s.over = true; s.turn = -1; s.phase = 'done';
    const list = s.players.map((_, i) => ({ seat: i, score: s.scores[i] })).sort((a, b) => a.score - b.score);
    let place = 0, last = null;
    list.forEach((r, k) => { if (r.score !== last) { place = k + 1; last = r.score; } r.place = place; });
    s.results = list;
    s.msg = { en: moonMsg.en + `${s.players[list[0].seat].name} wins with the lowest score! 🎉`, fil: moonMsg.fil + `Panalo si ${s.players[list[0].seat].name}! 🎉` };
    return { ok: true, sound: 'win' };
  }
  s.phase = 'roundEnd'; s.turn = -1;
  s.msg = { en: moonMsg.en + `Round over: ${line}.`, fil: moonMsg.fil + `Tapos ang round: ${line}.` };
  return { ok: true, sound: 'meld', delay: 3800, next: { type: 'next' } };
}
