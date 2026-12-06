// Pares Pares — memory matching game. Flip two cards: same number AND same color = a pair!
import { rank, card, isRed, shuffle, btn, seatSummaries, rankResults, label } from './cards.js?v=20261206b';

const isPair = (a, b) => rank(a) === rank(b) && isRed(a) === isRed(b);
const MEMORY = [0.35, 0.6, 0.85, 1];   // chance a computer player remembers a card it saw

function remember(s, idx) {
  s.players.forEach((p, i) => {
    if (!p.bot) return;
    if (s.rngState === undefined) s.rngState = 7;
    s.rngState = (s.rngState * 1103515245 + 12345) % 2147483648;
    if (s.rngState / 2147483648 < MEMORY[p.diff ?? 1]) s.mem[i][idx] = s.board[idx];
  });
}

export default {
  id: 'pares', name: 'Pares Pares', fil: 'Pares Pares', icon: '🧠', color: '#8a5ae8',
  minPlayers: 1, maxPlayers: 6, defaultPlayers: 2, scoreLabel: 'pairs', scoreFil: 'pares',
  options: [{ key: 'pairs', label: 'Board size', fil: 'Laki', values: [[8, 'Small (8 pairs)'], [12, 'Medium (12 pairs)'], [18, 'Big (18 pairs)']], def: 12 }],
  desc: 'Memory game! Flip two cards and find matching pairs.',
  descFil: 'Laro ng memorya! Baligtarin ang dalawa at hanapin ang pares.',
  howTo: [
    'All cards are face down on the table.',
    'On your turn, tap two cards to flip them.',
    'Same number AND same color (like 7♥ and 7♦) = a PAIR! Keep them and go again.',
    'Not a pair? Remember where they are — they flip back and it\'s the next player\'s turn.',
    'When all pairs are found, the player with the most pairs wins!'
  ],
  howToFil: [
    'Nakataob ang lahat ng baraha.',
    'Sa turno mo, pumili ng dalawang baraha para baligtarin.',
    'Parehong numero AT parehong kulay (gaya ng 7♥ at 7♦) = PARES! Iyo na at ikaw ulit.',
    'Hindi pares? Tandaan kung nasaan — babaligtad ulit at sa susunod na ang turno.',
    'Kapag naubos ang pares, pinakamarami ang panalo!'
  ],

  setup(players, rng, opts = {}) {
    const pairs = [8, 12, 18].includes(+opts.pairs) ? +opts.pairs : 12;
    // all 26 possible pairs: 13 ranks × (black pair, red pair)
    const all = [];
    for (let r = 2; r <= 14; r++) { all.push([card(r, 0), card(r, 1)]); all.push([card(r, 2), card(r, 3)]); }
    const chosen = shuffle(all, rng).slice(0, pairs);
    const board = shuffle(chosen.flat(), rng);
    return {
      game: 'pares', players, board, gone: board.map(() => -1), up: [], pending: false,
      cols: pairs === 8 ? 4 : 6, turn: 0, scores: players.map(() => 0), mem: players.map(() => ({})),
      over: false, results: null, rngState: rng.int(1e9),
      msg: { en: `${players[0].name}, flip two cards!`, fil: `${players[0].name}, baligtarin ang dalawa!` }
    };
  },

  apply(s, seat, a) {
    if (s.over) return { ok: false, error: 'Game over' };
    if (a.type === 'hide') {               // system move after a miss
      if (!s.pending) return { ok: true };
      s.up = []; s.pending = false;
      s.turn = (s.turn + 1) % s.players.length;
      s.msg = { en: `${s.players[s.turn].name}'s turn!`, fil: `Turno ni ${s.players[s.turn].name}!` };
      return { ok: true };
    }
    if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
    if (a.type !== 'flip') return { ok: false, error: 'Unknown move' };
    if (s.pending) return { ok: false, error: 'Wait…' };
    const i = +a.cell;
    if (!(i >= 0 && i < s.board.length) || s.gone[i] >= 0 || s.up.includes(i)) return { ok: false, error: 'Pick a face-down card.' };
    s.up.push(i); remember(s, i);
    const P = s.players[seat].name;
    if (s.up.length === 1) { s.msg = { en: `${P} flipped ${label(s.board[i])}…`, fil: `Binaligtad ni ${P} ang ${label(s.board[i])}…` }; return { ok: true, sound: 'flip' }; }
    const [x, y] = s.up;
    if (isPair(s.board[x], s.board[y])) {
      s.gone[x] = s.gone[y] = seat; s.scores[seat]++; s.up = [];
      s.players.forEach((_, k) => { delete s.mem[k][x]; delete s.mem[k][y]; });
      s.msg = { en: `PARES! ${P} found a pair! Go again!`, fil: `PARES! Nakahanap si ${P}! Ulit!` };
      if (s.gone.every(g => g >= 0)) {
        s.over = true;
        s.results = rankResults(s, k => s.scores[k], true);
        const w = s.results[0].seat;
        s.msg = { en: `${s.players[w].name} wins with ${s.scores[w]} pairs! 🎉`, fil: `Panalo si ${s.players[w].name} sa ${s.scores[w]} pares! 🎉` };
        return { ok: true, sound: 'win' };
      }
      return { ok: true, sound: 'good' };
    }
    s.pending = true;
    s.msg = { en: `Not a pair! Remember them…`, fil: `Hindi pares! Tandaan…` };
    return { ok: true, sound: 'miss', delay: 1400, next: { type: 'hide' } };
  },

  view(s, me) {
    const myTurn = s.turn === me && !s.over && !s.pending;
    return {
      seats: seatSummaries(s, i => ({ count: s.scores[i] * 2, info: `🧠 ${s.scores[i]}` })),
      hand: [],
      grid: {
        cols: s.cols,
        cells: s.board.map((c, i) => s.gone[i] >= 0 ? { c, st: 'gone', by: s.gone[i] } : s.up.includes(i) ? { c, st: 'up' } : { c: -1, st: 'down' })
      },
      gridActive: myTurn,
      center: [],
      buttons: []
    };
  },

  ai(s, seat, diff, rng) {
    const mem = s.mem[seat];
    const live = Object.keys(mem).map(Number).filter(i => s.gone[i] < 0 && !s.up.includes(i));
    const down = s.board.map((_, i) => i).filter(i => s.gone[i] < 0 && !s.up.includes(i));
    if (s.up.length === 1) {
      const first = s.board[s.up[0]];
      const m = live.find(i => isPair(mem[i], first));
      if (m !== undefined) return { type: 'flip', cell: m };
      const unknown = down.filter(i => !(i in mem));
      const pool = unknown.length ? unknown : down;
      return { type: 'flip', cell: pool[rng.int(pool.length)] };
    }
    for (const i of live) for (const j of live) if (i < j && isPair(mem[i], mem[j])) return { type: 'flip', cell: i };
    const unknown = down.filter(i => !(i in mem));
    const pool = unknown.length && diff >= 1 ? unknown : down;
    return { type: 'flip', cell: pool[rng.int(pool.length)] };
  }
};
