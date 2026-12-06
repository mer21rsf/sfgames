// Tong-its (Filipino rummy for 3 players; 2 also allowed)
import { rank, suit, fullDeck, shuffle, removeCards, hasAll, btn, seatSummaries, label } from './cards.js?v=20261206b';

const nr = c => (rank(c) === 14 ? 1 : rank(c));              // Ace is LOW (1) in Tong-its
export const pts = c => Math.min(10, nr(c));                   // A=1, 2-10, J/Q/K=10
const handPts = h => h.reduce((a, c) => a + pts(c), 0);
const sortHand = h => h.sort((a, b) => (suit(a) - suit(b)) || (nr(a) - nr(b)));

export function isMeld(cs) {
  if (cs.length < 3 || new Set(cs).size !== cs.length) return false;
  if (cs.every(c => rank(c) === rank(cs[0]))) return cs.length <= 4;
  if (!cs.every(c => suit(c) === suit(cs[0]))) return false;
  const r = cs.map(nr).sort((a, b) => a - b);
  return r.every((x, i) => i === 0 || x === r[i - 1] + 1);
}

// Best arrangement of melds inside a hand (lowest leftover points).
export function solve(hand) {
  const memo = new Map();
  const rec = cards => {
    if (!cards.length) return { p: 0, melds: [] };
    const key = cards.join(',');
    if (memo.has(key)) return memo.get(key);
    const [c, ...rest] = cards;
    let best = (() => { const r = rec(rest); return { p: r.p + pts(c), melds: r.melds }; })();
    // sets containing c
    const same = rest.filter(x => rank(x) === rank(c));
    const setOpts = [];
    if (same.length >= 2) {
      for (let i = 0; i < same.length; i++) for (let j = i + 1; j < same.length; j++) setOpts.push([c, same[i], same[j]]);
      if (same.length === 3) setOpts.push([c, ...same]);
    }
    // runs starting at c (cards are sorted by suit then rank, so c is the lowest of its run)
    const runOpts = [];
    let run = [c];
    for (let v = nr(c) + 1; v <= 13; v++) {
      const nx = rest.find(x => suit(x) === suit(c) && nr(x) === v);
      if (nx === undefined) break;
      run = [...run, nx];
      if (run.length >= 3) runOpts.push(run);
    }
    for (const m of [...setOpts, ...runOpts]) {
      const left = rest.filter(x => !m.includes(x));
      const r = rec(left);
      if (r.p < best.p) best = { p: r.p, melds: [m, ...r.melds] };
    }
    memo.set(key, best);
    return best;
  };
  const sorted = sortHand(hand.slice());
  const r = rec(sorted);
  const used = r.melds.flat();
  return { melds: r.melds, dead: sorted.filter(c => !used.includes(c)), deadPts: r.p };
}

const canAddTo = (meld, cs) => isMeld([...meld, ...cs]);

function finish(s, winner, how) {
  s.over = true;
  const burned = i => !s.melds.some(m => m.owner === i);
  const list = s.players.map((p, i) => ({ seat: i, score: handPts(s.hands[i]), burned: burned(i) }));
  list.sort((a, b) => {
    if (a.seat === winner) return -1;
    if (b.seat === winner) return 1;
    if (a.burned !== b.burned) return a.burned ? 1 : -1;
    return a.score - b.score;
  });
  list.forEach((r, i) => { r.place = i + 1; if (r.burned && r.seat !== winner) r.note = 'Burned (no meld)'; });
  s.results = list;
  s.reveal = true;
  const W = s.players[winner].name;
  const how2 = { tongits: ['TONG-ITS! Empty hand!', 'TONG-ITS! Ubos ang baraha!'], draw: ['wins the Draw!', 'panalo sa Draw!'], stock: ['has the lowest points!', 'ang pinakamababang puntos!'] }[how];
  s.msg = how === 'tongits' ? { en: `${W}: ${how2[0]} 🎉`, fil: `${W}: ${how2[1]} 🎉` } : { en: `${W} ${how2[0]} 🎉`, fil: `${W} ${how2[1]} 🎉` };
}

