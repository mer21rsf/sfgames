// =====================================================================
//  Marble Race — editor.js : Track Builder
//  Kids tap pieces to snap them onto the end of the track (or after the
//  selected piece). The 3D/2D preview rebuilds live. Tracks are saved on
//  this device and can be shared with everyone on the LAN.
// =====================================================================
import { PIECES, PIECE_ORDER, THEMES, sanitizeDef } from './tracks.js';
import { randomName } from './data.js';

const LS_KEY = 'mr_tracks';
export function loadMyTracks() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]').map(sanitizeDefKeepId); } catch { return []; } }
function saveMyTracks(list) { try { localStorage.setItem(LS_KEY, JSON.stringify(list.map(d => ({ id: d.id, name: d.name, theme: d.theme.id || d.theme, pieces: d.pieces })))); } catch { } }
function sanitizeDefKeepId(d) { const s = sanitizeDef(d); s.id = String(d.id || ('c_' + Date.now().toString(36))).slice(0, 24); return s; }

export class Editor {
  /**
   * @param ui   { t: (key,...)=>string, toast(msg), sound }
   * @param cb   { preview(def), test(def), share(def) => Promise, listShared() => Promise<list>, getShared(id) => Promise<def>, close() }
   */
  constructor(ui, cb) {
    this.ui = ui; this.cb = cb; this.sel = -1; this.history = [];
    this.def = { id: 'c_' + Date.now().toString(36), name: randomName().split(' ')[1] + ' Run', theme: THEMES.rainbow, pieces: [{ t: 'straight' }, { t: 'right' }, { t: 'helixL' }, { t: 'pegs' }, { t: 'whirlpool' }, { t: 'zigzag' }, { t: 'drop' }] };
    const $ = id => document.getElementById(id);
    this.$ = $;
    // piece palette
    const pal = $('edPieces'); pal.innerHTML = '';
    for (const k of PIECE_ORDER) {
      const b = document.createElement('button'); b.className = 'piece';
      b.innerHTML = `<span class="pi">${PIECES[k].icon}</span><span>${this.pieceName(k)}</span>`;
      b.onclick = () => this.add(k);
      pal.appendChild(b);
    }
    // themes
    const th = $('edThemes'); th.innerHTML = '';
    for (const t of Object.values(THEMES)) {
      const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = t.id;
      b.innerHTML = `<i style="background:linear-gradient(135deg,${t.palette.slice(0, 4).join(',')})"></i>${this.ui.t('theme_' + t.id)}`;
      b.onclick = () => { this.snap(); this.def.theme = t; this.changed(); };
      th.appendChild(b);
    }
    $('edNameDice').onclick = () => { this.def.name = randomName().split(' ')[0] + ' ' + ['Run', 'Falls', 'Twister', 'Coaster', 'Spiral', 'Rush'][(Math.random() * 6) | 0]; this.render(); };
    $('edName').oninput = e => { this.def.name = sanitizeDef({ name: e.target.value, pieces: [] }).name; };
    $('edUndo').onclick = () => this.undo();
    $('edLeft').onclick = () => this.move(-1);
    $('edRight').onclick = () => this.move(1);
    $('edDel').onclick = () => this.del();
    $('edClear').onclick = () => { if (!this.def.pieces.length) return; this.snap(); this.def.pieces = []; this.sel = -1; this.changed(); };
    $('edSave').onclick = () => this.save();
    $('edTest').onclick = () => { if (!this.def.pieces.length) return this.ui.toast(this.ui.t('addPieces')); this.save(true); this.cb.test(this.def); };
    $('edShare').onclick = async () => {
      if (!this.def.pieces.length) return this.ui.toast(this.ui.t('addPieces'));
      try { await this.cb.share(this.def); this.ui.toast('📤 ' + this.ui.t('shared')); } catch { this.ui.toast(this.ui.t('serverOff')); }
    };
    $('edMine').onclick = () => this.openList();
    $('edClose').onclick = () => this.cb.close();
    $('myTracksClose').onclick = () => { $('myTracks').style.display = 'none'; };
  }

