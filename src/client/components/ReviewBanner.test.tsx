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
});
