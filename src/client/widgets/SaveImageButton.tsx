import { ImageDown } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';

import {
  BACKDROPS,
  captureDiagram,
  downloadCanvas,
  frameDiagram,
  type DiagramCapture,
} from './diagramImage';

const STORAGE_KEY = 'difit.diagramImage';

/** Reads the id of the last backdrop chosen. If none was saved, returns lavender. */
function loadBackdrop(): string {
  return localStorage.getItem(STORAGE_KEY) ?? 'lavender';
}

/** Opens a preview of the diagram in the target element, framed in a chosen pastel border, and downloads it as a PNG named after the diagram. */
export function SaveImageButton({
  target,
  fileName,
}: {
  target: RefObject<HTMLDivElement | null>;
  fileName: string;
}) {
  const [open, setOpen] = useState(false);
  const [capture, setCapture] = useState<DiagramCapture | null>(null);
  const [backdropId, setBackdropId] = useState(loadBackdrop);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    if (!target.current) return;
    setCapture(null);
    setOpen(true);
    setCapture(await captureDiagram(target.current));
  }

  function choose(id: string) {
    setBackdropId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }

  const backdrop = BACKDROPS.find((option) => option.id === backdropId) ?? BACKDROPS[0];
  const framed = capture && backdrop && frameDiagram(capture, backdrop);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => void toggle()}
        title="Save as PNG"
        aria-label="Save diagram as PNG"
        aria-expanded={open}
        className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
      >
        <ImageDown size={16} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Save diagram as PNG"
          className="absolute right-0 top-full z-20 mt-2 w-[360px] space-y-3 rounded-lg border border-github-border bg-github-bg-primary p-3 shadow-lg"
        >
          <div className="flex h-48 items-center justify-center rounded bg-github-bg-secondary">
            {framed ? (
              <img
                src={framed.toDataURL()}
                alt="Preview"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-xs text-github-text-secondary">Drawing…</span>
            )}
          </div>
          <div role="radiogroup" aria-label="Background" className="flex gap-2">
            {BACKDROPS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={backdropId === option.id}
                title={option.label}
                aria-label={option.label}
                onClick={() => choose(option.id)}
                className={`h-6 w-6 rounded-full border ${
                  backdropId === option.id
                    ? 'border-github-accent ring-2 ring-github-accent ring-offset-1'
                    : 'border-github-border'
                }`}
                style={{
                  background: option.colours
                    ? `linear-gradient(135deg, ${option.colours[0]}, ${option.colours[1]})`
                    : 'repeating-conic-gradient(#d0d7de 0 25%, #ffffff 0 50%) 0 0 / 8px 8px',
                }}
              />
            ))}
          </div>
          <button
            type="button"
            disabled={!framed}
            onClick={() => framed && downloadCanvas(framed, fileName)}
            className="w-full rounded bg-github-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            Download PNG
          </button>
        </div>
      )}
    </div>
  );
}
