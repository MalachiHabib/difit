import { QueryClientProvider } from '@tanstack/react-query';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import { HotkeysProvider } from 'react-hotkeys-hook';

import type { ReviewSummary } from '../../types/reviews';
import App from '../App';
import { Logo } from './Logo';
import { ReviewAddressContext } from './ReviewAddressContext';
import { createQueryClient } from '../api/queryClient';
import { PageStateProvider, usePolledPageState } from './usePageState';
import { useSharedAppearance } from '../settings/useSharedAppearance';
import { useViewport } from '../shared/useViewport';

import { ReviewCard } from './ReviewCard';

const COLLAPSED_KEY = 'reins-hub-collapsed';

const reviewPath = (id: string) => `/r/${encodeURIComponent(id)}`;

function reviewInPath(): string | undefined {
  const id = /^\/r\/([^/]+)/.exec(window.location.pathname)?.[1];
  return id && decodeURIComponent(id);
}

function useReviewInPath() {
  const [id, setId] = useState(reviewInPath);
  useEffect(() => {
    const onPop = () => setId(reviewInPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const open = useCallback((next: string) => {
    window.history.pushState(null, '', reviewPath(next));
    setId(next);
  }, []);
  return { id, open };
}

const hasUnfinishedComment = () => document.querySelector('form[data-empty="false"]') !== null;

export function Page() {
  const { isMobile } = useViewport();
  const { id: idInPath, open } = useReviewInPath();
  const [first, setFirst] = useState<string>();
  const pageState = usePolledPageState(idInPath ?? first);
  const reviews = pageState.state?.reviews;
  const current = idInPath
    ? reviews?.find((review) => review.id === idInPath)
    : isMobile
      ? undefined
      : reviews?.[0];
  useEffect(() => setFirst(current?.id), [current?.id]);

  const openReview = (event: MouseEvent, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (id === current?.id) return;
    if (hasUnfinishedComment() && !window.confirm('Leave without finishing your comment?')) return;
    open(id);
  };

  return (
    <PageStateProvider value={pageState}>
      <div className="flex h-screen">
        {reviews && !(isMobile && idInPath) && (
          <ReviewList
            reviews={reviews}
            currentId={current?.id}
            isMobile={isMobile}
            onOpen={openReview}
          />
        )}
        {current ? (
          <ReviewPane key={`${current.id}:${current.startedAt}`} id={current.id} />
        ) : (
          reviews && (
            <>
              <SavedAppearance />
              {(!isMobile || idInPath || reviews.length === 0) && (
                <NoReview hasEnded={idInPath !== undefined} />
              )}
            </>
          )
        )}
      </div>
    </PageStateProvider>
  );
}

function SavedAppearance() {
  useSharedAppearance();
  return null;
}

function ReviewPane({ id }: { id: string }) {
  const [queryClient] = useState(createQueryClient);
  const address = reviewPath(id);
  useEffect(
    () => () => {
      document.title = 'reins';
    },
    [],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <ReviewAddressContext.Provider value={address}>
        <HotkeysProvider initiallyActiveScopes={['navigation']}>
          <div className="min-w-0 flex-1">
            <App />
          </div>
        </HotkeysProvider>
      </ReviewAddressContext.Provider>
    </QueryClientProvider>
  );
}

type ReviewListProps = {
  reviews: ReviewSummary[];
  currentId: string | undefined;
  isMobile: boolean;
  onOpen: (event: MouseEvent, id: string) => void;
};

function ReviewList({ reviews, currentId, isMobile, onOpen }: ReviewListProps) {
  const [isFolded, setIsFolded] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const isCollapsed = isFolded && !isMobile;
  const toggleLabel = isCollapsed ? 'Expand the list' : 'Collapse the list';
  const ToggleIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;

  const toggle = () => {
    localStorage.setItem(COLLAPSED_KEY, isFolded ? '' : '1');
    setIsFolded(!isFolded);
  };

  return (
    <aside
      aria-label="Reviews"
      className={`h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out motion-reduce:transition-none ${isMobile ? 'w-full' : isCollapsed ? 'w-13' : 'w-[300px]'}`}
    >
      <div className="h-full border-r border-github-border bg-github-bg-secondary max-md:border-0">
        <div
          className={`flex h-full flex-col ${isMobile ? 'w-full' : isCollapsed ? 'w-[calc(var(--spacing)*13-1px)]' : 'w-[299px]'}`}
        >
          <header
            className={`flex h-11 shrink-0 items-center gap-2 border-b border-github-border ${isCollapsed ? 'justify-center' : 'pr-2 pl-4'}`}
          >
            {!isCollapsed && (
              <>
                <Logo />
                <span className="text-sm font-semibold">Reviews</span>
                {reviews.length > 0 && (
                  <span className="rounded-full bg-github-bg-tertiary px-2 text-xs text-github-text-secondary">
                    {reviews.length}
                  </span>
                )}
              </>
            )}
            {!isMobile && (
              <button
                type="button"
                aria-label={toggleLabel}
                title={toggleLabel}
                onClick={toggle}
                className={`rounded-md p-1.5 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary ${isCollapsed ? '' : 'ml-auto'}`}
              >
                <ToggleIcon size={16} />
              </button>
            )}
          </header>
          <nav
            key={isCollapsed ? 'collapsed' : 'expanded'}
            className="flex-1 overflow-y-auto transition-opacity duration-300 motion-reduce:transition-none starting:opacity-0"
          >
            {reviews.map((review) => (
              <ReviewCard
                key={review.id}
                review={review}
                href={reviewPath(review.id)}
                isCurrent={review.id === currentId}
                isCollapsed={isCollapsed}
                onOpen={(event) => onOpen(event, review.id)}
              />
            ))}
          </nav>
        </div>
      </div>
    </aside>
  );
}

function NoReview({ hasEnded }: { hasEnded: boolean }) {
  return (
    <main className="flex h-full flex-1 flex-col items-center justify-center gap-1.5 p-4 text-center text-sm text-github-text-secondary max-md:absolute max-md:inset-x-0 max-md:top-11">
      <strong className="text-base text-github-text-primary">
        {hasEnded ? 'This review is closed' : 'No reviews open'}
      </strong>
      <span>
        {hasEnded ? (
          'Its comments are saved. Open the same diff again to carry on.'
        ) : (
          <>
            Each review you start with{' '}
            <code className="rounded border border-github-border bg-github-bg-secondary px-1.5 py-0.5 text-xs">
              reins
            </code>{' '}
            shows up here.
          </>
        )}
      </span>
      {hasEnded && (
        <a href="/" className="text-github-accent hover:underline">
          See open reviews
        </a>
      )}
    </main>
  );
}
