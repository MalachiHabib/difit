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
  it('narrows the list to one category and one tag, and clears a filter on a second click', () => {
    render(
      <ConversationsPanel
        threads={[
          { ...thread('simpler', ['Claude']), category: 'problem', tags: ['simpler', 'high'] },
          { ...thread('standard', ['Claude']), category: 'problem', tags: ['standard'] },
          { ...thread('strength', ['Claude']), category: 'good' },
        ]}
        onSelect={() => {}}
        onClose={() => {}}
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

  it('filters the General box and shows how many threads the filter leaves', () => {
    render(
      <ConversationsPanel
        threads={[
          { ...thread('question', ['Claude']), file: 'general', line: 1, tags: ['question'] },
          { ...thread('risk', ['Claude']), file: 'general', line: 1, tags: ['risk'] },
        ]}
        onSelect={() => {}}
        onClose={() => {}}
        comments={{
          threadsByFile: new Map(),
          onAddComment: vi.fn(),
          onRemoveThread: vi.fn(),
          onReplyToThread: vi.fn(),
          onRemoveMessage: vi.fn(),
          onUpdateMessage: vi.fn(),
        }}
      />,
    );
    const general = within(screen.getByRole('region', { name: 'General' }));

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Filter conversations' })).getByRole('button', {
        name: /risk/,
      }),
    );

    expect(general.getByText('risk message 0')).toBeInTheDocument();
    expect(general.queryByText('question message 0')).not.toBeInTheDocument();
    expect(screen.getByText('(1 of 2)')).toBeInTheDocument();
  });

  it('shows no filters when no thread has a category or tag', () => {
    render(
      <ConversationsPanel
        threads={[thread('plain', ['Claude'])]}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.queryByRole('group', { name: 'Filter conversations' })).not.toBeInTheDocument();
  });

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

  it('adds a general comment from the General box', async () => {
    const onAddComment = vi.fn(() => Promise.resolve());
    render(
      <ConversationsPanel
        threads={[{ ...thread('overall', ['User']), file: 'general', line: 1 }]}
        onSelect={() => {}}
        onClose={() => {}}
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

    const general = within(screen.getByRole('region', { name: 'General' }));
    expect(general.getByText('overall message 0')).toBeInTheDocument();
    expect(general.getByRole('button', { name: 'Add' })).toBeDisabled();

    fireEvent.change(general.getByLabelText('General comment'), {
      target: { value: '  Split this PR.  ' },
    });
    fireEvent.click(general.getByRole('button', { name: 'Add' }));

    expect(onAddComment).toHaveBeenCalledWith('general', 1, 'Split this PR.', undefined, 'new');
    await vi.waitFor(() => expect(general.getByLabelText('General comment')).toHaveValue(''));
  });
});
