// =====================================================================
//  Bingo Party — input: mouse/touch (handled by buttons), keyboard and
//  gamepad navigation, plus mobile browser tweaks (no double-tap zoom,
//  no pinch zoom, no long-press menus on the game area).
// =====================================================================

/**
 * onTap(el, fn) — ONE reliable "tap" for every device.
 *  • Pointer Events where available (Android Chrome, iOS 13+, iPadOS, Windows touch, pens)
 *  • Touch Events fallback for older iPhones/iPads (iOS 12 and below)
 *  • Click fallback for mouse and for keyboard (Enter / Space on a focused button)
 * Fires instantly on finger-up (no 300 ms wait), allows a little finger wiggle,
 * ignores taps that turned into a scroll, and never fires twice for one tap.
 * fn(target, event) — target is the element the finger first went down on
 * (inside el), so event delegation works: onTap(grid, t => t.closest('.cell')).
 */
const TAP_SLOP = 16;          // px a finger may wander and still count as a tap
const GHOST_MS = 700;         // ignore the browser's own "click" that follows a touch
let lastTouchTap = -1e9;      // shared by ALL tap targets: kills "ghost clicks" on the next screen

export function onTap(el, fn) {
  let start = null;           // {id, x, y, target, type}
  let firedByTouch = false;
  const fire = (target, e) => {
    if (target && target.closest && target.closest('[disabled], .disabled')) return;
    try { fn(target, e); } catch (err) { console.warn(err); }
  };

  if (window.PointerEvent) {
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, type: e.pointerType };
    });
    el.addEventListener('pointerup', e => {
      if (!start || e.pointerId !== start.id) return;
      const s = start; start = null;
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > TAP_SLOP) return;
      if (s.type !== 'mouse') { lastTouchTap = performance.now(); firedByTouch = true; }
      else lastTouchTap = performance.now() - GHOST_MS + 60; // mouse: only swallow its own click
      fire(s.target, e);
    });
    el.addEventListener('pointercancel', () => { start = null; });   // became a scroll
    // Cancelling touchend stops the browser from making a delayed mouse click at all.
    el.addEventListener('touchend', e => { if (firedByTouch) { firedByTouch = false; if (e.cancelable) e.preventDefault(); } });
  } else {
    el.addEventListener('touchstart', e => {
      const t = e.changedTouches[0];
      start = { id: t.identifier, x: t.clientX, y: t.clientY, target: e.target };
    }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (!start) return;
      const t = [...e.changedTouches].find(x => x.identifier === start.id);
      if (t && Math.hypot(t.clientX - start.x, t.clientY - start.y) > TAP_SLOP) start = null;
    }, { passive: true });
    el.addEventListener('touchend', e => {
      if (!start) return;
      const s = start; start = null;
      lastTouchTap = performance.now();
      if (e.cancelable) e.preventDefault();
      fire(s.target, e);
    });
    el.addEventListener('touchcancel', () => { start = null; });
  }
  // Mouse without pointer events, keyboard activation (Enter/Space), screen readers.
  el.addEventListener('click', e => {
    if (performance.now() - lastTouchTap < GHOST_MS) return;
    if (el.contains(e.target)) fire(e.target, e);
  });
}

/** Stop zooming / scrolling gestures that get in the way of little fingers. */
export function installTouchGuards() {
  // iOS Safari only shows :active press feedback if a touchstart listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });
  // Stop iOS "rubber band" scrolling of the whole page, but let real scroll areas scroll.
  document.addEventListener('touchmove', e => {
    if (e.touches.length > 1) { e.preventDefault(); return; }           // pinch
    if (!e.target.closest('.scroll, .panel, .results-box, .players-strip, .room-list, #scr-menu, #scr-howto, input[type=range]')) e.preventDefault();
  }, { passive: false });
  // iOS Safari pinch-zoom
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev =>
    document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
  // Double-tap zoom (iOS ignores user-scalable=no)
  let lastTouch = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now();
    if (now - lastTouch < 350 && e.target.closest('.no-zoom, button, .cell')) e.preventDefault();
    lastTouch = now;
  }, { passive: false });
  // Long-press menus on game elements
  document.addEventListener('contextmenu', e => { if (e.target.closest('.game-area, button, canvas')) e.preventDefault(); });
}

/**
 * Keyboard + gamepad control of the bingo card.
 * handlers: { move(dx,dy), press(), bingo(), pause(), back() }
 */
export class InputManager {
  constructor() {
    this.handlers = {};
    this.enabled = false;
    this._pads = {};
    window.addEventListener('keydown', e => this._key(e));
    window.addEventListener('gamepadconnected', () => this._startPads());
  }

  setHandlers(h) { this.handlers = h || {}; }
  enable(on) { this.enabled = on; }

  _key(e) {
    if (!this.enabled) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const h = this.handlers;
    const map = {
      ArrowLeft: () => h.move && h.move(-1, 0), ArrowRight: () => h.move && h.move(1, 0),
      ArrowUp: () => h.move && h.move(0, -1), ArrowDown: () => h.move && h.move(0, 1),
      a: () => h.move && h.move(-1, 0), d: () => h.move && h.move(1, 0),
      w: () => h.move && h.move(0, -1), s: () => h.move && h.move(0, 1),
      Enter: () => h.press && h.press(), ' ': () => h.press && h.press(),
      b: () => h.bingo && h.bingo(), B: () => h.bingo && h.bingo(),
      p: () => h.pause && h.pause(), P: () => h.pause && h.pause(),
      Escape: () => h.back && h.back(),
    };
    const fn = map[e.key];
    if (fn) { e.preventDefault(); fn(); }
  }

  _startPads() {
    if (this._padLoop) return;
    const loop = () => {
      this._padLoop = requestAnimationFrame(loop);
      if (!this.enabled || !navigator.getGamepads) return;
      for (const gp of navigator.getGamepads()) {
        if (!gp) continue;
        const prev = this._pads[gp.index] || {};
        const now = {
          left: gp.buttons[14]?.pressed || gp.axes[0] < -0.6, right: gp.buttons[15]?.pressed || gp.axes[0] > 0.6,
          up: gp.buttons[12]?.pressed || gp.axes[1] < -0.6, down: gp.buttons[13]?.pressed || gp.axes[1] > 0.6,
          a: gp.buttons[0]?.pressed, y: gp.buttons[3]?.pressed || gp.buttons[1]?.pressed,
          start: gp.buttons[9]?.pressed, back: gp.buttons[8]?.pressed,
        };
        const h = this.handlers;
        const edge = k => now[k] && !prev[k];
        if (edge('left')) h.move && h.move(-1, 0);
        if (edge('right')) h.move && h.move(1, 0);
        if (edge('up')) h.move && h.move(0, -1);
        if (edge('down')) h.move && h.move(0, 1);
        if (edge('a')) h.press && h.press();
        if (edge('y')) h.bingo && h.bingo();
        if (edge('start')) h.pause && h.pause();
        if (edge('back')) h.back && h.back();
        this._pads[gp.index] = now;
      }
    };
    loop();
  }
}
