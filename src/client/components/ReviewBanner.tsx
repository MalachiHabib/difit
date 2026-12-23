import { GitBranch } from 'lucide-react';
import type { ReactNode } from 'react';

type ReviewBannerProps = {
  /** Only colours the banner, so two repos with the same branch name still differ. */
  repoName?: string;
  branch?: string;
  /** The review's colour, as a hue from 0 to 359. */
  hue?: number;
  /** What sits beside the branch: the review's rounds. */
  children?: ReactNode;
};

/** Gets a hue from 0 to 359 for a piece of text, the same every time. */
function hueOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 360;
}

/** Shows the reins logo. It's a mask, so it takes the page's theme and not the system's. */
function Logo() {
  const mask = 'url(/logo.svg) center / contain no-repeat';
  return (
    <span
      role="img"
      aria-label="reins"
      className="h-6 shrink-0 bg-github-text-primary"
      style={{ aspectRatio: '235.1 / 76', mask, WebkitMask: mask }}
    />
  );
}

/**
 * Shows the review's branch in its own colour, with the rounds beside it: the top level of the
 * review. It says nothing about what the agent is doing; a round arriving is the only signal.
 */
export function ReviewBanner({ repoName, branch, hue: reviewHue, children }: ReviewBannerProps) {
  const hue = reviewHue ?? hueOf(`${repoName ?? ''}:${branch ?? ''}`);
  // The hub shows its own logo beside the review.
  const isInHub = window.self !== window.top;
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
      {!isInHub && <Logo />}
      {branch && (
        <span className="flex min-w-0 shrink-0 items-center gap-2 font-mono text-base">
          <GitBranch size={20} className="shrink-0" style={{ color: accent }} />
          <span className="truncate font-bold text-github-text-primary">{branch}</span>
        </span>
      )}
      {children}
    </div>
  );
}