  pieceName(k) { const n = this.ui.t('piece_' + k); return n === 'piece_' + k ? PIECES[k].name : n; }
  open(def) { if (def) { this.def = sanitizeDefKeepId(def); } this.sel = -1; this.history = []; this.$('editor').style.display = 'flex'; this.changed(); }
  hide() { this.$('editor').style.display = 'none'; this.$('myTracks').style.display = 'none'; }
  snap() { this.history.push(JSON.stringify({ p: this.def.pieces, t: this.def.theme.id, s: this.sel })); if (this.history.length > 60) this.history.shift(); }
  undo() { const h = this.history.pop(); if (!h) return; const o = JSON.parse(h); this.def.pieces = o.p; this.def.theme = THEMES[o.t] || THEMES.rainbow; this.sel = o.s; this.changed(); }
  add(k) {
    if (this.def.pieces.length >= 80) return this.ui.toast(this.ui.t('tooLong'));
    this.snap();
    const at = this.sel >= 0 ? this.sel + 1 : this.def.pieces.length;
    this.def.pieces.splice(at, 0, { t: k }); this.sel = this.sel >= 0 ? at : -1;
    this.ui.sound.tap(); this.changed();
    const strip = this.$('edStrip'); requestAnimationFrame(() => { const el = strip.children[at]; el && el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); });
  }
  move(d) { const i = this.sel; if (i < 0) return; const j = i + d; if (j < 0 || j >= this.def.pieces.length) return; this.snap(); const p = this.def.pieces; [p[i], p[j]] = [p[j], p[i]]; this.sel = j; this.changed(); }
  del() { const i = this.sel >= 0 ? this.sel : this.def.pieces.length - 1; if (i < 0) return; this.snap(); this.def.pieces.splice(i, 1); this.sel = Math.min(this.sel, this.def.pieces.length - 1); this.ui.sound.pop(); this.changed(); }

  info() {
    const n = this.def.pieces.length, whirls = this.def.pieces.filter(p => p.t === 'whirlpool').length;
    const len = this.lastLen || 0, est = Math.round(len / 2.2 + whirls * 13);
    return `${n} ${this.ui.t('pieces')} · ${whirls} 🌊 · ~${Math.floor(est / 60)}:${String(est % 60).padStart(2, '0')} ⏱`;
  }
  render() {
    const $ = this.$, strip = $('edStrip');
    $('edName').value = this.def.name;
    strip.innerHTML = '<div class="startPiece">🏁</div>' + this.def.pieces.map((p, i) => `<button class="sp ${i === this.sel ? 'on' : ''}" data-i="${i}" title="${this.pieceName(p.t)}">${PIECES[p.t].icon}<small>${i + 1}</small></button>`).join('') + '<div class="startPiece">🏆</div>';
    strip.querySelectorAll('.sp').forEach(b => b.onclick = () => { const i = +b.dataset.i; this.sel = this.sel === i ? -1 : i; this.render(); });
    $('edThemes').querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b.dataset.id === this.def.theme.id));
    $('edInfo').textContent = this.info();
    $('edSelHint').textContent = this.sel >= 0 ? this.ui.t('insertAfter', this.sel + 1) : this.ui.t('addToEnd');
  }
  changed() {
    this.render();
    clearTimeout(this.tmr);
    this.tmr = setTimeout(() => { const tk = this.cb.preview(this.def); if (tk) { this.lastLen = tk.totalLen; this.$('edInfo').textContent = this.info(); } }, 250);
  }
  save(quiet) {
    if (!this.def.pieces.length) return this.ui.toast(this.ui.t('addPieces'));
    const list = loadMyTracks().filter(d => d.id !== this.def.id);
    list.unshift(sanitizeDefKeepId(this.def)); saveMyTracks(list.slice(0, 40));
    if (!quiet) { this.ui.toast('💾 ' + this.ui.t('saved')); this.ui.sound.ding(); }
  }
  async openList() {
    const $ = this.$, box = $('myTracksList'); $('myTracks').style.display = 'flex';
    const mine = loadMyTracks();
    const row = (d, src) => `<div class="tr"><span class="nm">${src === 'lan' ? '📡' : '💾'} ${esc(d.name)} <small>${d.pieces ? d.pieces.length || d.n || '' : d.n || ''} ${this.ui.t('pieces')}${d.author ? ' · ' + esc(d.author) : ''}</small></span>
      <button class="btn2 sm" data-act="load" data-src="${src}" data-id="${esc(d.id)}">✏️</button>${src === 'mine' ? `<button class="btn2 sm" data-act="del" data-id="${esc(d.id)}">🗑</button>` : ''}</div>`;
    box.innerHTML = `<h3>💾 ${this.ui.t('myTracks')}</h3>` + (mine.length ? mine.map(d => row(d, 'mine')).join('') : `<p class="dim">${this.ui.t('noTracks')}</p>`) + `<h3>📡 ${this.ui.t('lanTracks')}</h3><div id="lanList"><p class="dim">…</p></div>`;
    const wire = () => box.querySelectorAll('button[data-act]').forEach(b => b.onclick = async () => {
      const id = b.dataset.id;
      if (b.dataset.act === 'del') { saveMyTracks(loadMyTracks().filter(d => d.id !== id)); this.openList(); return; }
      let def = b.dataset.src === 'mine' ? loadMyTracks().find(d => d.id === id) : await this.cb.getShared(id).catch(() => null);
      if (def) { if (b.dataset.src === 'lan') def.id = 'c_' + Date.now().toString(36); $('myTracks').style.display = 'none'; this.open(def); }
    });
    wire();
    try {
      const lan = await this.cb.listShared();
      $('lanList').innerHTML = lan.length ? lan.map(d => row(d, 'lan')).join('') : `<p class="dim">${this.ui.t('noTracks')}</p>`;
    } catch { $('lanList').innerHTML = `<p class="dim">${this.ui.t('serverOff')}</p>`; }
    wire();
  }
}
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
