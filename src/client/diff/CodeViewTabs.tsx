import { FileDiff, FileText } from 'lucide-react';

import { PIPED_DIFF_REASON } from './fileView';

export function CodeViewTabs({
  view: chosen,
  isPiped = false,
  onChange,
}: {
  view: 'diff' | 'file';
  isPiped?: boolean;
  onChange: (view: 'diff' | 'file') => void;
}) {
  const view = isPiped ? 'diff' : chosen;
  const option = (id: 'diff' | 'file', label: string, Icon: typeof FileDiff, title: string) => (
    <button
      type="button"
      aria-pressed={view === id}
      onClick={() => onChange(id)}
      disabled={isPiped && id === 'file'}
      title={title}
      className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        view === id
          ? 'bg-github-bg-tertiary text-github-text-primary'
          : 'text-github-text-secondary enabled:hover:text-github-text-primary'
      }`}
    >
      <Icon size={14} />
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="Show files as"
      className="mb-1 flex items-center gap-0.5 rounded-md border border-github-border p-0.5"
    >
      {option('diff', 'Diff', FileDiff, 'Show every file as a diff')}
      {option(
        'file',
        'File',
        FileText,
        isPiped ? PIPED_DIFF_REASON : 'Show every file whole, with comments on any line',
      )}
    </div>
  );
}
