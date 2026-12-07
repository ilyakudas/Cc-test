// On-screen analog joysticks for touch devices (pointer events, so they
// also work with a mouse). Each returns a live { x, y } in -1..1,
// with +y = pushed up.

const DEAD_ZONE = 0.12;

function applyDeadZone(v) {
  const a = Math.abs(v);
  if (a < DEAD_ZONE) return 0;
  return Math.sign(v) * Math.min(1, (a - DEAD_ZONE) / (1 - DEAD_ZONE));
}

export function createJoystick(el, onStart) {
  const knob = el.querySelector('.knob');
  const state = { x: 0, y: 0, active: false };
  let pointerId = null;
  let cx = 0;
  let cy = 0;
  let maxTravel = 1;

  function move(e) {
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxTravel) {
      dx *= maxTravel / len;
      dy *= maxTravel / len;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    state.x = applyDeadZone(dx / maxTravel);
    state.y = applyDeadZone(-dy / maxTravel);
  }

  function end(e) {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    state.x = state.y = 0;
    state.active = false;
    knob.style.transform = '';
    el.classList.remove('active');
  }

  el.addEventListener('pointerdown', (e) => {
    if (pointerId !== null) return;
    e.preventDefault();
    pointerId = e.pointerId;
    el.setPointerCapture(pointerId);
    const r = el.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    maxTravel = (r.width - knob.offsetWidth) / 2;
    state.active = true;
    el.classList.add('active');
    move(e);
    if (onStart) onStart();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === pointerId) move(e);
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  return state;
}

// Touch layout when the primary pointer is coarse, or as soon as the
// screen is touched (covers touch laptops / tablets with keyboards).
export function setupTouchMode(onChange) {
  const body = document.body;
  const enable = () => {
    if (body.classList.contains('touch-mode')) return;
    body.classList.add('touch-mode');
    if (onChange) onChange(true);
  };
  if (window.matchMedia('(pointer: coarse)').matches) enable();
  window.addEventListener('touchstart', enable, { once: true, passive: true });
  return () => body.classList.contains('touch-mode');
}
