import { Code, Eye } from 'lucide-react';

export type PreviewMode = 'raw' | 'preview';

type PreviewModeTabsProps = {
  mode: PreviewMode;
  onModeChange: (mode: PreviewMode) => void;
};

export const PreviewModeTabs = ({ mode, onModeChange }: PreviewModeTabsProps) => {
  const option = (id: PreviewMode, label: string, Icon: typeof Eye, title: string) => (
    <button
      type="button"
      aria-pressed={mode === id}
      onClick={() => onModeChange(id)}
      className={`flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
        mode === id
          ? 'bg-github-bg-tertiary text-github-text-primary'
          : 'text-github-text-secondary hover:text-github-text-primary'
      }`}
      title={title}
    >
      <Icon size={14} />
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="Show Markdown as"
      className="flex items-center gap-0.5 rounded-md border border-github-border p-0.5"
    >
      {option('raw', 'Raw', Code, 'Show the Markdown source')}
      {option('preview', 'Preview', Eye, 'Show the Markdown rendered')}
    </div>
  );
};
