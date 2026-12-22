import { X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

type Rect = { x: number; y: number; w: number; h: number };
type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const MIN_W = 240;
const MIN_H = 160;
const EDGES: { edge: Edge; className: string; cursor: string }[] = [
  { edge: 'n', className: 'inset-x-2 -top-1 h-2', cursor: 'ns-resize' },
  { edge: 's', className: 'inset-x-2 -bottom-1 h-2', cursor: 'ns-resize' },
  { edge: 'e', className: 'inset-y-2 -right-1 w-2', cursor: 'ew-resize' },
  { edge: 'w', className: 'inset-y-2 -left-1 w-2', cursor: 'ew-resize' },
  { edge: 'ne', className: '-right-1 -top-1 h-3 w-3', cursor: 'nesw-resize' },
  { edge: 'sw', className: '-bottom-1 -left-1 h-3 w-3', cursor: 'nesw-resize' },
  { edge: 'nw', className: '-left-1 -top-1 h-3 w-3', cursor: 'nwse-resize' },
  { edge: 'se', className: '-bottom-1 -right-1 h-3 w-3', cursor: 'nwse-resize' },
];

const clamp = (rect: Rect): Rect => ({
  ...rect,
  x: Math.min(Math.max(rect.x, 40 - rect.w), window.innerWidth - 40),
  y: Math.min(Math.max(rect.y, 0), window.innerHeight - 32),
});

/** Follows the pointer from a mousedown until mouseup, calling onMove with how far it has moved. */
function track(event: React.MouseEvent, onMove: (dx: number, dy: number) => void) {
  event.preventDefault();
  const startX = event.clientX;
  const startY = event.clientY;
  const move = (e: MouseEvent) => onMove(e.clientX - startX, e.clientY - startY);
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    document.body.style.userSelect = '';
    shield.remove();
  };
  document.body.style.userSelect = 'none';
  // Over the whole page, so a frame in the window can't swallow the pointer.
  const shield = document.createElement('div');
  shield.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647;';
  shield.style.cursor = getComputedStyle(event.target as Element).cursor;
  document.body.append(shield);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

/** A place in the middle of the page for a window up to `w` by `h`. */
export function centered(w: number, h: number): Rect {
  const width = Math.min(w, window.innerWidth - 32);
  const height = Math.min(h, window.innerHeight - 32);
  return {
    x: (window.innerWidth - width) / 2,
    y: (window.innerHeight - height) / 2,
    w: width,
    h: height,
  };
}

type Props = {
  /** Shown in the title bar, which drags the window and maximizes it on double-click. */
  title: ReactNode;
  /** Buttons at the right of the title bar. */
  actions?: ReactNode;
  /** Where the window first opens. */
  initial: Rect;
  /** Names the window for screen readers. */
  label?: string;
  /**
   * Makes the window as tall as its content, up to `initial.h`, until it's resized. It grows down
   * from the top of `initial`, or up from the bottom.
   */
  fit?: 'down' | 'up';
  /** Called when the window is dragged or resized. */
  onPlaced?: () => void;
  /** When set, shows a close button in the title bar. */
  onClose?: () => void;
  /** Names the close button. */
  closeLabel?: string;
  /** Raises the window over other windows. */
  zIndex?: number;
  /** Highlights the border, for example to show a mode is on. */
  accent?: boolean;
  children: ReactNode;
};

/** A window over the page that can be dragged by its title bar, resized from any edge or corner, and maximized or restored by double-clicking the title bar. */
export function FloatingWindow({
  title,
  actions,
  initial,
  label,
  fit: initialFit,
  onPlaced,
  onClose,
  closeLabel = 'Close',
  zIndex,
  accent,
  children,
}: Props) {
  const [rect, setRect] = useState(initial);
  const [fit, setFit] = useState(initialFit);
  const root = useRef<HTMLDivElement>(null);
  const [maximized, setMaximized] = useState(false);

  const startMove = (event: React.MouseEvent) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const from = maximized
      ? { ...rect, x: event.clientX - rect.w / 2, y: event.clientY - 12 }
      : { ...rect, y: root.current?.offsetTop ?? rect.y };
    track(event, (dx, dy) => {
      if (maximized) setMaximized(false);
      // From here on the top edge is the one that stays put.
      if (fit) setFit('down');
      onPlaced?.();
      setRect(clamp({ ...from, x: from.x + dx, y: from.y + dy }));
    });
  };

  const startResize = (edge: Edge) => (event: React.MouseEvent) => {
    event.stopPropagation();
    const box = root.current;
    const from = fit && box ? { ...rect, y: box.offsetTop, h: box.offsetHeight } : rect;
    track(event, (dx, dy) => {
      setFit(undefined);
      onPlaced?.();
      let { x, y, w, h } = from;
      if (edge.includes('e')) w = Math.max(MIN_W, from.w + dx);
      if (edge.includes('s')) h = Math.max(MIN_H, from.h + dy);
      if (edge.includes('w')) {
        w = Math.max(MIN_W, from.w - dx);
        x = from.x + from.w - w;
      }
      if (edge.includes('n')) {
        h = Math.max(MIN_H, from.h - dy);
        y = from.y + from.h - h;
      }
      setRect({ x, y, w, h });
    });
  };

  const style = maximized
    ? { left: 8, top: 8, width: 'calc(100vw - 16px)', height: 'calc(100vh - 16px)' }
    : {
        left: rect.x,
        width: rect.w,
        ...(fit === 'up' ? { bottom: window.innerHeight - rect.y - rect.h } : { top: rect.y }),
        ...(fit ? { maxHeight: rect.h } : { height: rect.h }),
      };

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={label}
      className={`fixed z-40 flex flex-col rounded-lg border bg-github-bg-primary shadow-xl ${
        accent ? 'border-[#a371f7]' : 'border-github-border'
      }`}
      style={{ ...style, zIndex }}
    >
      <div
        className="flex cursor-move select-none items-center gap-2 border-b border-github-border px-3 py-1.5 text-xs"
        onMouseDown={startMove}
        onDoubleClick={(event) => {
          if (!(event.target as HTMLElement).closest('button')) setMaximized(!maximized);
        }}
        title="Drag to move · double-click to maximize or restore"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">{title}</div>
        {actions}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="-my-1 flex h-8 w-8 items-center justify-center rounded-md text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
          >
            <X size={20} />
          </button>
        )}
      </div>
      <div
        className={`relative min-h-0 flex-1 overflow-hidden rounded-b-lg ${fit ? 'flex flex-col' : ''}`}
      >
        {children}
      </div>
      {!maximized &&
        EDGES.map(({ edge, className, cursor }) => (
          <div
            key={edge}
            className={`absolute z-10 ${className}`}
            style={{ cursor }}
            onMouseDown={startResize(edge)}
          />
        ))}
    </div>
  );
}
