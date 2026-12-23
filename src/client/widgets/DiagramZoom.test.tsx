import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PageScroll, ZoomPane } from './DiagramZoom';

// The test DOM drops modifier keys from wheel events, so they're set by hand.
const wheel = (target: Element, deltaY: number, key?: 'ctrlKey' | 'metaKey') => {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
  if (key) Object.defineProperty(event, key, { value: true });
  return fireEvent(target, event);
};

const renderPane = () => {
  const onClick = vi.fn();
  render(
    <ZoomPane className="">
      <button type="button" onClick={onClick}>
        node
      </button>
    </ZoomPane>,
  );
  const node = screen.getByText('node');
  const layer = node.parentElement as HTMLElement;
  const frame = layer.parentElement as HTMLElement;
  frame.setPointerCapture = vi.fn();
  return { onClick, node, layer, frame };
};

describe('ZoomPane', () => {
  it('zooms with the buttons, and fits again', () => {
    const { layer } = renderPane();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(layer.style.transform).toContain('scale(1.4)');
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(layer.style.transform).toContain('scale(1)');
  });

  it('zooms on a pinch or a ⌘-scroll, and leaves a plain scroll to the page', () => {
    const { layer, frame } = renderPane();

    expect(wheel(frame, -20)).toBe(true);
    expect(layer.style.transform).toContain('scale(1)');
    expect(wheel(frame, -20, 'metaKey')).toBe(false);
    expect(layer.style.transform).not.toContain('scale(1)');
  });

  it('moves with a drag, which is not a click', () => {
    const { onClick, node, layer, frame } = renderPane();

    fireEvent.pointerDown(node, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(frame, { clientX: 30, clientY: 12 });
    fireEvent.pointerUp(frame);
    fireEvent.click(node);
    expect(layer.style.transform).toContain('translate(30px, 12px)');
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(node);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('PageScroll', () => {
  it('keeps a plain scroll from the diagram, and lets a zoom through', () => {
    render(
      <PageScroll className="">
        <div data-testid="diagram" />
      </PageScroll>,
    );
    const diagram = screen.getByTestId('diagram');
    const onWheel = vi.fn();
    diagram.addEventListener('wheel', onWheel);

    wheel(diagram, 10);
    expect(onWheel).not.toHaveBeenCalled();
    wheel(diagram, 10, 'ctrlKey');
    expect(onWheel).toHaveBeenCalledOnce();
  });
});
