import { describe, expect, it } from 'vitest';

import { FITTED, wheelFactor, zoomAt } from './zoom';

describe('zoomAt', () => {
  it('keeps what is under the pointer where it is', () => {
    const view = zoomAt({ x: 10, y: 20, k: 1 }, { x: 110, y: 70 }, 2);

    // (100, 50) in the diagram was under the pointer, and still is.
    expect(view).toEqual({ k: 2, x: -90, y: -30 });
    expect(100 * view.k + view.x).toBe(110);
  });

  it('stops at its limits without sliding the diagram', () => {
    const far = zoomAt(FITTED, { x: 50, y: 50 }, 1000);

    expect(far.k).toBe(8);
    expect(zoomAt(far, { x: 0, y: 99 }, 2)).toEqual(far);
  });
});

describe('wheelFactor', () => {
  it('zooms in on a scroll up, and caps a mouse wheel step', () => {
    expect(wheelFactor({ deltaY: -5, deltaMode: 0 })).toBeGreaterThan(1);
    expect(wheelFactor({ deltaY: 5, deltaMode: 0 })).toBeLessThan(1);
    expect(wheelFactor({ deltaY: -500, deltaMode: 0 })).toBe(
      wheelFactor({ deltaY: -40, deltaMode: 0 }),
    );
  });
});
