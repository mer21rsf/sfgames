// Shared table layout + sprite animation used by ALL renderers (3D, Voxel, 2D).
// The table is a flat box W x D in "table units": x to the right, z toward the player.
// A card is 1 x 1.4 units at scale 1.

export function tableBox(aspect) {
  const a = Math.max(0.45, Math.min(2.4, aspect));
  return { W: Math.sqrt(150 * a), D: Math.sqrt(150 / a) };
}

// Zoned layout so cards NEVER overlap between areas:
//   [ opponents band: one slot per opponent = name badge + their cards + their melds / shown hand ]
//   [ center: piles / trick / board / memory grid ]
//   [ my melds ]
//   [ my hand (bottom) ]
// Everything shrinks together until it fits. opts.easy = "Easy view": bigger cards, 2-row hand.
export function layoutTable(view, me, selected, box, opts = {}) {
  if (view.solitaire) return layoutSolitaire(view, selected, box, opts);
  const easy = !!opts.easy;
  const { W, D } = box, ppu = box.ppu || 40, portrait = W < D;
  const M = 0.2, badgeH = 60 / ppu, labelH = 28 / ppu, GAP = 0.18;
  const n = view.seats.length;
  const order = [];
  for (let k = 1; k < n; k++) order.push((Math.max(me, 0) + k) % n);
  if (me < 0) order.unshift(0);
  const k = order.length;
  const cols = k ? (portrait ? Math.min(k, 3) : Math.min(k, 7)) : 1, oRows = Math.ceil(k / cols);   // landscape: one row of seats
  const slotW = (W - 2 * M) / cols;
  const meldsOf = seat => (view.melds || []).filter(m => m.owner === seat);
  const hand = view.hand || [];
  const perRow = portrait ? 7 : 14;
  const hRows = easy && hand.length > perRow ? [hand.slice(0, Math.ceil(hand.length / 2)), hand.slice(Math.ceil(hand.length / 2))] : [hand];
  const piles = view.center || [];
  const myMelds = meldsOf(me);

  // lay melds out in rows inside a width; returns {rows:[[{m,w}]], h}
  const packMelds = (list, width, ms) => {
    const rows = [[]]; let rw = 0;
    for (const m of list) {
      const w = ms + (m.cards.length - 1) * ms * 0.42;
      if (rw + w > width && rows[rows.length - 1].length) { rows.push([]); rw = 0; }
      rows[rows.length - 1].push({ m, w }); rw += w + ms * 0.3;
    }
    return { rows: list.length ? rows : [], h: list.length ? rows.length * ms * 1.5 : 0 };
  };

  function build(f, fh) {
    const cards = [], seats = [], labels = [], seatPos = {};
    // sizes for this try
    const hs = fh * (easy ? Math.min(2.4, W / (portrait ? 4.2 : 6.2)) : Math.min(1.6, W / 7.2));
    const os = f * Math.min(easy ? 0.62 : 0.6, slotW / 3.4);
    const rs = f * Math.min(easy ? 1.1 : 0.85, slotW / 2.5);            // opponents' shown cards (poker showdown, etc.)
    const oms = f * Math.min(easy ? 0.75 : 0.6, slotW / 5.5);           // opponents' melds
    const ms = f * (easy ? Math.min(1.0, W / 9) : Math.min(0.75, W / 12));
    let cs = f * (easy ? Math.min(1.8, W / 6) : Math.min(1.3, W / 9));
    const pileW = c => piles.map(p => p.faceDown ? c : c + (Math.max(p.slots || 0, p.cards.length, 1) - 1) * c * (p.slots ? 1.08 : 0.62));
    const fullW = c => pileW(c).reduce((a, b) => a + b, 0) + c * 0.6 * Math.max(0, piles.length - 1);
    if (piles.length && fullW(cs) > W - 2 * M) cs *= (W - 2 * M) / fullW(cs);

    // ---- opponents band
    let z = -D / 2 + M;
    const rowH = [];
    for (let r = 0; r < oRows; r++) {
      let hMax = badgeH;
      order.slice(r * cols, r * cols + cols).forEach(seat => {
        const st = view.seats[seat];
        let h = badgeH;
        if (st.revealed && st.revealed.length) h += rs * 1.4 + GAP;
        else if (!view.grid && (st.count || 0) > 0) h += os * 1.4 + GAP;
        const pm = packMelds(meldsOf(seat), slotW * 0.92, oms);
        if (pm.h) h += pm.h + GAP;
        hMax = Math.max(hMax, h);
      });
      rowH.push(hMax);
    }
    order.forEach((seat, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, k - r * cols);
      const z0 = z + rowH.slice(0, r).reduce((a, b) => a + b + GAP, 0);
      const cx = -W / 2 + M + (c + 0.5 + (cols - inRow) / 2) * slotW;
      const st = view.seats[seat];
      seats.push({ seat, x: cx, z: z0 + badgeH / 2, w: slotW });
      let zz = z0 + badgeH + GAP;
      seatPos[seat] = { x: cx, z: zz + os * 0.7 };
      if (st.revealed && st.revealed.length) {
        const m = st.revealed.length, spr = Math.min(rs * 1.05, (slotW * 0.92 - rs) / Math.max(1, m - 1));
        st.revealed.forEach((cd, j) => cards.push({ key: 'c' + cd, c: cd, x: cx + (j - (m - 1) / 2) * spr, z: zz + rs * 0.7, y: 0.02 + j * 0.004, rot: 0, s: rs, up: true, layer: 1, hit: { kind: 'zoom', seat } }));
        zz += rs * 1.4 + GAP;
      } else if (!view.grid && (st.count || 0) > 0) {
        const m = Math.min(st.count, 10), spr = m > 1 ? Math.min(os * 0.32, (slotW * 0.8 - os) / (m - 1)) : 0;
        for (let j = 0; j < m; j++) cards.push({ key: `b${seat}_${j}`, c: 'back', x: cx + (j - (m - 1) / 2) * spr, z: zz + os * 0.7, y: 0.02 + j * 0.004, rot: 0, s: os, up: false, layer: 1 });
        zz += os * 1.4 + GAP;
      }
      const pm = packMelds(meldsOf(seat), slotW * 0.92, oms);
      pm.rows.forEach((row, ri) => {
        const tw = row.reduce((a, { w }) => a + w + oms * 0.3, -oms * 0.3);
        let x0 = cx - tw / 2;
        row.forEach(({ m, w }) => {
          m.cards.forEach((cd, j) => cards.push({ key: 'c' + cd, c: cd, x: x0 + oms / 2 + j * oms * 0.42, z: zz + oms * 0.7 + ri * oms * 1.5, y: 0.02 + j * 0.004, rot: 0, s: oms, up: true, hit: { kind: 'meld', id: m.id }, layer: 2 }));
          x0 += w + oms * 0.3;
        });
      });
    });
    const oppBottom = k ? z + rowH.reduce((a, b) => a + b, 0) + GAP * (oRows - 1) + GAP : z;

    // ---- my hand (anchored at the bottom)
    const rowStep = hs * 0.64;
    const handZ = D / 2 - M - hs * 0.7;
    const handTop = hand.length ? handZ - (hRows.length - 1) * rowStep - hs * 0.7 : D / 2 - M;
    const maxW = W - 2 * M;
    hRows.forEach((row, ri) => {
      const sp = row.length > 1 ? Math.min(hs * 0.92, (maxW - hs) / (row.length - 1)) : 0;
      const mid = (row.length - 1) / 2, rz = handZ - (hRows.length - 1 - ri) * rowStep;
      row.forEach((cd, i) => {
        const sel = selected.has(cd), d = i - mid;
        cards.push({ key: 'c' + cd, c: cd, x: d * sp, z: rz - (sel ? hs * 0.3 : 0), y: 0.02 + ri * 0.08 + i * 0.004 + (sel ? 0.25 : 0),
          rot: 0, s: hs, up: true, lift: sel, glow: view.playableHint && view.playableHint.includes(cd), hit: { kind: 'hand', card: cd }, layer: 3 });
      });
    });
    if (me >= 0) seatPos[me] = { x: 0, z: D / 2 - M };

    // ---- my melds (above my hand)
    const pmMine = packMelds(myMelds, W - 2 * M, ms);
    const myMeldTop = handTop - (hand.length ? GAP * 2 : 0) - pmMine.h;
    pmMine.rows.forEach((row, ri) => {
      const tw = row.reduce((a, { w }) => a + w + ms * 0.3, -ms * 0.3);
      let x0 = -tw / 2;
      row.forEach(({ m, w }) => {
        m.cards.forEach((cd, j) => cards.push({ key: 'c' + cd, c: cd, x: x0 + ms / 2 + j * ms * 0.42, z: myMeldTop + ms * 0.7 + ri * ms * 1.5, y: 0.02 + j * 0.004, rot: 0, s: ms, up: true, hit: { kind: 'meld', id: m.id }, layer: 2 }));
        x0 += w + ms * 0.3;
      });
    });
    const centerTop = oppBottom, centerBottom = (pmMine.h ? myMeldTop : handTop) - GAP;

    // ---- center piles (vertically centred in the free space)
    let stockPos = { x: 0, z: (centerTop + centerBottom) / 2 };
    let need = 0;
    if (piles.length) {
      const hasTags = piles.some(p => p.tags);
      need = cs * 1.4 + labelH + (hasTags ? labelH : 0) + GAP;
      const cz = (centerTop + centerBottom) / 2 - (labelH + (hasTags ? labelH : 0)) / 2;
      const widths = pileW(cs);
      let px = -(widths.reduce((a, b) => a + b, 0) + cs * 0.6 * Math.max(0, piles.length - 1)) / 2;
      piles.forEach((p, i) => {
        const w = widths[i], left = px;
        if (p.faceDown) {
          const m = Math.min(4, Math.ceil(p.faceDown / 8));
          for (let j = 0; j < m; j++) cards.push({ key: `${p.id}_${j}`, c: 'back', x: left + w / 2 - j * 0.02, z: cz - j * 0.02, y: 0.02 + j * 0.03, rot: 0, s: cs, up: false, hit: { kind: 'pile', id: p.id }, layer: 2 });
          stockPos = { x: left + w / 2, z: cz };
        } else if (p.slots) {
          for (let j = 0; j < p.slots; j++) {
            const x = left + cs / 2 + j * cs * 1.08;
            if (p.cards[j] !== undefined) cards.push({ key: 'c' + p.cards[j], c: p.cards[j], x, z: cz, y: 0.02, rot: 0, s: cs, up: true, layer: 2, hit: { kind: 'pile', id: p.id } });
            else cards.push({ key: `slot${j}`, c: 'slot', x, z: cz, y: 0.005, rot: 0, s: cs, up: true, layer: 0 });
            if (p.tags && p.tags[j]) labels.push({ id: p.id + j, text: p.tags[j], x, z: cz + cs * 0.7 + labelH * 0.5, small: true, w: cs * 1.04 });
          }
        } else {
          p.cards.forEach((cd, j) => cards.push({ key: 'c' + cd, c: cd, x: left + cs / 2 + j * cs * 0.62, z: cz, y: 0.02 + j * 0.01, rot: 0, s: cs, up: true, hit: { kind: 'pile', id: p.id }, layer: 2 }));
          if (!p.cards.length) cards.push({ key: `empty_${p.id}`, c: 'slot', x: left + w / 2, z: cz, y: 0.005, rot: 0, s: cs, up: true, layer: 0 });
        }
        labels.push({ id: p.id, text: p.label, textFil: p.labelFil, x: left + w / 2, z: cz + cs * 0.7 + (hasTags ? labelH * 1.5 : labelH * 0.5) });
        px += w + cs * 0.6;
      });
    }

    // ---- memory grid (Pares Pares) fills the free middle
    if (view.grid) {
      const N = view.grid.cells.length;
      let gc = view.grid.cols;
      if (portrait) gc = N <= 24 ? 4 : 6;
      const gr = Math.ceil(N / gc);
      const areaW = W - 2 * M, areaH = Math.max(1, centerBottom - centerTop);
      const gs = Math.min(areaW / gc / 1.08, areaH / gr / 1.4 / 1.08);
      need = Math.max(need, Math.min(areaH, gs * 1.4 * 1.08 * gr));
      view.grid.cells.forEach((cell, i) => {
        if (cell.st === 'gone') return;
        const cx = (i % gc - (gc - 1) / 2) * gs * 1.08;
        const cz = (centerTop + centerBottom) / 2 + (Math.floor(i / gc) - (gr - 1) / 2) * gs * 1.4 * 1.08;
        cards.push({ key: 'cell' + i, c: cell.st === 'up' ? cell.c : 'back', x: cx, z: cz, y: 0.02, rot: 0, s: gs, up: cell.st === 'up', hit: { kind: 'cell', i }, glow: view.gridActive && cell.st === 'down', layer: 2 });
      });
    }
    if (me >= 0) seats.push({ seat: me, x: -W / 2 + 0.2, z: D / 2 - 0.2, mine: true });
    const free = centerBottom - centerTop;
    return { cards, seats, labels, seatPos, stockPos, fits: free >= need - 0.01 && (!view.grid || free > 1.2) };
  }

  // shrink table cards first, then the hand, until everything fits
  let f = 1, fh = 1, out = build(f, fh);
  for (let it = 0; it < 26 && !out.fits; it++) { if (f > 0.5) f *= 0.9; else if (fh > 0.55) fh *= 0.93; else f *= 0.92; out = build(f, fh); }
  const origin = view.lastSeat !== undefined && view.lastSeat !== me && out.seatPos[view.lastSeat] ? out.seatPos[view.lastSeat] : out.stockPos;
  const sink = view.lastSeat !== undefined && out.seatPos[view.lastSeat] ? out.seatPos[view.lastSeat] : { x: 0, z: -D / 2 };
  return { cards: out.cards, seats: out.seats, labels: out.labels, origin, sink, seatPos: out.seatPos, box };
}

