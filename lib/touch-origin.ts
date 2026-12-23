/**
 * Remembers where the user last touched the screen, so popups can grow out of
 * the button that opened them without every call site passing coordinates.
 * Fed by a capture-phase responder on the app root (see app/_layout.tsx).
 */
export interface TouchPoint {
  x: number;
  y: number;
}

let last: (TouchPoint & { t: number }) | null = null;

export function recordTouch(x: number, y: number) {
  if (Number.isFinite(x) && Number.isFinite(y)) last = { x, y, t: Date.now() };
}

/** The last touch if it happened recently enough to have opened the popup. */
export function getRecentTouch(maxAgeMs = 2500): TouchPoint | null {
  if (!last || Date.now() - last.t > maxAgeMs) return null;
  return { x: last.x, y: last.y };
}
