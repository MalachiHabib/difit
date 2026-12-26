import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PageState, ReviewSummary } from '../../types/reviews';
import { useReviewAddress } from './ReviewAddressContext';
import { useViewport } from '../shared/useViewport';
import { resetClientSettingsForTests } from '../settings/userSettings';

import { render } from '../api/testing';
import { Page } from './Page';

const mounted = vi.fn();

vi.mock('../App', () => ({
  default: function FakeReview() {
    const address = useReviewAddress();
    useEffect(() => mounted(), []);
    return (
      <form data-empty="true" data-testid="review">
        {address}
      </form>
    );
  },
}));
vi.mock('../shared/useViewport', () => ({ useViewport: vi.fn() }));

const review = (id: string, startedAt = '2026-12-15T01:00:00.000Z'): ReviewSummary => ({
  id,
  startedAt,
  branch: `branch-${id}`,
  hue: 215,
  threads: 0,
  agent: 'listening',
});
let state: PageState = { reviews: [] };
const answer = async (next: Partial<PageState>) => {
  state = { ...state, ...next };
  await act(() => vi.advanceTimersByTimeAsync(2000));
};
const showReviews = (...reviews: ReviewSummary[]) => answer({ reviews });
const shown = () => screen.queryByTestId('review')?.textContent;

describe('Page', () => {
  beforeEach(() => {
    localStorage.clear();
    mounted.mockClear();
    resetClientSettingsForTests();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state = { reviews: [] };
    vi.mocked(fetch).mockImplementation((url) =>
      Promise.resolve(Response.json(String(url).startsWith('/api/state') ? state : { client: {} })),
    );
    vi.mocked(useViewport).mockReturnValue({ isMobile: false });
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

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the first review, and another one when you pick it', async () => {
    render(<Page />);
    await showReviews(review('a'), review('b'));
    expect(shown()).toBe('/r/a');

    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));

    expect(shown()).toBe('/r/b');
    expect(window.location.pathname).toBe('/r/b');
    expect(vi.mocked(fetch).mock.lastCall?.[0]).toMatch(/^\/api\/state\?.*review=b$/);
  });

  it('says whether an agent is on each review', async () => {
    render(<Page />);
    await showReviews(review('a'), { ...review('b'), agent: 'away' });

    expect(screen.getByRole('link', { name: 'branch-a, Agent ready' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'branch-b, No agent' })).toBeInTheDocument();
  });

  it('opens on the review in the address', async () => {
    window.history.replaceState(null, '', '/r/b');
    render(<Page />);
    await showReviews(review('a'), review('b'));

    expect(shown()).toBe('/r/b');
  });

  it('keeps the review on screen while the list changes, and starts it again on a relaunch', async () => {
    render(<Page />);
    await showReviews(review('a'));
    await showReviews({ ...review('a'), threads: 3 }, review('b'));
    expect(mounted).toHaveBeenCalledTimes(1);

    await showReviews(review('a', '2026-12-15T02:00:00.000Z'));
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it('says when the review in the address is closed', async () => {
    window.history.replaceState(null, '', '/r/a');
    render(<Page />);
    await showReviews(review('b'));

    expect(screen.getByText('This review is closed')).toBeInTheDocument();
    expect(shown()).toBeUndefined();
  });

  it('asks before leaving a comment half written', async () => {
    const confirm = vi.fn(() => false);
    window.confirm = confirm;
    render(<Page />);
    await showReviews(review('a'), review('b'));
    screen.getByTestId('review').setAttribute('data-empty', 'false');

    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));
    expect(shown()).toBe('/r/a');

    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole('link', { name: /branch-b/ }));
    expect(shown()).toBe('/r/b');
  });

  it('shows the list or a review on a phone, never both', async () => {
    vi.mocked(useViewport).mockReturnValue({ isMobile: true });
    render(<Page />);
    await showReviews(review('a'));
    expect(shown()).toBeUndefined();

    await userEvent.click(screen.getByRole('link', { name: /branch-a/ }));

    expect(shown()).toBe('/r/a');
    expect(screen.queryByRole('complementary', { name: 'Reviews' })).toBeNull();
  });

  it('takes a new theme with no review open', async () => {
    render(<Page />);
    await answer({ appearance: { theme: 'dark' } });

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
