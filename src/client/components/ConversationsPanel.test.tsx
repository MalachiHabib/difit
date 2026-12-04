import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CommentThread } from '../../types/diff';

import { ConversationsPanel } from './ConversationsPanel';

const thread = (id: string, authors: (string | undefined)[]): CommentThread => ({
  id,
  file: `src/${id}.ts`,
  line: 3,
  createdAt: '2026-12-04T00:00:00Z',
  updatedAt: '2026-12-04T00:00:00Z',
  messages: authors.map((author, index) => ({
    id: `${id}-${index}`,
    body: `${id} message ${index}`,
    author,
    createdAt: '2026-12-04T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
  })),
});

describe('ConversationsPanel', () => {
  it('splits threads by whose turn it is and jumps to one on click', () => {
    const onSelect = vi.fn();
    const answered = thread('answered', ['Claude', 'User']);
    render(
      <ConversationsPanel
        threads={[
          thread('question', ['Claude']),
          answered,
          thread('followUp', ['Claude', 'User', 'Claude']),
        ]}
        onSelect={onSelect}
        onClose={() => {}}
      />,
    );

    const yours = within(screen.getByRole('region', { name: 'Your turn' }));
    const agents = within(screen.getByRole('region', { name: 'Waiting on agent' }));
    expect(yours.getByText('src/question.ts:3')).toBeInTheDocument();
    expect(yours.getByText('src/followUp.ts:3')).toBeInTheDocument();
    expect(agents.getByText('src/answered.ts:3')).toBeInTheDocument();
    expect(agents.getByText('answered message 1')).toBeInTheDocument();

    fireEvent.click(agents.getByText('src/answered.ts:3'));
    expect(onSelect).toHaveBeenCalledWith(answered);
  });

  it('widens when its left edge is dragged left, within limits, and remembers the width', () => {
    window.localStorage.removeItem('difit.conversationsWidth');
    render(<ConversationsPanel threads={[]} onSelect={() => {}} onClose={() => {}} />);
    const panel = screen.getByRole('complementary', { name: 'Conversations' });
    const handle = screen.getByRole('separator', { name: 'Resize conversations' });
    expect(panel.style.width).toBe('320px');

    fireEvent.mouseDown(handle, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 900 });
    expect(panel.style.width).toBe('420px');
    fireEvent.mouseMove(document, { clientX: 0 });
    expect(panel.style.width).toBe('640px');
    fireEvent.mouseUp(document);
    expect(window.localStorage.getItem('difit.conversationsWidth')).toBe('640');
  });
});
