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
  it('lists threads in order and jumps to one on click', () => {
    const onSelect = vi.fn();
    const answered = thread('answered', ['Claude', 'User']);
    render(
      <ConversationsPanel
        isOpen
        threads={[thread('question', ['Claude']), answered]}
        onSelect={onSelect}
      />,
    );

    expect(screen.getByText('src/question.ts:3')).toBeInTheDocument();
    expect(screen.getByText('answered message 1')).toBeInTheDocument();
    expect(screen.queryByText(/your turn|needs you|waiting on/i)).toBeNull();

    fireEvent.click(screen.getByText('src/answered.ts:3'));
    expect(onSelect).toHaveBeenCalledWith(answered);
  });

  it('widens when its left edge is dragged left, within limits, and remembers the width', () => {
    window.localStorage.removeItem('difit.conversationsWidth');
    render(<ConversationsPanel isOpen threads={[]} onSelect={() => {}} />);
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

  it('shows general comments as a chat and replies to the latest one', async () => {
    const onReplyToThread = vi.fn(() => Promise.resolve());
    render(
      <ConversationsPanel
        isOpen
        threads={[{ ...thread('overall', ['User', 'Claude']), file: 'general', line: 1 }]}
        onSelect={() => {}}
        comments={{
          threadsByFile: new Map(),
          onAddComment: vi.fn(),
          onRemoveThread: vi.fn(),
          onReplyToThread,
          onRemoveMessage: vi.fn(),
          onUpdateMessage: vi.fn(),
        }}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    const chat = within(screen.getByRole('region', { name: 'Chat' }));
    expect(chat.getByText('overall message 0')).toBeInTheDocument();
    expect(chat.getByText('overall message 1')).toBeInTheDocument();

    fireEvent.change(chat.getByLabelText('Chat message'), {
      target: { value: ' Split this PR. ' },
    });
    fireEvent.keyDown(chat.getByLabelText('Chat message'), { key: 'Enter' });

    expect(onReplyToThread).toHaveBeenCalledWith('overall', 'Split this PR.');
    await vi.waitFor(() => expect(chat.getByLabelText('Chat message')).toHaveValue(''));
  });

  it('starts a general thread when there is none', () => {
    const onAddComment = vi.fn(() => Promise.resolve());
    render(
      <ConversationsPanel
        isOpen
        threads={[]}
        onSelect={() => {}}
        comments={{
          threadsByFile: new Map(),
          onAddComment,
          onRemoveThread: vi.fn(),
          onReplyToThread: vi.fn(),
          onRemoveMessage: vi.fn(),
          onUpdateMessage: vi.fn(),
        }}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    fireEvent.change(screen.getByLabelText('Chat message'), { target: { value: 'Looks good' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(onAddComment).toHaveBeenCalledWith('general', 1, 'Looks good', undefined, 'new');
  });
});