// Solitaire: deck + waste + 4 foundations on top, 7 columns below (columns squeeze to fit).
function layoutSolitaire(view, selected, box, opts) {
  const { W, D } = box, ppu = box.ppu || 40, sv = view.solitaire, easy = !!opts.easy;
  const M = 0.2, colW = (W - 2 * M) / 7;
  let s = Math.min(colW / 1.1, (D - 2 * M) / 1.4 / 4.2);
  const cards = [], labels = [];
  const colX = i => -W / 2 + M + colW * (i + 0.5);
  const topZ = -D / 2 + M + s * 0.7;
  const sel = opts.solSel;
  const isSel = (area, i, j) => sel && sel.area === area && (area !== 'tab' ? (area !== 'found' || sel.i === i) : sel.i === i && j >= (sel.j ?? 99));
  // stock
  if (sv.stock) for (let j = 0; j < Math.min(3, Math.ceil(sv.stock / 8)); j++) cards.push({ key: 'st' + j, c: 'back', x: colX(0) - j * 0.02, z: topZ - j * 0.02, y: 0.02 + j * 0.03, rot: 0, s, up: false, hit: { kind: 'sol', area: 'stock' }, layer: 2 });
  else cards.push({ key: 'stEmpty', c: 'slot', x: colX(0), z: topZ, y: 0.005, rot: 0, s, up: true, hit: { kind: 'sol', area: 'stock' }, layer: 0 });
  labels.push({ id: 'stock', text: sv.stock ? `${sv.stock}` : '↻', x: colX(0), z: topZ + s * 0.7 + 11 / ppu, small: true });
  // waste (fanned to the right inside column 1-2)
  sv.waste.forEach((c, j) => cards.push({ key: 'c' + c, c, x: colX(1) + j * s * 0.32, z: topZ, y: 0.02 + j * 0.01, rot: 0, s, up: true, layer: 2,
    hit: j === sv.waste.length - 1 ? { kind: 'sol', area: 'waste' } : undefined, lift: j === sv.waste.length - 1 && isSel('waste') }));
  if (!sv.waste.length) cards.push({ key: 'wEmpty', c: 'slot', x: colX(1), z: topZ, y: 0.005, rot: 0, s, up: true, layer: 0 });
  // foundations
  for (let i = 0; i < 4; i++) {
    const c = sv.found[i];
    cards.push({ key: 'fslot' + i, c: 'slot', x: colX(3 + i), z: topZ, y: 0.004, rot: 0, s, up: true, layer: 0, hit: { kind: 'sol', area: 'found', i } });
    if (c >= 0) cards.push({ key: 'c' + c, c, x: colX(3 + i), z: topZ, y: 0.02, rot: 0, s, up: true, layer: 2, hit: { kind: 'sol', area: 'found', i }, lift: isSel('found', i) });
    else labels.push({ id: 'f' + i, text: ['♣', '♠', '♥', '♦'][i], x: colX(3 + i), z: topZ, small: true });
  }
  // tableau
  const tabTop = topZ + s * 0.7 + 30 / ppu + s * 0.7;
  const avail = D / 2 - M - s * 0.7 - tabTop;
  sv.tab.forEach((col, i) => {
    if (!col.length) cards.push({ key: 'tslot' + i, c: 'slot', x: colX(i), z: tabTop, y: 0.004, rot: 0, s, up: true, layer: 0, hit: { kind: 'sol', area: 'tab', i, j: -1 } });
    let down = s * 0.22, up = s * (easy ? 0.55 : 0.45);
    const nd = col.filter(x => !x.up).length, nu = col.length - nd;
    const total = nd * down + Math.max(0, nu - 1) * up;
    if (total > avail && total > 0) { const k = avail / total; down *= k; up *= k; }
    let z = tabTop;
    col.forEach((x, j) => {
      cards.push({ key: x.up ? 'c' + x.c : `td${i}_${j}`, c: x.up ? x.c : 'back', x: colX(i), z, y: 0.02 + j * 0.01, rot: 0, s, up: x.up, layer: 2,
        hit: x.up ? { kind: 'sol', area: 'tab', i, j } : undefined, lift: x.up && isSel('tab', i, j) });
      z += x.up ? up : down;
    });
  });
  return { cards, seats: [], labels, origin: { x: colX(0), z: topZ }, sink: { x: 0, z: -D / 2 }, seatPos: {}, box };
}

