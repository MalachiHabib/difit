import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ReviewBanner } from './ReviewBanner';

describe('ReviewBanner', () => {
  it('shows the repository, branch, title and description', () => {
    render(
      <ReviewBanner
        repoName="petclinic"
        branch="steer/cancel-visit"
        title="Cancel a visit"
        description="Owners can cancel a scheduled visit"
      />,
    );

    const banner = screen.getByRole('banner', { name: 'Review' });
    expect(banner).toHaveTextContent('petclinic/steer/cancel-visit');
    expect(banner).toHaveTextContent('Cancel a visit');
    expect(banner).toHaveTextContent('Owners can cancel a scheduled visit');
  });

  it('gives different branches different colours', () => {
    const { rerender } = render(<ReviewBanner repoName="r" branch="a" />);
    const first = screen.getByRole('banner').style.borderLeft;
    rerender(<ReviewBanner repoName="r" branch="peer/vet-availability" />);
    expect(screen.getByRole('banner').style.borderLeft).not.toBe(first);
  });

  it('shows nothing without a branch or title', () => {
    const { container } = render(<ReviewBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the agent working, with how long for', () => {
    render(
      <ReviewBanner branch="b" agentState="working" workingSince={new Date().toISOString()} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/^Working · \d+s$/);
  });

  it('shows the agent waiting, naming it only in the tooltip', () => {
    render(<ReviewBanner branch="b" agentState="listening" agentName="pi" />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Waiting$/);
    expect(screen.getByRole('status')).toHaveAttribute('title', 'pi is waiting for your next send');
  });

  it('shows when the agent was last seen while it is away', () => {
    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    render(
      <ReviewBanner branch="b" agentState="away" agentName="pi" agentLastSeen={oneMinuteAgo} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/^Away$/);
    expect(screen.getByRole('status').getAttribute('title')).toMatch(/^pi last seen 1m ago/);
  });

  it('shows no active agent when it has never called difit', () => {
    render(<ReviewBanner branch="b" agentState="away" />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Away$/);
  });
});
