import { Filter, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { NoiseFilter } from './useNoiseFilter';
import { useClickOutside } from '../shared/useClickOutside';

import { Checkbox } from '../shared/Checkbox';

/** Shows a button that opens the noise settings, with a count of the files and hunks they hide. */
export function NoiseFilterButton({
  noise,
  ignoreWhitespace,
  onIgnoreWhitespaceChange,
  onDescribe,
}: {
  noise: NoiseFilter;
  ignoreWhitespace: boolean;
  onIgnoreWhitespaceChange: (ignore: boolean) => void;
  /** Asks the agent to hide what the reviewer described. */
  onDescribe?: (description: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [description, setDescription] = useState('');
  const [isSent, setIsSent] = useState(false);
  const describe = () => {
    const text = description.trim();
    if (!text || !onDescribe) return;
    onDescribe(text);
    setDescription('');
    setIsSent(true);
  };
  const ref = useRef<HTMLDivElement>(null);

  const hiddenCount = noise.hiddenFiles + noise.hiddenHunks;
  const open = () => {
    setDraft(noise.hiddenPaths.join('\n'));
    setIsSent(false);
    setIsOpen(true);
  };
  const savePatterns = () => {
    const patterns = draft
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (patterns.join('\n') !== noise.hiddenPaths.join('\n')) noise.setHiddenPaths(patterns);
  };
  const close = () => {
    savePatterns();
    setIsOpen(false);
  };
  useClickOutside(ref, close, isOpen);

  // Patterns the agent adds while the menu is open show up in the box, so closing keeps them.
  const savedPatterns = noise.hiddenPaths.join('\n');
  useEffect(() => {
    setDraft(savedPatterns);
  }, [savedPatterns]);

  return (
    <div ref={ref} className="relative mb-1">
      <button
        type="button"
        onClick={() => (isOpen ? close() : open())}
        aria-expanded={isOpen}
        title="Hide noise from the review"
        className="flex cursor-pointer items-center gap-1 rounded-md border border-github-border px-2.5 py-1.5 text-xs font-medium text-github-text-secondary transition-colors hover:text-github-text-primary aria-expanded:bg-github-bg-tertiary aria-expanded:text-github-text-primary"
      >
        <Filter size={14} />
        Noise
        {hiddenCount > 0 && (
          <span className="rounded-full bg-github-accent/15 px-1.5 text-[10px] font-medium text-github-accent">
            {hiddenCount} hidden
          </span>
        )}
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 space-y-3 rounded-md border border-github-border bg-github-bg-secondary p-3 shadow-lg">
          <Checkbox
            checked={ignoreWhitespace}
            onChange={onIgnoreWhitespaceChange}
            label="Ignore whitespace changes"
            title="Hide changes that only touch spaces, tabs or line endings"
          />
          <Checkbox
            checked={noise.hideImports}
            onChange={noise.setHideImports}
            label="Hide import-only changes"
            title="Hide hunks that only change imports or package lines"
          />
          <label className="block space-y-1 text-xs text-github-text-primary">
            <span>Hidden files</span>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={savePatterns}
              placeholder={'package-info.java\n**/*.spec.ts\npnpm-lock.yaml'}
              rows={4}
              className="w-full resize-y rounded border border-github-border bg-github-bg-primary px-2 py-1 font-mono text-xs text-github-text-primary focus:border-blue-600 focus:outline-none"
            />
          </label>
          {onDescribe && (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <input
                  aria-label="Describe what you don't want to see"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      describe();
                    }
                  }}
                  placeholder="Or describe what you don't want to see"
                  className="min-w-0 flex-1 rounded border border-github-border bg-github-bg-primary px-2 py-1 text-xs text-github-text-primary focus:border-github-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={describe}
                  disabled={!description.trim()}
                  aria-label="Send to the agent"
                  title="Send to the agent"
                  className="rounded-full bg-github-accent p-1.5 text-white hover:opacity-90 disabled:opacity-40"
                >
                  <SendHorizontal size={12} />
                </button>
              </div>
              {isSent && (
                <p className="text-[11px] text-github-text-muted">
                  Sent. The files go once the agent has picked them.
                </p>
              )}
            </div>
          )}
          <p className="text-xs text-github-text-secondary">
            {noise.hiddenFiles} file(s) and {noise.hiddenHunks} hunk(s) hidden
          </p>
        </div>
      )}
    </div>
  );
}
