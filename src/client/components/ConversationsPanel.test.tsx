import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CommentThread } from '../../types/diff';

import { CommentStyleProvider } from '../contexts/CommentStyleContext';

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
  it('narrows the list to one category and one tag, and clears a filter on a second click', () => {
    render(
      <ConversationsPanel
        isOpen
        threads={[
          { ...thread('simpler', ['Claude']), category: 'problem', tags: ['simpler', 'high'] },
          { ...thread('standard', ['Claude']), category: 'problem', tags: ['standard'] },
          { ...thread('strength', ['Claude']), category: 'good' },
        ]}
        onSelect={() => {}}
      />,
    );
    const filters = within(screen.getByRole('group', { name: 'Filter conversations' }));
    const yours = within(screen.getByRole('region', { name: 'Your turn' }));

    fireEvent.click(filters.getByRole('button', { name: /Problem/ }));
    expect(yours.queryByText('src/strength.ts:3')).not.toBeInTheDocument();
    expect(yours.getByText('src/standard.ts:3')).toBeInTheDocument();

    fireEvent.click(filters.getByRole('button', { name: /simpler/ }));
    expect(yours.queryByText('src/standard.ts:3')).not.toBeInTheDocument();
    expect(yours.getByText('src/simpler.ts:3')).toBeInTheDocument();

    fireEvent.click(filters.getByRole('button', { name: /Problem/ }));
    fireEvent.click(filters.getByRole('button', { name: /simpler/ }));
    expect(yours.getByText('src/strength.ts:3')).toBeInTheDocument();
  });

  it('shows no filters when no thread has a category or tag', () => {
    render(
      <ConversationsPanel isOpen threads={[thread('plain', ['Claude'])]} onSelect={() => {}} />,
    );

    expect(screen.queryByRole('group', { name: 'Filter conversations' })).not.toBeInTheDocument();
  });

  it('splits threads by whose turn it is and jumps to one on click', () => {
    const onSelect = vi.fn();
    const answered = thread('answered', ['Claude', 'User']);
    render(
      <ConversationsPanel
        isOpen
        threads={[
          thread('question', ['Claude']),
          answered,
          thread('followUp', ['Claude', 'User', 'Claude']),
        ]}
        onSelect={onSelect}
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

  it('puts threads added since the last send in their own group', () => {
    const fresh = {
      ...thread('fresh', ['Claude']),
      isNew: true,
      newMessageIds: ['fresh-0'],
    };
    render(
      <ConversationsPanel
        isOpen
        threads={[fresh, thread('older', ['Claude'])]}
        onSelect={() => {}}
      />,
    );

    const freshGroup = within(screen.getByRole('region', { name: 'New since your last send' }));
    const yours = within(screen.getByRole('region', { name: 'Your turn' }));
    expect(freshGroup.getByText('src/fresh.ts:3')).toBeInTheDocument();
    expect(yours.queryByText('src/fresh.ts:3')).not.toBeInTheDocument();
    expect(yours.getByText('src/older.ts:3')).toBeInTheDocument();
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

  it('greys out the options and sends your own answer from the row', () => {
    const onReplyToThread = vi.fn(() => Promise.resolve());
    const onUpdateMessage = vi.fn();
    const question: CommentThread = {
      ...thread('ask', ['Claude', 'User']),
      messages: [
        { ...thread('ask', ['Claude']).messages[0]!, body: 'Which?\n\n- (a) one\n- (b) two' },
        { ...thread('ask', ['User']).messages[0]!, id: 'ask-1', author: 'User', body: 'a' },
      ],
      isUnsent: true,
    };
    render(
      <CommentStyleProvider value="decisions">
        <ConversationsPanel
          isOpen
          threads={[question]}
          onSelect={() => {}}
          comments={{
            threadsByFile: new Map(),
            onAddComment: vi.fn(),
            onRemoveThread: vi.fn(),
            onReplyToThread,
            onRemoveMessage: vi.fn(),
            onUpdateMessage,
          }}
        />
      </CommentStyleProvider>,
    );

    expect(screen.getByRole('button', { name: '(a) one' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Something else...' }));
    expect(screen.getByRole('button', { name: '(a) one' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    fireEvent.change(screen.getByLabelText('Your own answer'), { target: { value: 'c, both' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));

    expect(onUpdateMessage).toHaveBeenCalledWith('ask', 'ask-1', 'c, both');
    expect(onReplyToThread).not.toHaveBeenCalled();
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