function endTurn(s, seat) {
  if (!s.hands[seat].length) { finish(s, seat, 'tongits'); return; }
  if (!s.stock.length) {
    // Stock is gone: lowest points among players who exposed a meld wins.
    const cand = s.players.map((_, i) => i).filter(i => s.melds.some(m => m.owner === i));
    const pool = cand.length ? cand : s.players.map((_, i) => i);
    pool.sort((a, b) => handPts(s.hands[a]) - handPts(s.hands[b]));
    finish(s, pool[0], 'stock');
    return;
  }
  s.turn = (seat + 1) % s.players.length;
  s.phase = 'draw';
}

export default {
  id: 'tongits', name: 'Tong-its', fil: 'Tong-its', icon: '🀄', color: '#3b8fe8',
  minPlayers: 2, maxPlayers: 3, defaultPlayers: 3, scoreLabel: 'points left', scoreFil: 'puntos',
  desc: 'Make sets and runs, keep your points low, or empty your hand for TONG-ITS!',
  descFil: 'Bumuo ng trio at istret, babaan ang puntos, o ubusin para sa TONG-ITS!',
  howTo: [
    'Dealer gets 13 cards, others 12. On your turn: draw from the deck, OR take the top discard if it makes a meld right away.',
    'A meld is 3–4 cards of the same rank, or 3+ cards in a row of the same suit (Ace is low: A-2-3).',
    'Lay down melds, add cards to any meld on the table (Sapaw), then discard one card.',
    'Empty your hand = TONG-ITS, instant win! Card points: A=1, 2-10 = number, J/Q/K = 10.',
    'Call DRAW at the start of your turn if you have a meld down and nobody added to it. Lowest points wins. When the deck runs out, lowest points wins. No meld down = Burned!'
  ],
  howToFil: [
    'Ang dealer ay may 13, ang iba 12. Sa turno mo: bumunot sa deck, O kunin ang tapon kung bubuo agad ng meld.',
    'Ang meld ay 3–4 na parehong numero, o 3+ na sunod-sunod na parehong suit (mababa ang Ace: A-2-3).',
    'Ibaba ang meld, magsapaw sa kahit anong meld, tapos magtapon ng isa.',
    'Ubos ang baraha = TONG-ITS, panalo agad! Puntos: A=1, 2-10 = numero, J/Q/K = 10.',
    'Tumawag ng DRAW sa simula ng turno kung may meld ka at walang nagsapaw. Pinakamababang puntos ang panalo. Kapag ubos ang deck, pinakamababa ang panalo. Walang meld = Sunog!'
  ],

  setup(players, rng) {
    const deck = shuffle(fullDeck(), rng);
    const n = players.length;
    const dealer = rng.int(n);
    const hands = players.map(() => []);
    for (let i = 0; i < n; i++) hands[i] = deck.splice(0, i === dealer ? 13 : 12);
    hands.forEach(sortHand);
    return {
      game: 'tongits', players, hands, stock: deck, discard: [], melds: [], turn: dealer, phase: 'play',
      dealer, sapawed: Array(n).fill(false), over: false, results: null, reveal: false,
      msg: { en: `${players[dealer].name} is the dealer and starts (13 cards — lay melds, then discard).`, fil: `Si ${players[dealer].name} ang dealer at mauuna (13 baraha — magbaba, tapos magtapon).` }
    };
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    const P = s.players[seat].name, hand = s.hands[seat];
    const cs = (a.cards || []).map(Number);
    switch (a.type) {
      case 'stock':
        if (s.phase !== 'draw') return { ok: false, error: 'You already drew.' };
        hand.push(s.stock.pop()); sortHand(hand);
        s.phase = 'play'; s.sapawed[seat] = false;
        s.msg = { en: `${P} drew from the deck.`, fil: `Bumunot si ${P}.` };
        return { ok: true, sound: 'draw' };
      case 'take': {
        if (s.phase !== 'draw') return { ok: false, error: 'You already drew.' };
        const top = s.discard[s.discard.length - 1];
        if (top === undefined) return { ok: false, error: 'No discard to take.' };
        if (!hasAll(hand, cs) || !isMeld([...cs, top])) return { ok: false, error: `Select cards from your hand that make a meld with ${label(top)}.` };
        s.discard.pop(); removeCards(hand, cs);
        s.melds.push({ owner: seat, cards: sortHand([...cs, top]) });
        s.phase = 'play'; s.sapawed[seat] = false;
        s.msg = { en: `${P} took ${label(top)} and laid a meld!`, fil: `Kinuha ni ${P} ang ${label(top)} at nagbaba!` };
        if (!hand.length) finish(s, seat, 'tongits');
        return { ok: true, sound: 'meld' };
      }
      case 'meld':
        if (s.phase !== 'play') return { ok: false, error: 'Draw a card first.' };
        if (!hasAll(hand, cs) || !isMeld(cs)) return { ok: false, error: 'That is not a meld. Need 3+ same rank or a run of the same suit.' };
        removeCards(hand, cs); s.melds.push({ owner: seat, cards: sortHand(cs.slice()) });
        s.msg = { en: `${P} laid down a meld.`, fil: `Nagbaba si ${P}.` };
        if (!hand.length) finish(s, seat, 'tongits');
        return { ok: true, sound: 'meld' };
      case 'sapaw': {
        if (s.phase !== 'play') return { ok: false, error: 'Draw a card first.' };
        const m = s.melds[a.target];
        if (!m) return { ok: false, error: 'Pick a meld on the table.' };
        if (!cs.length || !hasAll(hand, cs) || !canAddTo(m.cards, cs)) return { ok: false, error: 'Those cards do not fit that meld.' };
        removeCards(hand, cs); m.cards = sortHand([...m.cards, ...cs]);
        if (m.owner !== seat) s.sapawed[m.owner] = true;
        s.msg = { en: `${P} added to ${s.players[m.owner].name}'s meld (Sapaw)!`, fil: `Nagsapaw si ${P} kay ${s.players[m.owner].name}!` };
        if (!hand.length) finish(s, seat, 'tongits');
        return { ok: true, sound: 'meld' };
      }
      case 'discard':
        if (s.phase !== 'play') return { ok: false, error: 'Draw a card first.' };
        if (cs.length !== 1 || !hasAll(hand, cs)) return { ok: false, error: 'Select ONE card to discard.' };
        removeCards(hand, cs); s.discard.push(cs[0]);
        s.msg = { en: `${P} discarded ${label(cs[0])}.`, fil: `Itinapon ni ${P} ang ${label(cs[0])}.` };
        endTurn(s, seat);
        return { ok: true, sound: s.over ? 'win' : 'play' };
      case 'calldraw': {
        if (s.phase !== 'draw') return { ok: false, error: 'Call Draw at the start of your turn.' };
        if (!s.melds.some(m => m.owner === seat)) return { ok: false, error: 'You need a meld on the table to call Draw.' };
        if (s.sapawed[seat]) return { ok: false, error: 'Someone added to your meld — you cannot call Draw this turn.' };
        const fighters = s.players.map((_, i) => i).filter(i => s.melds.some(m => m.owner === i));
        let win = seat;
        for (const i of fighters) if (handPts(s.hands[i]) < handPts(s.hands[win])) win = i; // ties go to the caller
        finish(s, win, 'draw');
        s.msg = { en: `${P} called DRAW! ` + s.msg.en, fil: `Tumawag ng DRAW si ${P}! ` + s.msg.fil };
        return { ok: true, sound: 'win' };
      }
    }
    return { ok: false, error: 'Unknown move' };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    const top = s.discard[s.discard.length - 1];
    let buttons = [];
    if (myTurn && s.phase === 'draw') {
      buttons = [btn('stock', 'Draw card', 'Bumunot', '🂠', { primary: true })];
      if (top !== undefined) buttons.push(btn('take', 'Take discard', 'Kunin ang tapon', '⤴', { cards: 'many' }));
      if (s.melds.some(m => m.owner === me) && !s.sapawed[me]) buttons.push(btn('calldraw', 'Call DRAW', 'DRAW!', '⚔'));
    } else if (myTurn) {
      buttons = [
        btn('meld', 'Lay meld', 'Ibaba', '⬇', { cards: 'many' }),
        btn('sapaw', 'Sapaw', 'Sapaw', '➕', { cards: 'many', pick: 'meld' }),
        btn('discard', 'Discard', 'Itapon', '🗑', { cards: 'one', primary: true })
      ];
    }
    const hand = me >= 0 ? s.hands[me].slice() : [];
    return {
      seats: seatSummaries(s, i => ({
        info: (s.melds.some(m => m.owner === i) ? '' : 'No meld yet') + (s.sapawed[i] ? ' · Sapaw!' : ''),
        revealed: s.reveal ? s.hands[i].slice() : null,
        extra: s.reveal ? `${handPts(s.hands[i])} pts` : ''
      })),
      hand, handInfo: me >= 0 ? { en: `Your points: ${handPts(hand)}`, fil: `Puntos mo: ${handPts(hand)}` } : null,
      center: [
        { id: 'stock', label: `Deck (${s.stock.length})`, labelFil: `Deck (${s.stock.length})`, cards: [], faceDown: s.stock.length },
        { id: 'discard', label: 'Discard', labelFil: 'Tapon', cards: s.discard.slice(-3) }
      ],
      melds: s.melds.map((m, i) => ({ id: i, owner: m.owner, cards: m.cards })),
      buttons
    };
  },

  ai(s, seat, diff, rng) {
    const hand = s.hands[seat];
    const now = solve(hand);
    if (s.phase === 'draw') {
      const canDraw = s.melds.some(m => m.owner === seat) && !s.sapawed[seat];
      const limit = [0, 6, 9, 12][diff];
      if (canDraw && diff > 0 && now.deadPts <= limit) {
        // Hard+: only if opponents still hold lots of cards
        const oppMin = Math.min(...s.hands.map((h, i) => i === seat ? 99 : h.length));
        if (diff < 2 || oppMin >= 3) return { type: 'calldraw' };
      }
      const top = s.discard[s.discard.length - 1];
      if (top !== undefined && !(diff === 0 && rng() < 0.5)) {
        const withTop = solve([...hand, top]);
        const m = withTop.melds.find(mm => mm.includes(top));
        if (m && withTop.deadPts < now.deadPts) return { type: 'take', cards: m.filter(c => c !== top) };
      }
      return { type: 'stock' };
    }
    // play phase: lay melds, sapaw, then discard
    if (now.melds.length) return { type: 'meld', cards: now.melds[0] };
    for (const c of now.dead) {
      for (let i = 0; i < s.melds.length; i++) if (canAddTo(s.melds[i].cards, [c])) {
        if (diff === 0 && rng() < 0.4) break;
        return { type: 'sapaw', cards: [c], target: i };
      }
    }
    const dead = now.dead.length ? now.dead : hand;
    if (diff === 0) return { type: 'discard', cards: [dead[rng.int(dead.length)]] };
    // keep cards that are close to forming melds
    const near = c => hand.filter(x => x !== c && (rank(x) === rank(c) || (suit(x) === suit(c) && Math.abs(nr(x) - nr(c)) <= (diff >= 2 ? 2 : 1)))).length;
    const score = c => pts(c) * 2 - (diff >= 2 ? near(c) * 6 : 0);
    const pick = dead.slice().sort((a, b) => score(b) - score(a))[0];
    return { type: 'discard', cards: [pick] };
  }
};
