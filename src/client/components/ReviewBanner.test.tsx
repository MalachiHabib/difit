import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ReviewBanner } from './ReviewBanner';

describe('ReviewBanner', () => {
  it('shows only the branch', () => {
    render(<ReviewBanner repoName="petclinic" branch="steer/cancel-visit" />);

    expect(screen.getByRole('banner', { name: 'Review' })).toHaveTextContent(
      /^steer\/cancel-visit$/,
    );
  });

  it('gives different branches different colours', () => {
    const { rerender } = render(<ReviewBanner repoName="r" branch="a" />);
    const first = screen.getByRole('banner').style.borderLeft;
    rerender(<ReviewBanner repoName="r" branch="peer/vet-availability" />);
    expect(screen.getByRole('banner').style.borderLeft).not.toBe(first);
  });

  it('shows nothing without a branch', () => {
    const { container } = render(<ReviewBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says nothing about what the agent is doing', () => {
    render(<ReviewBanner branch="b" />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
