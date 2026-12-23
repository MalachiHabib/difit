import type { MouseEvent } from 'react';

import type { ReviewSummary } from '../../types/reviews';
import { reviewHue } from '../utils/reviewHue';

type ReviewCardProps = {
  review: ReviewSummary;
  href: string;
  isCurrent: boolean;
  isCollapsed: boolean;
  onOpen: (event: MouseEvent) => void;
};

type Status = { text: string; dot: string };

function since(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60)}h`;
}

function statusOf(review: ReviewSummary): Status {
  if (review.agent === 'working') {
    const time = review.workingSince ? ` · ${since(review.workingSince)}` : '';
    return { text: `Working${time}`, dot: 'bg-(--review) animate-pulse' };
  }
  if (review.agent === 'listening') return { text: 'Waiting', dot: 'bg-github-accent' };
  return { text: 'Away', dot: 'bg-github-warning' };
}

const PILL =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-github-border bg-github-bg-primary px-2 py-0.5 text-xs text-github-text-secondary';

/** One review in the hub's list: a card, or a coloured square when the list is collapsed. */
export function ReviewCard({ review, href, isCurrent, isCollapsed, onOpen }: ReviewCardProps) {
  const branch = review.branch || review.title || 'review';
  const name = review.repoName ? `${review.repoName} / ${branch}` : branch;
  const status = statusOf(review);
  const initials = (branch.split('/').pop() || branch).replace(/^[^a-z0-9]+/i, '').slice(0, 2);

  return (
    <div
      className="group relative border-b border-github-border hover:bg-github-bg-tertiary"
      style={
        {
          '--review': `hsl(${reviewHue(review)}, 70%, 50%)`,
          ...(isCurrent
            ? {
                backgroundColor:
                  'color-mix(in srgb, var(--review) 12%, var(--color-github-bg-primary))',
              }
            : {}),
        } as React.CSSProperties
      }
    >
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 bg-(--review) ${isCurrent ? 'w-1.5' : 'w-1'}`}
      />
      <a
        href={href}
        aria-current={isCurrent ? 'page' : undefined}
        aria-label={`${name}, ${status.text}`}
        title={[name, review.title, status.text].filter(Boolean).join(' · ')}
        onClick={onOpen}
        className={`block w-full text-left ${isCollapsed ? 'py-2' : 'py-3 pr-3 pl-4.5'}`}
      >
        {isCollapsed ? (
          <span className="relative mx-auto flex size-8 items-center justify-center rounded-lg bg-(--review) text-xs font-bold text-white uppercase">
            {initials}
            <span
              className={`absolute -right-1 -bottom-1 size-2.5 rounded-full ring-2 ring-github-bg-secondary ${status.dot}`}
            />
          </span>
        ) : (
          <>
            <span className="block truncate font-mono text-xs text-github-text-secondary">
              {review.repoName && `${review.repoName} / `}
              <b className="font-semibold text-github-text-primary">{branch}</b>
            </span>
            {review.title && (
              <span className="mt-1 block text-sm font-semibold">{review.title}</span>
            )}
            {review.description && (
              <span className="mt-0.5 line-clamp-2 text-xs text-github-text-secondary">
                {review.description}
              </span>
            )}
            <span className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className={PILL}>
                <span className={`size-1.5 rounded-full ${status.dot}`} />
                {status.text}
              </span>
              {review.threads > 0 && (
                <span className={PILL}>
                  {review.threads} {review.threads === 1 ? 'comment' : 'comments'}
                </span>
              )}
            </span>
            <span className="mt-2 block text-xs text-github-text-muted">
              Started {since(review.startedAt)} ago
            </span>
          </>
        )}
      </a>
    </div>
  );
}
