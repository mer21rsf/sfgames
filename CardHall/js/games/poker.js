// Texas Hold'em Poker — pretend chips only, reset every game. No real money!
import { rank, suit, fullDeck, shuffle, makeRng, combos, btn, seatSummaries, label } from './cards.js?v=20261206b';

const CATS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const CATS_FIL = ['Mataas na baraha', 'Pares', 'Dalawang pares', 'Trio', 'Istret', 'Plas', 'Pul haws', 'Kwatro', 'Istret plas'];

export function eval5(cs) {
  const rs = cs.map(rank).sort((a, b) => b - a);
  const flush = cs.every(c => suit(c) === suit(cs[0]));
  const uniq = [...new Set(rs)];
  let straight = 0;
  if (uniq.length === 5) {
    if (rs[0] - rs[4] === 4) straight = rs[0];
    else if (rs.join() === '14,5,4,3,2') straight = 5;
  }
  const cnt = {}; rs.forEach(r => cnt[r] = (cnt[r] || 0) + 1);
  const groups = Object.entries(cnt).map(([r, k]) => [k, +r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const kick = groups.map(g => g[1]);
  let cat, tb;
  if (straight && flush) { cat = 8; tb = [straight]; }
  else if (groups[0][0] === 4) { cat = 7; tb = kick; }
  else if (groups[0][0] === 3 && groups[1][0] === 2) { cat = 6; tb = kick; }
  else if (flush) { cat = 5; tb = rs; }
  else if (straight) { cat = 4; tb = [straight]; }
  else if (groups[0][0] === 3) { cat = 3; tb = kick; }
  else if (groups[0][0] === 2 && groups[1][0] === 2) { cat = 2; tb = kick; }
  else if (groups[0][0] === 2) { cat = 1; tb = kick; }
  else { cat = 0; tb = rs; }
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 15 + (tb[i] || 0);
  return v;
}
export function best(cards) {
  let b = -1;
  for (const c5 of combos(cards, 5)) { const v = eval5(c5); if (v > b) b = v; }
  return b;
}
export const catOf = v => Math.floor(v / 15 ** 5);

const canAct = (s, i) => !s.folded[i] && !s.allin[i] && !s.out[i];
const inHand = (s, i) => !s.folded[i] && !s.out[i];
const pot = s => s.total.reduce((a, b) => a + b, 0);

function nextSeat(s, from, test) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (test(i)) return i; }
  return -1;
}

function post(s, i, amt) {
  amt = Math.max(0, Math.min(amt, s.chips[i]));
  s.chips[i] -= amt; s.bet[i] += amt; s.total[i] += amt;
  if (s.chips[i] === 0) s.allin[i] = true;
  return amt;
}

function startHand(s) {
  s.players.forEach((_, i) => { if (s.chips[i] <= 0) s.out[i] = true; });
  const alive = s.players.map((_, i) => i).filter(i => !s.out[i]);
  if (alive.length < 2 || s.handNo >= s.maxHands) return endGame(s);
  s.handNo++;
  const rng = makeRng(s.seed + s.handNo * 7919);
  s.deck = shuffle(fullDeck(), rng);
  s.board = []; s.showdown = false; s.reveal = []; s.handResult = null;
  const n = s.players.length;
  s.holes = s.players.map((_, i) => s.out[i] ? [] : [s.deck.pop(), s.deck.pop()]);
  s.bet = Array(n).fill(0); s.total = Array(n).fill(0);
  s.folded = s.players.map((_, i) => !!s.out[i]); s.allin = Array(n).fill(false); s.acted = Array(n).fill(false);
  s.dealer = nextSeat(s, s.dealer, i => !s.out[i]);
  const heads = alive.length === 2;
  const sbSeat = heads ? s.dealer : nextSeat(s, s.dealer, i => !s.out[i]);
  const bbSeat = nextSeat(s, sbSeat, i => !s.out[i]);
  post(s, sbSeat, s.sb); post(s, bbSeat, s.bb);
  s.sbSeat = sbSeat; s.bbSeat = bbSeat;
  s.curBet = s.bb; s.minRaise = s.bb; s.street = 'pre';
  s.turn = nextSeat(s, bbSeat, i => canAct(s, i));
  if (s.turn < 0) return runOut(s);
  s.msg = { en: `Hand ${s.handNo}: ${s.players[s.turn].name} to act.`, fil: `Kamay ${s.handNo}: Turno ni ${s.players[s.turn].name}.` };
  return null;
}

