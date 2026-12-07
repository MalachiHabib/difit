import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { isPlanWidget, PlanModal } from './PlanModal';

const plans = [
  { type: 'html', title: 'Profile changes', source: '<p>first page</p>' },
  { type: 'html', source: '<p>second page</p>' },
];

describe('PlanModal', () => {
  it('shows the first plan in a sandboxed frame and switches tabs', () => {
    render(<PlanModal plans={plans} onClose={vi.fn()} />);

    const frame = screen.getByTitle('Profile changes');
    expect(frame).toHaveAttribute('srcdoc', '<p>first page</p>');
    expect(frame).toHaveAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');

    fireEvent.click(screen.getByRole('tab', { name: 'Plan 2' }));
    expect(screen.getByTitle('Plan 2')).toHaveAttribute('srcdoc', '<p>second page</p>');
  });

  it('closes on Escape, the close button and a click outside the page', () => {
    const onClose = vi.fn();
    render(<PlanModal plans={plans.slice(0, 1)} onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close plan' }));
    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('treats only html widgets as plans', () => {
    expect(isPlanWidget({ type: 'html', source: 'x' })).toBe(true);
    expect(isPlanWidget({ type: 'mermaid', source: 'x' })).toBe(false);
  });
});
