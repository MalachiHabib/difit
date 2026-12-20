import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommentThread, DiffFile } from '../../types/diff';
import { WordHighlightProvider } from '../contexts/WordHighlightContext';
import type { Round } from '../hooks/useRounds';

import { MobileReview } from './MobileReview';
import type { MobileReviewProps } from './types';

const file = (path: string): DiffFile => ({
  path,
  status: 'modified',
  additions: 2,
  deletions: 1,
  chunks: [
    {
      header: '@@ -1,2 +1,3 @@',
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 3,
      lines: [{ type: 'add', content: 'const a = 1;', newLineNumber: 1 }],
    },
  ],
});

const thread = (id: string, body: string, at: string): CommentThread => ({
  id,
  file: 'src/a.ts',
  line: 1,
  createdAt: at,
  updatedAt: at,
  messages: [{ id: `${id}-m`, body, author: 'User', createdAt: at, updatedAt: at }],
});

const props = (overrides: Partial<MobileReviewProps> = {}): MobileReviewProps => ({
  title: 'My change',
  files: [file('src/a.ts'), file('src/b.ts')],
  viewedFiles: new Set(),
  onToggleViewed: vi.fn(),
  threads: [],
  rounds: [],
  histories: {},
  diagramSource: undefined,
  alsoChanged: null,
  round: null,
  onRound: vi.fn(),
  reviewKey: 'review-test',
  onLineComment: vi.fn(),
  onWholeComment: vi.fn(),
  onReply: vi.fn(async () => {}),
  onRemoveMessage: vi.fn(),
  onSend: vi.fn(async () => {}),
  looks: [],
  onOpenLook: vi.fn(),
  look: null,
  commitVersion: '1',
  onFullView: vi.fn(),
  ...overrides,
});

const show = (overrides: Partial<MobileReviewProps> = {}) => {
  const value = props(overrides);
  render(
    <WordHighlightProvider>
      <MobileReview {...value} />
    </WordHighlightProvider>,
  );
  return value;
};

describe('MobileReview', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.mocked(global.fetch).mockResolvedValue({ ok: false } as Response);
  });

  it('lists the files and how many are left', () => {
    show({ viewedFiles: new Set(['src/a.ts']) });
    expect(screen.getByText('1 file to go')).toBeInTheDocument();
    expect(screen.getByText('a.ts')).toBeInTheDocument();
    expect(screen.getByText('b.ts')).toBeInTheDocument();
  });

  it('shows what is waiting to go, removes one, and sends', () => {
    const value = show({
      threads: [thread('t1', 'rename this', '2026-01-01T00:00:00Z')],
    });
    fireEvent.click(screen.getByRole('button', { name: /Send 1 comment/ }));
    expect(screen.getByText('rename this')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove this comment' }));
    expect(value.onRemoveMessage).toHaveBeenCalledWith('t1', 't1-m');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(value.onSend).toHaveBeenCalled();
  });

  it('shows a ready round as a block and opens it', () => {
    const rounds: Round[] = [
      { n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' },
    ];
    const value = show({
      rounds,
      threads: [thread('t1', 'rename this', '2026-01-01T00:00:00Z')],
    });
    expect(screen.getByText('Round 1 is ready')).toBeInTheDocument();
    expect(screen.getByText('1 to check')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Round 1 is ready'));
    expect(value.onRound).toHaveBeenCalledWith(1);
  });

  it('adds a comment on all of it', () => {
    const value = show();
    fireEvent.click(screen.getByRole('button', { name: /Comment on all of it/ }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'split this up' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(value.onWholeComment).toHaveBeenCalledWith('split this up');
  });

  it('goes back from a file to home with the browser back', () => {
    show();
    fireEvent.click(screen.getByText('a.ts'));
    expect(screen.queryByText('2 files to go')).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByText('2 files to go')).toBeInTheDocument();
  });
});
