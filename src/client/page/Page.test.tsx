import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReviewSummary } from '../../types/reviews';
import { useReviewUrl } from '../contexts/ReviewUrlContext';
import { useViewport } from '../hooks/useViewport';
import { resetClientSettingsForTests } from '../services/userSettings';

import { Page } from './Page';

const mounted = vi.fn();

// The review itself has its own tests; here only which one shows matters.
vi.mock('../App', () => ({
  default: function FakeReview() {
    const reviewUrl = useReviewUrl();
    useEffect(() => mounted(), []);
    return (
      <form data-empty="true" data-testid="review">
        {reviewUrl('/api/diff')}
      </form>
    );
  },
}));
vi.mock('../hooks/useViewport', () => ({ useViewport: vi.fn() }));

class FakeEventSource {
  static last: FakeEventSource;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  close = vi.fn();
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
}

const review = (id: string, startedAt = '2026-12-15T01:00:00.000Z'): ReviewSummary => ({
  id,
  startedAt,
  branch: `branch-${id}`,
  hue: 215,
  threads: 0,
  agent: 'listening',
});
const send = (event: object) =>
  act(() => FakeEventSource.last.onmessage?.({ data: JSON.stringify(event) }));
const showReviews = (...reviews: ReviewSummary[]) => send({ type: 'reviewsChanged', reviews });
const shown = () => screen.queryByTestId('review')?.textContent;

describe('Page', () => {
  beforeEach(() => {
    localStorage.clear();
    mounted.mockClear();
    resetClientSettingsForTests();
    vi.mocked(fetch).mockResolvedValue(new Response('{"client":{}}'));
    vi.mocked(useViewport).mockReturnValue({ isMobile: false, isDesktop: true });
    vi.stubGlobal('EventSource', FakeEventSource);
    window.matchMedia = vi.fn(
      () =>
        ({
          matches: false,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    window.history.replaceState(null, '', '/');
  });

  it('shows the first review, and another one when you pick it', async () => {
    render(<Page />);
    showReviews(review('a'), review('b'));
    expect(shown()).toBe('/r/a/api/diff');

    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));

    expect(shown()).toBe('/r/b/api/diff');
    expect(window.location.pathname).toBe('/r/b');
    expect(FakeEventSource.last.url).toBe('/api/events?review=b');
  });

  it('opens on the review in the address', () => {
    window.history.replaceState(null, '', '/r/b');
    render(<Page />);
    showReviews(review('a'), review('b'));

    expect(shown()).toBe('/r/b/api/diff');
  });

  it('keeps the review on screen while the list changes, and starts it again on a relaunch', () => {
    render(<Page />);
    showReviews(review('a'));
    showReviews({ ...review('a'), threads: 3 }, review('b'));
    expect(mounted).toHaveBeenCalledTimes(1);

    showReviews(review('a', '2026-12-15T02:00:00.000Z'));
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it('says when the review in the address is closed', () => {
    window.history.replaceState(null, '', '/r/a');
    render(<Page />);
    showReviews(review('b'));

    expect(screen.getByText('This review is closed')).toBeInTheDocument();
    expect(shown()).toBeUndefined();
  });

  it('asks before leaving a comment half written', async () => {
    const confirm = vi.fn(() => false);
    window.confirm = confirm;
    render(<Page />);
    showReviews(review('a'), review('b'));
    screen.getByTestId('review').setAttribute('data-empty', 'false');

    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));
    expect(shown()).toBe('/r/a/api/diff');

    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));
    expect(shown()).toBe('/r/b/api/diff');
  });

  it('shows the list or a review on a phone, never both', async () => {
    vi.mocked(useViewport).mockReturnValue({ isMobile: true, isDesktop: false });
    render(<Page />);
    showReviews(review('a'));
    expect(shown()).toBeUndefined();

    await userEvent.click(screen.getByRole('link', { name: /branch-a/ }));

    expect(shown()).toBe('/r/a/api/diff');
    expect(screen.queryByRole('complementary', { name: 'Reviews' })).toBeNull();
  });

  it('takes a new theme with no review open', () => {
    render(<Page />);
    showReviews();
    send({ type: 'appearanceChanged', appearance: { theme: 'dark' } });

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
