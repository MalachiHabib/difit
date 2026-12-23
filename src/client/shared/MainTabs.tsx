import { FileCode, Shapes } from 'lucide-react';
import type { ReactNode } from 'react';

/** Names what's below: the changed files, or the review's diagrams when it has some. */
export function MainTabs({
  view,
  onChange,
  overviewCount,
  fileCount,
  children,
}: {
  view: 'overview' | 'files';
  onChange: (view: 'overview' | 'files') => void;
  overviewCount: number;
  fileCount: number;
  children?: ReactNode;
}) {
  const tab = (id: 'overview' | 'files', label: string, count: number, Icon: typeof Shapes) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => onChange(id)}
      className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors ${
        view === id
          ? 'border-github-accent font-semibold text-github-text-primary'
          : 'border-transparent text-github-text-secondary hover:text-github-text-primary'
      }`}
    >
      <Icon size={16} className={view === id ? 'text-github-accent' : ''} />
      {label}
      <span className="rounded-full bg-github-bg-tertiary px-2 text-xs font-normal text-github-text-secondary">
        {count}
      </span>
    </button>
  );
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-github-border bg-github-bg-primary px-4 pt-1">
      <div role="tablist" aria-label="Review" className="flex items-end gap-1">
        {tab('files', 'Files changed', fileCount, FileCode)}
        {overviewCount > 0 && tab('overview', 'Diagrams', overviewCount, Shapes)}
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}
