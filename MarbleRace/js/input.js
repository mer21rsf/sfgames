// =====================================================================
//  Marble Race — input.js : camera look-around for every device
//   touch: 1-finger drag = look/pan, 2-finger pinch = zoom (multi-touch
//          with Pointer Events, no page scroll/zoom on iOS)
//   mouse: drag + wheel · keyboard: C camera, arrows look, +/- zoom,
//   M mute, Space speed, Esc menu · gamepad: right stick look, A camera
// =====================================================================
export class Input {
  constructor(stage, user, handlers = {}) {
    this.stage = stage; this.user = user; this.h = handlers; this.pts = new Map(); this.pinch0 = 0; this.zoom0 = 1;
    const s = stage;
    s.style.touchAction = 'none';
    s.addEventListener('pointerdown', e => {
      try { s.setPointerCapture(e.pointerId); } catch { }
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pts.size === 2) { const [a, b] = [...this.pts.values()]; this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y); this.zoom0 = user.zoom; }
    });
    s.addEventListener('pointermove', e => {
      const p = this.pts.get(e.pointerId); if (!p) return;
      if (this.pts.size === 1) this.look((e.clientX - p.x) * 0.006, (e.clientY - p.y) * 0.004);
      p.x = e.clientX; p.y = e.clientY;
      if (this.pts.size === 2) { const [a, b] = [...this.pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 10) user.zoom = clamp(this.zoom0 * this.pinch0 / d, 0.4, 3); }
    });
    const up = e => this.pts.delete(e.pointerId);
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up); s.addEventListener('lostpointercapture', up);
    s.addEventListener('wheel', e => { e.preventDefault(); user.zoom = clamp(user.zoom * (1 + Math.sign(e.deltaY) * 0.1), 0.4, 3); }, { passive: false });
    s.addEventListener('dblclick', () => this.reset());
    // iOS: stop scroll / pinch-zoom / double-tap zoom on the game area
    s.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    s.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', e => e.preventDefault());
    let lastTap = 0;
    s.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTap < 300) { e.preventDefault(); this.reset(); } lastTap = n; }, { passive: false });
    window.addEventListener('keydown', e => this.key(e));
    this.padPrev = {};
  }
  look(dx, dy) { this.user.yaw -= dx; this.user.pitch = clamp(this.user.pitch + dy, -0.8, 1.6); }
  reset() { this.user.yaw = 0; this.user.pitch = 0; this.user.zoom = 1; }
  key(e) {
    if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
    const k = e.key, h = this.h;
    if (k === 'ArrowLeft') this.look(-0.08, 0); else if (k === 'ArrowRight') this.look(0.08, 0);
    else if (k === 'ArrowUp') this.look(0, -0.06); else if (k === 'ArrowDown') this.look(0, 0.06);
    else if (k === '+' || k === '=') this.user.zoom = clamp(this.user.zoom * 0.9, 0.4, 3);
    else if (k === '-' || k === '_') this.user.zoom = clamp(this.user.zoom * 1.1, 0.4, 3);
    else if (k === 'c' || k === 'C') h.camera && h.camera();
    else if (k === 't' || k === 'T') h.top && h.top();
    else if (k === 'm' || k === 'M') h.mute && h.mute();
    else if (k === ' ') { h.speed && h.speed(); e.preventDefault(); }
    else if (k === 'Escape') h.menu && h.menu();
    else if (k === 'r' || k === 'R') this.reset();
    else return;
  }
  /** call every frame for gamepad support */
  poll(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const rx = p.axes[2] || 0, ry = p.axes[3] || 0;
      if (Math.abs(rx) > 0.15 || Math.abs(ry) > 0.15) this.look(rx * dt * 2.5, ry * dt * 2);
      const btn = i => p.buttons[i] && p.buttons[i].pressed;
      const edge = (i, fn) => { const b = btn(i); if (b && !this.padPrev[i]) fn && fn(); this.padPrev[i] = b; };
      edge(0, this.h.camera); edge(1, this.h.top); edge(9, this.h.menu); edge(3, this.h.speed);
      if (btn(6)) this.user.zoom = clamp(this.user.zoom * (1 + dt), 0.4, 3);
      if (btn(7)) this.user.zoom = clamp(this.user.zoom * (1 - dt), 0.4, 3);
      break;
    }
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
