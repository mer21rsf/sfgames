// Map 04 — Candy Factory. Every map file has the same shape:
// export default { id, name, theme: 'rainbow'|'jungle'|'ice'|'candy', pieces: [{ t: '<piece>' }, ...] }
// Piece types: straight, left, right, uleft, uright, zigzag, drop, helixL, helixR, pegs, spinners, whirlpool
// A start straight (with gate) and a finish run-out are added automatically.
export default {
  id: 'map04', name: 'Candy Factory', theme: 'candy',
  pieces: [
    { t: 'pegs' }, { t: 'right' }, { t: 'spinners' }, { t: 'left' }, { t: 'pegs' }, { t: 'uright' },
    { t: 'whirlpool' }, { t: 'zigzag' }, { t: 'drop' }, { t: 'helixR' }, { t: 'pegs' }, { t: 'left' },
    { t: 'spinners' }, { t: 'whirlpool' }, { t: 'straight' }, { t: 'uleft' }, { t: 'drop' }, { t: 'pegs' },
    { t: 'helixL' }, { t: 'whirlpool' }, { t: 'spinners' }, { t: 'right' }, { t: 'zigzag' }, { t: 'drop' },
  ],
};