function endGame(s) {
  s.over = true;
  const list = s.players.map((_, i) => ({ seat: i, score: s.chips[i] })).sort((a, b) => b.score - a.score);
  let place = 0, last = null;
  list.forEach((r, k) => { if (r.score !== last) { place = k + 1; last = r.score; } r.place = place; });
  s.results = list;
  const w = list[0].seat;
  s.msg = { en: `${s.players[w].name} wins with ${s.chips[w]} chips! 🎉`, fil: `Panalo si ${s.players[w].name} sa ${s.chips[w]} chips! 🎉` };
  return { sound: 'win' };
}

function nextStreet(s) {
  s.bet.fill(0); s.curBet = 0; s.minRaise = s.bb;
  s.acted = s.acted.map(() => false);
  if (s.street === 'pre') { s.board.push(s.deck.pop(), s.deck.pop(), s.deck.pop()); s.street = 'flop'; }
  else if (s.street === 'flop') { s.board.push(s.deck.pop()); s.street = 'turn'; }
  else if (s.street === 'turn') { s.board.push(s.deck.pop()); s.street = 'river'; }
  else return showdown(s);
  if (s.players.filter((_, i) => canAct(s, i)).length < 2) return nextStreet(s); // everyone all-in: deal it out
  s.turn = nextSeat(s, s.dealer, i => canAct(s, i));
  return null;
}
const runOut = s => { while (s.board.length < 5) s.board.push(s.deck.pop()); s.street = 'river'; return showdown(s); };

function award(s, winners, amount, won) {
  const share = Math.floor(amount / winners.length);
  let rem = amount - share * winners.length;
  for (const w of winners) { s.chips[w] += share; won[w] = (won[w] || 0) + share; }
  if (rem) { const first = nextSeat(s, s.dealer, i => winners.includes(i)); s.chips[first] += rem; won[first] += rem; }
}

function showdown(s) {
  const live = s.players.map((_, i) => i).filter(i => inHand(s, i));
  const won = {};
  const vals = {};
  live.forEach(i => vals[i] = best([...s.holes[i], ...s.board]));
  const levels = [...new Set(s.total.filter(t => t > 0))].sort((a, b) => a - b);
  let prev = 0;
  for (const lv of levels) {
    const amount = s.total.reduce((a, t) => a + Math.min(t, lv) - Math.min(t, prev), 0);
    let elig = live.filter(i => s.total[i] >= lv);
    if (!elig.length) elig = live;
    const top = Math.max(...elig.map(i => vals[i]));
    award(s, elig.filter(i => vals[i] === top), amount, won);
    prev = lv;
  }
  s.showdown = true; s.reveal = live;
  const names = Object.keys(won).map(Number);
  const w0 = names.sort((a, b) => won[b] - won[a])[0];
  const c = catOf(vals[w0]);
  s.handResult = { winners: names, hand: c };
  s.msg = { en: `${names.map(i => s.players[i].name).join(' & ')} won ${pot(s)} chips with ${CATS[c]}!`, fil: `Nanalo si ${names.map(i => s.players[i].name).join(' at ')} ng ${pot(s)} chips (${CATS_FIL[c]})!` };
  s.turn = -1;
  return { sound: 'win', delay: 4500, next: { type: 'next' } };
}

function afterAction(s, seat) {
  const live = s.players.map((_, i) => i).filter(i => inHand(s, i));
  if (live.length === 1) {
    const w = live[0], amt = pot(s);
    s.chips[w] += amt; s.showdown = true; s.reveal = []; s.turn = -1;
    s.handResult = { winners: [w], hand: -1 };
    s.msg = { en: `Everyone folded — ${s.players[w].name} takes ${amt} chips!`, fil: `Lahat sumuko — kay ${s.players[w].name} ang ${amt} chips!` };
    return { sound: 'win', delay: 3000, next: { type: 'next' } };
  }
  const need = i => canAct(s, i) && (!s.acted[i] || s.bet[i] < s.curBet);
  const nxt = nextSeat(s, seat, need);
  if (nxt >= 0) { s.turn = nxt; return null; }
  // betting round is done
  if (live.filter(i => canAct(s, i)).length <= 1 && live.every(i => !canAct(s, i) || s.bet[i] >= s.curBet)) {
    if (s.street !== 'river' || s.board.length < 5) return runOut(s);
  }
  return nextStreet(s);
}

