import { Minus, Plus, Scan } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { FITTED, wheelFactor, zoomAt, type ZoomView } from './zoom';

const STEP = 1.4;
const DRAG_PX = 4;

const isZoomWheel = (event: WheelEvent) => event.ctrlKey || event.metaKey;

export function ZoomButtons({
  onIn,
  onOut,
  onFit,
}: {
  onIn: () => void;
  onOut: () => void;
  onFit: () => void;
}) {
  const buttons = [
    { label: 'Zoom in', icon: <Plus size={14} />, onClick: onIn },
    { label: 'Zoom out', icon: <Minus size={14} />, onClick: onOut },
    { label: 'Fit', icon: <Scan size={14} />, onClick: onFit },
  ];
  return (
    <div className="absolute bottom-2 left-2 z-[5] flex overflow-hidden rounded-md border border-github-border bg-github-bg-primary">
      {buttons.map(({ label, icon, onClick }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label}
          onClick={onClick}
          className="grid place-items-center p-1.5 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

export function PageScroll({ className, children }: { className: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!isZoomWheel(event)) event.stopPropagation();
    };
    element.addEventListener('wheel', onWheel, { capture: true });
    return () => element.removeEventListener('wheel', onWheel, { capture: true });
  }, []);
  return (
    <div ref={frame} className={className}>
      {children}
    </div>
  );
}

const offsetIn = (frame: HTMLElement | null, layer: HTMLElement | null) =>
  (layer?.offsetTop ?? 0) - (frame?.offsetTop ?? 0);

export function ZoomPane({ className, children }: { className: string; children: ReactNode }) {
  const [view, setView] = useState<ZoomView>(FITTED);
  const frame = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: ZoomView; moved: boolean } | null>(null);
  const wasDragged = useRef(false);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!isZoomWheel(event)) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const point = {
        x: event.clientX - box.left,
        y: event.clientY - box.top - offsetIn(element, layer.current),
      };
      setView((current) => zoomAt(current, point, wheelFactor(event)));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    const box = frame.current?.getBoundingClientRect();
    const middle = {
      x: (box?.width ?? 0) / 2,
      y: (box?.height ?? 0) / 2 - offsetIn(frame.current, layer.current),
    };
    setView((current) => zoomAt(current, middle, factor));
  };

  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <div
        ref={frame}
        className="flex h-full min-h-44 flex-col justify-center cursor-grab select-none active:cursor-grabbing"
        onPointerDown={(event) => {
          wasDragged.current = false;
          if (event.button !== 0 || event.pointerType === 'touch') return;
          drag.current = { x: event.clientX, y: event.clientY, from: view, moved: false };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!start.moved) {
            if (Math.hypot(dx, dy) < DRAG_PX) return;
            start.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          setView({ ...start.from, x: start.from.x + dx, y: start.from.y + dy });
        }}
        onPointerUp={() => {
          wasDragged.current = drag.current?.moved ?? false;
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerLeave={() => {
          if (!drag.current?.moved) drag.current = null;
        }}
        onClickCapture={(event) => {
          if (wasDragged.current) event.stopPropagation();
          wasDragged.current = false;
        }}
      >
        <div
          ref={layer}
          className="h-full"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            transformOrigin: '0 0',
          }}
        >
          {children}
        </div>
      </div>
      <div className="max-md:[&>div]:static max-md:[&>div]:w-fit">
        <ZoomButtons
          onIn={() => zoomBy(STEP)}
          onOut={() => zoomBy(1 / STEP)}
          onFit={() => setView(FITTED)}
        />
      </div>
    </div>
  );
}
