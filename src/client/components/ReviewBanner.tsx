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
  const hue = hueOf(`${repoName ?? ''}:${branch ?? title ?? ''}`);
  const accent = `hsl(${hue}, 70%, 50%)`;

  return (
    <div
      role="banner"
      aria-label="Review"
      className="flex items-center gap-4 border-b border-github-border px-5 py-3"
      style={{
        borderLeft: `10px solid ${accent}`,
        backgroundColor: `hsla(${hue}, 70%, 50%, 0.14)`,
      }}
    >
      {branch && (
        <span className="flex shrink-0 items-center gap-2 font-mono text-base">
          <GitBranch size={20} style={{ color: accent }} />
          {repoName && <span className="text-github-text-secondary">{repoName}</span>}
          {repoName && <span className="text-github-text-muted">/</span>}
          <span className="font-bold text-github-text-primary">{branch}</span>
        </span>
      )}
      {title && (
        <span className="shrink-0 text-base font-semibold text-github-text-primary">{title}</span>
      )}
      {description && (
        <span className="min-w-0 truncate text-sm text-github-text-secondary" title={description}>
          {description}
        </span>
      )}
    </div>
  );
}
