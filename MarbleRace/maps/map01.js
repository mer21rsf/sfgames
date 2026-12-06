// Map 01 — Rainbow Whirlpool. Every map file has the same shape:
// export default { id, name, theme: 'rainbow'|'jungle'|'ice'|'candy', pieces: [{ t: '<piece>' }, ...] }
// Piece types: straight, left, right, uleft, uright, zigzag, drop, helixL, helixR, pegs, spinners, whirlpool
// A start straight (with gate) and a finish run-out are added automatically.
export default {
  id: 'map01', name: 'Rainbow Whirlpool', theme: 'rainbow',
  pieces: [
    { t: 'straight' }, { t: 'right' }, { t: 'pegs' }, { t: 'left' }, { t: 'drop' }, { t: 'helixL' },
    { t: 'spinners' }, { t: 'uright' }, { t: 'whirlpool' }, { t: 'zigzag' }, { t: 'left' }, { t: 'pegs' },
    { t: 'helixR' }, { t: 'spinners' }, { t: 'drop' }, { t: 'uleft' }, { t: 'whirlpool' }, { t: 'helixL' },
    { t: 'pegs' }, { t: 'right' }, { t: 'spinners' }, { t: 'whirlpool' }, { t: 'straight' }, { t: 'drop' },
  ],
};
