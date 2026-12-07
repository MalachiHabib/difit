import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { isPlanWidget, numberPlanBlocks, PlanModal } from './PlanModal';
import type { WidgetComments } from './ReviewOverview';

const plans = [
  { type: 'html', title: 'Profile changes', source: '<p>first page</p>' },
  { type: 'html', source: '<p>second page</p>' },
];

describe('PlanModal', () => {
  it('shows the first plan in a sandboxed frame and switches tabs', () => {
    render(<PlanModal plans={plans} onClose={vi.fn()} />);

    const frame = screen.getByTitle('Profile changes');
    expect(frame).toHaveAttribute('srcdoc', '<p>first page</p>');
    expect(frame).toHaveAttribute(
      'sandbox',
      'allow-same-origin allow-popups allow-popups-to-escape-sandbox',
    );
    expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts');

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

  it('numbers top-level blocks in document order', () => {
    const doc = new DOMParser().parseFromString(
      '<h1>Title</h1><ul><li><p>nested</p></li></ul><table><tr><td>row</td></tr></table><div>skip</div><pre>code</pre>',
      'text/html',
    );

    const blocks = numberPlanBlocks(doc);

    expect(blocks.map((block) => [block.tagName, block.dataset.difitBlock])).toEqual([
      ['H1', '1'],
      ['LI', '2'],
      ['TR', '3'],
      ['PRE', '4'],
    ]);
  });

  it('adds a plan thread for the block whose + was pressed', async () => {
    const onAddComment = vi.fn(() => Promise.resolve());
    const comments: WidgetComments = {
      threadsByFile: new Map(),
      onAddComment,
      onRemoveThread: vi.fn(),
      onReplyToThread: vi.fn(),
      onRemoveMessage: vi.fn(),
      onUpdateMessage: vi.fn(),
    };
    render(<PlanModal plans={plans.slice(0, 1)} comments={comments} onClose={vi.fn()} />);
    const frame = screen.getByTitle<HTMLIFrameElement>('Profile changes');
    const doc = frame.contentDocument!;
    doc.body.innerHTML = '<h1>Heading</h1><p>  The second block.  </p>';
    fireEvent.load(frame);

    fireEvent.mouseOver(doc.querySelector('p')!);
    fireEvent.click(doc.querySelector('.difit-add')!);
    fireEvent.change(await screen.findByPlaceholderText('Leave a comment...'), {
      target: { value: 'Why this?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await vi.waitFor(() =>
      expect(onAddComment).toHaveBeenCalledWith(
        'plan:Profile changes',
        2,
        'Why this?',
        'The second block.',
        'new',
      ),
    );
  });

  it('treats only html widgets as plans', () => {
    expect(isPlanWidget({ type: 'html', source: 'x' })).toBe(true);
    expect(isPlanWidget({ type: 'mermaid', source: 'x' })).toBe(false);
  });
  it('shows the actions it is given in the header', () => {
    render(
      <PlanModal
        plans={plans.slice(0, 1)}
        onClose={vi.fn()}
        actions={<button>Send to agent</button>}
      />,
    );

    expect(screen.getByRole('button', { name: 'Send to agent' })).toBeInTheDocument();
  });
});
