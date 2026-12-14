import { GitBranch } from 'lucide-react';

type ReviewBannerProps = {
  repoName?: string;
  branch?: string;
  title?: string;
  description?: string;
};

/** Gets a hue from 0 to 359 for a piece of text, the same every time. */
function hueOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 360;
}

/** Shows which repository and branch the review is for, with its title and description. If there is no branch or title, shows nothing. */
export function ReviewBanner({ repoName, branch, title, description }: ReviewBannerProps) {
  if (!branch && !title) return null;
  const accent = `hsl(${hueOf(`${repoName ?? ''}:${branch ?? title ?? ''}`)}, 70%, 50%)`;

  return (
    <div
      role="banner"
      aria-label="Review"
      className="flex items-center gap-3 border-b border-github-border bg-github-bg-primary px-4 py-2 text-sm"
      style={{ borderLeft: `6px solid ${accent}` }}
    >
      {branch && (
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs text-github-text-secondary">
          <GitBranch size={14} style={{ color: accent }} />
          {repoName && <span>{repoName}</span>}
          {repoName && <span className="text-github-text-muted">/</span>}
          <span className="font-semibold text-github-text-primary">{branch}</span>
        </span>
      )}
      {title && <span className="shrink-0 font-semibold text-github-text-primary">{title}</span>}
      {description && (
        <span className="min-w-0 truncate text-github-text-secondary" title={description}>
          {description}
        </span>
      )}
    </div>
  );
}
