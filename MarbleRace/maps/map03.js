// Map 03 — Ice Mountain Spiral. Every map file has the same shape:
// export default { id, name, theme: 'rainbow'|'jungle'|'ice'|'candy', pieces: [{ t: '<piece>' }, ...] }
// Piece types: straight, left, right, uleft, uright, zigzag, drop, helixL, helixR, pegs, spinners, whirlpool
// A start straight (with gate) and a finish run-out are added automatically.
export default {
  id: 'map03', name: 'Ice Mountain Spiral', theme: 'ice',
  pieces: [
    { t: 'helixL' }, { t: 'helixL' }, { t: 'straight' }, { t: 'spinners' }, { t: 'right' }, { t: 'drop' },
    { t: 'pegs' }, { t: 'whirlpool' }, { t: 'helixR' }, { t: 'left' }, { t: 'zigzag' }, { t: 'drop' },
    { t: 'spinners' }, { t: 'uright' }, { t: 'whirlpool' }, { t: 'pegs' }, { t: 'helixL' }, { t: 'drop' },
    { t: 'right' }, { t: 'whirlpool' }, { t: 'zigzag' }, { t: 'straight' },
  ],
};