export default {
  id: 'poker', name: 'Poker', fil: 'Poker', icon: '♠️', color: '#2f9e6a',
  minPlayers: 2, maxPlayers: 8, defaultPlayers: 4, scoreLabel: 'chips', scoreFil: 'chips',
  options: [{ key: 'hands', label: 'Game length', fil: 'Haba', values: [[10, 'Short (10 hands)'], [20, 'Medium (20 hands)'], [999, 'Until one player is left']], def: 10 }],
  desc: 'Texas Hold\'em with pretend chips. Make the best 5-card hand!',
  descFil: 'Texas Hold\'em gamit ang kunwaring chips. Buuin ang pinakamagandang 5 baraha!',
  howTo: [
    'Pretend chips only — everyone starts with 1000 and they reset every game. No real money!',
    'You get 2 secret cards. 5 shared cards come out in the middle: 3, then 1, then 1.',
    'Each round you can Check (wait), Call (match the bet), Raise (bet more), or Fold (give up the hand).',
    'Make the best 5-card hand using your 2 cards + the 5 middle cards.',
    'Hands from low to high: High card, Pair, Two pair, Three of a kind, Straight, Flush, Full house, Four of a kind, Straight flush. Most chips at the end wins!'
  ],
  howToFil: [
    'Kunwaring chips lang — tig-1000 bawat isa at bumabalik bawat laro. Walang totoong pera!',
    'May 2 lihim na baraha ka. 5 baraha ang lalabas sa gitna: 3, tapos 1, tapos 1.',
    'Bawat round puwedeng Check (hintay), Call (sabayan ang taya), Raise (dagdagan), o Fold (suko).',
    'Buuin ang pinakamagandang 5 baraha mula sa 2 mo + 5 sa gitna.',
    'Mula mababa: Mataas na baraha, Pares, Dalawang pares, Trio, Istret, Plas, Pul haws, Kwatro, Istret plas. Pinakamaraming chips ang panalo!'
  ],

  setup(players, rng, opts = {}) {
    const n = players.length;
    const s = {
      game: 'poker', players, chips: Array(n).fill(1000), out: Array(n).fill(false), sb: 10, bb: 20,
      handNo: 0, maxHands: [10, 20, 999].includes(+opts.hands) ? +opts.hands : 10, dealer: rng.int(n),
      seed: rng.int(1e9), over: false, results: null, turn: 0
    };
    startHand(s);
    return s;
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (a.type === 'next') { if (!s.showdown) return { ok: true }; return { ok: true, ...(startHand(s) || { sound: 'deal' }) }; }
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    const P = s.players[seat].name;
    const toCall = s.curBet - s.bet[seat];
    let sound = 'chip';
    switch (a.type) {
      case 'fold': s.folded[seat] = true; s.msg = { en: `${P} folded.`, fil: `Sumuko si ${P}.` }; sound = 'pass'; break;
      case 'check':
        if (toCall > 0) return { ok: false, error: `You need to Call ${toCall} or Fold.` };
        s.msg = { en: `${P} checks.`, fil: `Check si ${P}.` }; sound = 'knock'; break;
      case 'call': {
        const amt = post(s, seat, toCall);
        s.msg = { en: `${P} calls ${amt}.`, fil: `Call si ${P} (${amt}).` }; break;
      }
      case 'raise': case 'allin': {
        const maxTo = s.bet[seat] + s.chips[seat];
        let to = a.type === 'allin' ? maxTo : Math.floor(+a.amount || 0);
        const minTo = s.curBet + s.minRaise;
        if (to > maxTo) to = maxTo;
        if (to < minTo && to < maxTo) return { ok: false, error: `Raise to at least ${minTo}.` };
        if (to <= s.curBet) { post(s, seat, to - s.bet[seat]); s.msg = { en: `${P} calls all-in!`, fil: `All-in si ${P}!` }; break; }
        post(s, seat, to - s.bet[seat]);
        if (to - s.curBet >= s.minRaise) s.minRaise = to - s.curBet;
        s.curBet = to;
        s.acted = s.acted.map((v, i) => i === seat);
        s.msg = s.allin[seat] ? { en: `${P} goes ALL-IN (${to})!`, fil: `ALL-IN si ${P} (${to})!` } : { en: `${P} raises to ${to}.`, fil: `Taas si ${P} sa ${to}.` };
        break;
      }
      default: return { ok: false, error: 'Unknown move' };
    }
    s.acted[seat] = true;
    const r = afterAction(s, seat);
    if (!r && s.turn >= 0) s.msg = { en: s.msg.en + ` ${s.players[s.turn].name}'s turn.`, fil: s.msg.fil + ` Turno ni ${s.players[s.turn].name}.` };
    return { ok: true, sound, ...(r || {}) };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over;
    let buttons = [];
    if (myTurn) {
      const toCall = s.curBet - s.bet[me];
      const maxTo = s.bet[me] + s.chips[me];
      const minTo = Math.min(maxTo, s.curBet + s.minRaise);
      buttons = [btn('fold', 'Fold', 'Suko', '🏳')];
      buttons.push(toCall > 0 ? btn('call', `Call ${Math.min(toCall, s.chips[me])}`, `Call ${Math.min(toCall, s.chips[me])}`, '🤝', { primary: true }) : btn('check', 'Check', 'Check', '👊', { primary: true }));
      if (maxTo > s.curBet) {
        if (maxTo > minTo) buttons.push(btn('raise', 'Raise', 'Taas', '⬆', { pick: 'amount', min: minTo, max: maxTo, step: s.bb, def: Math.min(maxTo, Math.max(minTo, s.curBet + Math.round(pot(s) / 2 / s.bb) * s.bb)) }));
        buttons.push(btn('allin', 'All-in', 'All-in', '💥'));
      }
    }
    const tag = i => s.out[i] ? 'Out' : s.folded[i] ? 'Folded' : s.allin[i] ? 'ALL-IN' : (i === s.dealer ? 'Dealer' : '');
    return {
      seats: seatSummaries(s, i => ({
        count: s.holes && s.holes[i] ? s.holes[i].length : 0,
        isTurn: s.turn === i && !s.over,
        info: `💰 ${s.chips[i]}` + (s.bet && s.bet[i] ? ` · bet ${s.bet[i]}` : ''),
        extra: tag(i), out: !!s.out[i] || !!(s.folded && s.folded[i]),
        revealed: s.showdown && s.reveal && s.reveal.includes(i) ? s.holes[i].slice() : null,
        winner: !!(s.handResult && s.handResult.winners.includes(i))
      })),
      hand: me >= 0 && s.holes ? s.holes[me].slice() : [],
      handInfo: me >= 0 && s.holes && s.holes[me].length && s.board.length >= 3
        ? { en: `You have: ${CATS[catOf(best([...s.holes[me], ...s.board]))]}`, fil: `Hawak mo: ${CATS_FIL[catOf(best([...s.holes[me], ...s.board]))]}` } : null,
      center: [{ id: 'board', label: `Pot: ${s.total ? pot(s) : 0} · Hand ${s.handNo}/${s.maxHands === 999 ? '∞' : s.maxHands}`, labelFil: `Pot: ${s.total ? pot(s) : 0} · Kamay ${s.handNo}`, cards: s.board ? s.board.slice() : [], slots: 5 }],
      buttons
    };
  },

  ai(s, seat, diff, rng) {
    const toCall = s.curBet - s.bet[seat];
    const P = pot(s);
    const opps = s.players.map((_, i) => i).filter(i => i !== seat && inHand(s, i)).length;
    const raiseTo = frac => {
      const maxTo = s.bet[seat] + s.chips[seat];
      let to = s.curBet + Math.max(s.minRaise, Math.round(P * frac / s.bb) * s.bb);
      return { type: 'raise', amount: Math.min(to, maxTo) };
    };
    if (diff === 0) {
      const r = rng();
      if (toCall === 0) return r < 0.8 ? { type: 'check' } : raiseTo(0.5);
      return r < 0.2 ? { type: 'fold' } : r < 0.9 ? { type: 'call' } : raiseTo(0.5);
    }
    const eq = equity(s, seat, opps, [0, 40, 120, 250][diff], rng);
    const odds = toCall / (P + toCall || 1);
    const strong = 0.5 + 0.35 / Math.max(1, opps);  // what counts as strong vs this many players
    if (eq > strong + 0.1 && rng() < 0.85) return raiseTo(eq > 0.85 ? 1 : 0.6);
    if (diff >= 3 && toCall === 0 && rng() < 0.08) return raiseTo(0.5);   // small bluff
    if (toCall === 0) return { type: 'check' };
    if (eq >= odds + (diff >= 2 ? 0.05 : 0)) return { type: 'call' };
    return { type: 'fold' };
  }
};

