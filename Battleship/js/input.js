// input.js — one place for mouse, touch, pen and keyboard (and a little gamepad support).
// Emits simple events; main.js decides what they mean.

export class Input {
  constructor(el) {
    this.el = el;
    this.handlers = {};
    this.down = null;
    this.gpPrev = {};
    const opts = { passive: false };
    el.addEventListener('pointerdown', e => this.onDown(e), opts);
    el.addEventListener('pointermove', e => this.onMove(e), opts);
    el.addEventListener('pointerup', e => this.onUp(e), opts);
    el.addEventListener('pointercancel', () => { this.down = null; this.emit('cancel'); });
    el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.emit('leave'); });
    el.addEventListener('contextmenu', e => e.preventDefault());
    // iOS: stop double-tap zoom / long-press magnifier on the game area
    el.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, opts);
    el.addEventListener('touchmove', e => e.preventDefault(), opts);
    window.addEventListener('keydown', e => this.onKey(e));
    this.pollGamepad = this.pollGamepad.bind(this);
    requestAnimationFrame(this.pollGamepad);
  }

  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, ...args) { (this.handlers[name] || []).forEach(fn => fn(...args)); }

  onDown(e) {
    e.preventDefault();
    try { this.el.setPointerCapture(e.pointerId); } catch { /* old Safari */ }
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType, moved: false, id: e.pointerId };
    this.emit('down', e.clientX, e.clientY, e.pointerType);
  }

  onMove(e) {
    if (this.down && this.down.id === e.pointerId) {
      const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
      if (dx * dx + dy * dy > 100) this.down.moved = true;
      this.emit('drag', e.clientX, e.clientY, e.pointerType);
    } else if (e.pointerType === 'mouse') {
      this.emit('hover', e.clientX, e.clientY, 'mouse');
    }
  }

  onUp(e) {
    if (!this.down || this.down.id !== e.pointerId) return;
    const d = this.down;
    this.down = null;
    this.emit('up', e.clientX, e.clientY, e.pointerType, d.moved);
    if (!d.moved && performance.now() - d.t < 600) this.emit('tap', e.clientX, e.clientY, e.pointerType);
  }

  onKey(e) {
    if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
    const map = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
      w: 'up', s: 'down', a: 'left', d: 'right',
      Enter: 'fire', ' ': 'fire', r: 'rotate', R: 'rotate', v: 'view', V: 'view', Escape: 'menu',
    };
    const k = map[e.key];
    if (k) { e.preventDefault(); this.emit('key', k); }
    else if (/^[1-5]$/.test(e.key)) this.emit('key', 'ship' + e.key);
  }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && pads[0];
    if (p) {
      const st = {
        up: p.buttons[12]?.pressed || p.axes[1] < -0.6, down: p.buttons[13]?.pressed || p.axes[1] > 0.6,
        left: p.buttons[14]?.pressed || p.axes[0] < -0.6, right: p.buttons[15]?.pressed || p.axes[0] > 0.6,
        fire: p.buttons[0]?.pressed, rotate: p.buttons[2]?.pressed, view: p.buttons[3]?.pressed, menu: p.buttons[9]?.pressed,
      };
      for (const k in st) { if (st[k] && !this.gpPrev[k]) this.emit('key', k); }
      this.gpPrev = st;
    }
    requestAnimationFrame(this.pollGamepad);
  }
}
