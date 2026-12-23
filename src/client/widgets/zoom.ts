/** How far a diagram is zoomed and moved: a point p shows at p * k + (x, y). */
export type ZoomView = { x: number; y: number; k: number };

export const FITTED: ZoomView = { x: 0, y: 0, k: 1 };

const MIN = 0.25;
const MAX = 8;

/** Zooms by `factor`, keeping what's under `point` where it is. */
export function zoomAt(view: ZoomView, point: { x: number; y: number }, factor: number): ZoomView {
  const k = Math.min(MAX, Math.max(MIN, view.k * factor));
  const by = k / view.k;
  return { k, x: point.x - (point.x - view.x) * by, y: point.y - (point.y - view.y) * by };
}

/** How much a pinch or a ⌘-scroll zooms. A mouse wheel sends big steps, so each one is capped. */
export function wheelFactor(event: Pick<WheelEvent, 'deltaY' | 'deltaMode'>): number {
  const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
  return Math.exp(-Math.max(-40, Math.min(40, pixels)) * 0.01);
}