function equity(s, seat, opps, iters, rng) {
  const mine = s.holes[seat];
  if (!s.board.length && iters < 100) {
    const [a, b] = mine.map(rank).sort((x, y) => y - x);
    let e = a === b ? 0.55 + a / 40 : (a + b) / 42 + (suit(mine[0]) === suit(mine[1]) ? 0.05 : 0) + (a - b <= 2 ? 0.03 : 0);
    return Math.min(0.95, e) / Math.max(1, opps * 0.6);
  }
  const known = new Set([...mine, ...s.board]);
  const rest = fullDeck().filter(c => !known.has(c));
  let win = 0;
  for (let it = 0; it < iters; it++) {
    const d = rest.slice();
    for (let i = d.length - 1; i > d.length - 1 - (opps * 2 + 5) && i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    let p = d.length - 1;
    const board = s.board.slice();
    while (board.length < 5) board.push(d[p--]);
    const me = best([...mine, ...board]);
    let lose = false, tie = 0;
    for (let o = 0; o < opps; o++) {
      const v = best([d[p--], d[p--], ...board]);
      if (v > me) { lose = true; break; }
      if (v === me) tie++;
    }
    if (!lose) win += tie ? 1 / (tie + 1) : 1;
  }
  return win / iters;
}

export { label as cardLabel };
