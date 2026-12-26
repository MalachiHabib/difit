import { GitBranch } from 'lucide-react';
import type { ReactNode } from 'react';

import { reviewHue } from '../page/reviewHue';

type ReviewBannerProps = {
  repoName?: string;
  branch?: string;
  hue?: number;
  children?: ReactNode;
};

export function ReviewBanner({ repoName, branch, hue: ownHue, children }: ReviewBannerProps) {
  const hue = reviewHue({ repoName, branch, hue: ownHue });
  const accent = `hsl(${hue}, 70%, 50%)`;

  return (
    <div
      role="banner"
      aria-label="Review"
      className="relative flex items-center gap-4 overflow-hidden border-b border-github-border px-5 py-2"
      style={{
        borderLeft: `10px solid ${accent}`,
        backgroundColor: `hsla(${hue}, 70%, 50%, 0.14)`,
      }}
    >
      {branch && (
        <span
          className="flex min-w-0 max-w-[40%] items-center gap-2 font-mono text-base"
          title={branch}
        >
          <GitBranch size={20} className="shrink-0" style={{ color: accent }} />
          <span className="truncate font-bold text-github-text-primary">{branch}</span>
        </span>
      )}
      {children}
    </div>
  );
}
