import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * Button handlers that also work while another finger rests on the screen.
 *
 * Phone browsers do not send a `click` for a tap made while a second finger is down (for example
 * a thumb still on the joystick), so a plain onClick button looks dead. A finger that goes down
 * and up on the same control is treated as a press here; the `click` that normally follows a
 * single-finger tap is ignored once, so the action never runs twice.
 */
/** The click that follows a handled tap must not land on whatever the action just put under the finger. */
function swallowNextClick() {
  const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); off(); };
  const off = () => { window.removeEventListener('click', stop, true); window.clearTimeout(timer); };
  const timer = window.setTimeout(off, 700);
  window.addEventListener('click', stop, true);
}

export function tapProps(action: () => void) {
  let downId: number | null = null;
  let downX = 0; let downY = 0;
  let handledAt = 0;
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse') return;
      downId = e.pointerId; downX = e.clientX; downY = e.clientY;
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' || e.pointerId !== downId) return;
      downId = null;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 24) return; // a slide, not a press
      handledAt = Date.now();
      swallowNextClick();
      action();
    },
    onPointerCancel: () => { downId = null; },
    onClick: () => {
      if (Date.now() - handledAt < 700) return; // the click that follows the tap we already handled
      action();
    },
  };
}
