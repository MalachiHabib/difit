import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ReviewOverview } from './ReviewOverview';

const widgets = [
  { type: 'nope', title: 'Context map', source: 'A -> B' },
  { type: 'nope', source: 'C -> D' },
];

describe('ReviewOverview', () => {
  it('shows one tab per widget and switches between them', () => {
    render(<ReviewOverview widgets={widgets} files={[]} onOpenFile={vi.fn()} />);

    expect(screen.getByRole('tab', { name: 'Context map' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('A -> B')).toBeInTheDocument();
    expect(screen.getByText('Unknown widget type "nope".')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Diagram 2' }));
    expect(screen.getByText('C -> D')).toBeInTheDocument();
    expect(screen.queryByText('A -> B')).not.toBeInTheDocument();
  });

  it('collapses the body and opens a fullscreen dialog that Escape closes', () => {
    render(<ReviewOverview widgets={widgets} files={[]} onOpenFile={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    expect(screen.queryByText('A -> B')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open diagram fullscreen' }));
    expect(screen.getByRole('dialog', { name: 'Context map' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
