import type { CommentCategory, CommentThread } from '../../types/diff';

export const CATEGORY_LABELS: Record<CommentCategory, string> = {
  good: 'Good',
  problem: 'Problem',
  general: 'General',
};

export const CATEGORY_STYLES: Record<CommentCategory, string> = {
  good: 'bg-green-600/15 text-green-600',
  problem: 'bg-red-600/15 text-red-600',
  general: 'bg-github-accent/15 text-github-accent',
};

/** Shows a thread's category and tags as small badges. If it has neither, shows nothing. */
export function ThreadLabels({ thread }: { thread: Pick<CommentThread, 'category' | 'tags'> }) {
  if (!thread.category && !thread.tags?.length) return null;

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {thread.category && (
        <span
          className={`inline-flex h-5 items-center rounded-full px-2 text-[10px] font-medium ${CATEGORY_STYLES[thread.category]}`}
        >
          {CATEGORY_LABELS[thread.category]}
        </span>
      )}
      {thread.tags?.map((tag) => (
        <span
          key={tag}
          className="inline-flex h-5 items-center rounded-full border border-github-border px-2 text-[10px] font-medium text-github-text-secondary"
        >
          {tag}
        </span>
      ))}
    </span>
  );
}