// ---------- sprite animation shared by renderers ----------
export class SpriteSet {
  constructor() { this.map = new Map(); this.first = true; }

  sync(layout) {
    const seen = new Set();
    let spawnIndex = 0;
    for (const t of layout.cards) {
      seen.add(t.key);
      let sp = this.map.get(t.key);
      const flipTarget = t.up ? 1 : 0;
      if (!sp) {
        const o = t.c === 'slot' ? t : layout.origin;
        sp = {
          key: t.key, x: o.x, z: o.z, y: 0.6, rot: 0, s: t.s * (t.c === 'slot' ? 1 : 0.8),
          flip: t.c === 'slot' ? flipTarget : 0, alpha: 0,
          delay: this.first ? spawnIndex * 0.035 : spawnIndex * 0.02, dying: false
        };
        spawnIndex++;
        this.map.set(t.key, sp);
      }
      sp.t = t; sp.dying = false;
      sp.tx = t.x; sp.tz = t.z; sp.ty = t.y || 0.02; sp.trot = t.rot || 0; sp.ts = t.s; sp.tflip = flipTarget;
      sp.c = t.c; if (typeof t.c === 'number') sp.lastFace = t.c;
    }
    for (const sp of this.map.values()) {
      if (!seen.has(sp.key) && !sp.dying) {
        sp.dying = true; sp.tx = layout.sink.x; sp.tz = layout.sink.z; sp.ty = 0.8; sp.ts = sp.s * 0.4;
      }
    }
    this.first = false;
  }

