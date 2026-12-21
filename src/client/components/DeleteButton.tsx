import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useClickOutside } from '../hooks/useClickOutside';

/** Deletes something for good, so it asks first, in place. `isLarge` is for thumbs. */
export function DeleteButton({
  label,
  question = 'Delete?',
  isLarge = false,
  onDelete,
}: {
  label: string;
  question?: string;
  isLarge?: boolean;
  onDelete: () => void;
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useClickOutside(container, () => setIsConfirming(false), isConfirming);

  useEffect(() => {
    if (!isConfirming) return;
    confirm.current?.focus();
    // Capture phase, so Escape only cancels this and never reaches the handlers around it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setIsConfirming(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [isConfirming]);

  const frame = 'rounded border border-github-border bg-github-bg-tertiary transition-all';
  const choice = `${frame} whitespace-nowrap hover:bg-github-bg-primary ${isLarge ? 'min-h-11 px-4 text-sm' : 'px-2 py-1 text-xs'}`;

  if (!isConfirming) {
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          setIsConfirming(true);
        }}
        className={
          isLarge
            ? 'grid h-11 w-11 shrink-0 place-items-center text-github-text-muted'
            : `${frame} shrink-0 p-1.5 text-github-danger hover:bg-github-bg-primary`
        }
      >
        <Trash2 size={isLarge ? 18 : 12} />
      </button>
    );
  }
  return (
    <div
      ref={container}
      data-own-keys
      className="flex shrink-0 flex-wrap items-center justify-end gap-1.5"
      onClick={(event) => event.stopPropagation()}
    >
      <span className="whitespace-nowrap text-xs text-github-text-secondary">{question}</span>
      <button
        ref={confirm}
        type="button"
        onClick={() => {
          setIsConfirming(false);
          onDelete();
        }}
        className={`${choice} font-medium text-github-danger`}
      >
        Delete
      </button>
      <button
        type="button"
        onClick={() => setIsConfirming(false)}
        className={`${choice} text-github-text-primary`}
      >
        Cancel
      </button>
    </div>
  );
}
