import { Filter } from 'lucide-react';
import { useRef, useState } from 'react';

import type { NoiseFilter } from '../hooks/useNoiseFilter';
import { useClickOutside } from '../hooks/useClickOutside';

import { Checkbox } from './Checkbox';

/** Shows a button that opens the noise settings, with a count of the files and hunks they hide. */
export function NoiseFilterButton({ noise }: { noise: NoiseFilter }) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const hiddenCount = noise.hiddenFiles + noise.hiddenHunks;
  const open = () => {
    setDraft(noise.hiddenPaths.join('\n'));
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

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => (isOpen ? close() : open())}
        aria-expanded={isOpen}
        title="Hide noise from the review"
        className="flex items-center gap-1.5 rounded border border-github-border px-2 py-1 text-xs text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
      >
        <Filter size={12} />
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
            checked={noise.hideImports}
            onChange={noise.setHideImports}
            label="Hide import-only changes"
            title="Hide hunks that only change imports or package lines"
          />
          <label className="block space-y-1 text-xs text-github-text-primary">
            <span>Hide files in this repo (one glob per line)</span>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={savePatterns}
              placeholder={'package-info.java\n**/*.spec.ts\npnpm-lock.yaml'}
              rows={4}
              className="w-full resize-y rounded border border-github-border bg-github-bg-primary px-2 py-1 font-mono text-xs text-github-text-primary focus:border-blue-600 focus:outline-none"
            />
          </label>
          <p className="text-xs text-github-text-secondary">
            {noise.hiddenFiles} file(s) and {noise.hiddenHunks} hunk(s) hidden
          </p>
        </div>
      )}
    </div>
  );
}