  update(dt) {
    const k = 1 - Math.pow(0.0008, dt);     // smooth, frame-rate independent easing
    const kf = 1 - Math.pow(0.002, dt);
    let moving = false;
    for (const sp of this.map.values()) {
      if (sp.delay > 0) { sp.delay -= dt; moving = true; continue; }
      sp.x += (sp.tx - sp.x) * k; sp.z += (sp.tz - sp.z) * k;
      sp.rot += (sp.trot - sp.rot) * k; sp.s += (sp.ts - sp.s) * k;
      // arc up while travelling
      const dist = Math.hypot(sp.tx - sp.x, sp.tz - sp.z);
      sp.y += ((sp.ty + Math.min(0.9, dist * 0.18)) - sp.y) * k;
      sp.flip += (sp.tflip - sp.flip) * kf;
      if (sp.dying) { sp.alpha -= dt * 2.2; if (sp.alpha <= 0) { this.map.delete(sp.key); if (this.onRemove) this.onRemove(sp); continue; } }
      else sp.alpha = Math.min(1, sp.alpha + dt * 5);
      if (dist > 0.01 || Math.abs(sp.tflip - sp.flip) > 0.01) moving = true;
    }
    return moving;
  }

  list() { return [...this.map.values()]; }
  clear() { if (this.onRemove) for (const sp of this.map.values()) this.onRemove(sp); this.map.clear(); this.first = true; }
}
