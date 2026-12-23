import { FileDiff, FileText } from 'lucide-react';

/** Shows every file as a diff or whole; a file's own header can switch it alone. */
export function CodeViewTabs({
  view,
  onChange,
}: {
  view: 'diff' | 'file';
  onChange: (view: 'diff' | 'file') => void;
}) {
  const option = (id: 'diff' | 'file', label: string, Icon: typeof FileDiff, title: string) => (
    <button
      type="button"
      aria-pressed={view === id}
      onClick={() => onChange(id)}
      title={title}
      className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
        view === id
          ? 'bg-github-bg-tertiary text-github-text-primary'
          : 'text-github-text-secondary hover:text-github-text-primary'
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
      {option('file', 'File', FileText, 'Show every file whole, with comments on any line')}
    </div>
  );
}
