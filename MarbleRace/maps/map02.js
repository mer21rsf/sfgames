// Map 02 — Jungle Falls. Every map file has the same shape:
// export default { id, name, theme: 'rainbow'|'jungle'|'ice'|'candy', pieces: [{ t: '<piece>' }, ...] }
// Piece types: straight, left, right, uleft, uright, zigzag, drop, helixL, helixR, pegs, spinners, whirlpool
// A start straight (with gate) and a finish run-out are added automatically.
export default {
  id: 'map02', name: 'Jungle Falls', theme: 'jungle',
  pieces: [
    { t: 'drop' }, { t: 'left' }, { t: 'zigzag' }, { t: 'pegs' }, { t: 'helixR' }, { t: 'helixR' },
    { t: 'right' }, { t: 'spinners' }, { t: 'whirlpool' }, { t: 'straight' }, { t: 'drop' }, { t: 'uleft' },
    { t: 'pegs' }, { t: 'zigzag' }, { t: 'helixL' }, { t: 'whirlpool' }, { t: 'spinners' }, { t: 'right' },
    { t: 'drop' }, { t: 'left' }, { t: 'pegs' }, { t: 'whirlpool' }, { t: 'helixR' }, { t: 'straight' },
  ],
};
