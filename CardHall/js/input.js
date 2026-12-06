// Mouse, touch and keyboard input. Taps are detected with Pointer Events so the same code works
// on PC, Android and iPhone/iPad. (Gamepad: the D-pad / A button map to the keyboard keys below.)

export function bindTap(el, onTap) {
  let down = null;
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
  el.addEventListener('pointerup', e => {
    if (!down || down.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dt = performance.now() - down.t;
    down = null;
    if (moved < 14 && dt < 700) {
      const r = el.getBoundingClientRect();
      onTap(e.clientX - r.left, e.clientY - r.top, e);
    }
  });
  el.addEventListener('pointercancel', () => { down = null; });
  el.addEventListener('contextmenu', e => e.preventDefault());
}

export function bindKeys(onKey) {
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'select', ' ': 'select', Enter: 'primary', Escape: 'clear', h: 'hint', H: 'hint', s: 'sort', S: 'sort' };
    let k = map[e.key];
    if (!k && /^[1-9]$/.test(e.key)) k = 'btn' + e.key;
    if (k) { e.preventDefault(); onKey(k); }
  });
  // Optional gamepad: D-pad left/right, A = select, Start/B = primary
  let prev = [];
  const poll = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && pads[0];
    if (p) {
      const b = p.buttons.map(x => x.pressed);
      const edge = i => b[i] && !prev[i];
      if (edge(14)) onKey('left'); if (edge(15)) onKey('right');
      if (edge(0)) onKey('select'); if (edge(9) || edge(1)) onKey('primary'); if (edge(2)) onKey('hint');
      prev = b;
    }
    requestAnimationFrame(poll);
  };
  window.addEventListener('gamepadconnected', () => requestAnimationFrame(poll), { once: true });
}

// iPhone/iPad: stop double-tap zoom and pinch zoom on the game area.
export function preventZoom() {
  document.addEventListener('gesturestart', e => e.preventDefault());
  let lastTouch = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now();
    if (now - lastTouch < 320 && e.target.closest && e.target.closest('#stage')) e.preventDefault();
    lastTouch = now;
  }, { passive: false });
}
