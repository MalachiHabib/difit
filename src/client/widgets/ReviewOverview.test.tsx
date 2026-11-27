import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ReviewOverview } from './ReviewOverview';

describe('ReviewOverview', () => {
  it('shows widget titles, falls back to source for unknown types, and collapses', () => {
    render(<ReviewOverview widgets={[{ type: 'nope', title: 'Context map', source: 'A -> B' }]} />);

    expect(screen.getByText('Context map')).toBeInTheDocument();
    expect(screen.getByText('Unknown widget type "nope".')).toBeInTheDocument();
    expect(screen.getByText('A -> B')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    expect(screen.queryByText('Context map')).not.toBeInTheDocument();
  });
});
