import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommentThread, DiffFile } from '../../types/diff';
import { WordHighlightProvider } from '../contexts/WordHighlightContext';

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
  wholeChange: {
    files: [file('src/a.ts'), file('src/b.ts')],
    renderedFiles: new Set(['src/a.ts', 'src/b.ts']),
    registerFile: vi.fn(),
    chunksOf: ({ chunks }) =>
      chunks.map((chunk, index) => ({
        ...chunk,
        originalIndices: [index],
        hiddenLinesBefore: 4,
        hiddenLinesAfter: 0,
      })),
    collapsedFiles: new Set(),
    onToggleCollapsed: vi.fn(),
    onExpand: vi.fn(),
  },
  scrollRef: { current: null },
  onOpenFile: vi.fn(),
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
  onLineComment: vi.fn(async () => 'new'),
  onWholeComment: vi.fn(async () => {}),
  onReply: vi.fn(async () => {}),
  onRemoveMessage: vi.fn(),
  onSend: vi.fn(async () => {}),
  looks: [],
  onOpenLook: vi.fn(),
  look: null,
  commitVersion: '1',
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

  it('shows every file in one scroll, to mark viewed or fold away', () => {
    const value = show({ viewedFiles: new Set(['src/b.ts']) });
    const [viewedA, viewedB] = screen.getAllByRole('button', { name: 'Viewed' });
    expect(viewedB).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(viewedA!);
    expect(value.onToggleViewed).toHaveBeenCalledWith('src/a.ts');
    fireEvent.click(screen.getByRole('button', { name: /a\.ts/ }));
    expect(value.wholeChange.onToggleCollapsed).toHaveBeenCalledWith('src/a.ts');
    fireEvent.click(screen.getAllByRole('button', { name: 'Show more lines' })[1]!);
    expect(value.wholeChange.onExpand).toHaveBeenCalledWith(value.wholeChange.files[1], 0);
  });

  it('comments on a line of the file it is in', () => {
    const value = show();
    fireEvent.click(screen.getAllByText(/const/)[1]!);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'why?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(value.onLineComment).toHaveBeenCalledWith(
      'src/b.ts',
      expect.any(Number),
      'why?',
      expect.any(String),
      'new',
    );
  });

  const round1 = {
    threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')],
    rounds: [{ n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' }],
    round: 1,
    viewedFiles: new Set(['src/a.ts', 'src/b.ts']),
  };

  it('goes through a round: what you asked, what else changed, then its end', () => {
    show({ ...round1, alsoChanged: [{ path: 'src/b.ts', chunks: [] }] });
    expect(screen.getByText('rename this')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    expect(screen.getByText('Also changed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Round 1 reviewed' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Looks right' })).toBeInTheDocument();
  });

  it('keeps the whole change apart from its rounds', () => {
    const value = show({ ...round1, round: null });
    expect(screen.queryByText('You asked')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open round 1' }));
    expect(value.onRound).toHaveBeenCalledWith(1);
  });

  it('brings up what an earlier round left open before you finish', () => {
    const sentAgain = {
      ...thread('u', 'and this', '2026-01-04T00:00:00Z'),
      file: 'src/b.ts',
    };
    const value = show({
      ...round1,
      threads: [...round1.threads, sentAgain],
      rounds: [
        ...round1.rounds,
        { n: 2, sentAt: '2026-01-05T00:00:00Z', doneAt: '2026-01-06T00:00:00Z' },
      ],
      round: 2,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    fireEvent.click(screen.getByRole('button', { name: /Still open in round 1/ }));
    expect(value.onRound).toHaveBeenCalledWith(1);
  });

  it('follows up on the ask on screen, and stays on it', () => {
    const value = show(round1);
    fireEvent.click(screen.getByRole('button', { name: 'Follow up' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'not that name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(value.onReply).toHaveBeenCalledWith('t', 'not that name');
    expect(screen.getByText('rename this')).toBeInTheDocument();
  });

  const note: CommentThread = {
    ...thread('g', 'The gist of it', '2026-01-01T00:00:00Z'),
    file: 'general',
    messages: [
      {
        id: 'g-m',
        body: 'The gist of it',
        author: 'Agent',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  };

  it('shows what the agent says about the whole change above the files, to reply to', () => {
    const value = show({ threads: [note] });
    expect(screen.getByText('The gist of it')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'go on' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(value.onReply).toHaveBeenCalledWith('g', 'go on');
  });

  it('goes through what the agent started in a round, to reply to or pass', () => {
    const value = show({ ...round1, threads: [note] });
    expect(screen.getByRole('heading', { name: 'From the agent' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'go on' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(value.onReply).toHaveBeenCalledWith('g', 'go on');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Round 1 reviewed' })).toBeInTheDocument();
  });

  it('deletes a comment on a line, after asking', () => {
    const { onRemoveMessage } = show({
      threads: [thread('t1', 'Rename this', '2026-01-01T00:00:00Z')],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete comment' }));
    expect(onRemoveMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onRemoveMessage).toHaveBeenCalledWith('t1', 't1-m');
  });

  it('shows what you wrote before it goes, to remove or send', () => {
    const value = show({ threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')] });
    fireEvent.click(screen.getByRole('button', { name: 'Send 1' }));
    expect(screen.getByRole('heading', { name: 'Ready to send' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove this comment' }));
    expect(value.onRemoveMessage).toHaveBeenCalledWith('t', 't-m');
    fireEvent.click(screen.getByRole('button', { name: 'Send 1 comment' }));
    expect(value.onSend).toHaveBeenCalled();
  });

  it('offers to commit a change you had nothing to say about', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        request: null,
        repo: { branch: 'main', isDirty: true, canPush: false, isPushed: false },
      }),
    } as Response);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Commit' }));
    // The whole change stays behind it, hidden by CSS, with the button that led here.
    expect(screen.getAllByRole('button', { name: 'Commit' })).toHaveLength(2);
  });

  it("offers no commit on someone else's branch", async () => {
    const json = vi.fn(async () => ({ request: null, repo: null }));
    vi.mocked(global.fetch).mockResolvedValue({ ok: true, json } as unknown as Response);
    show();
    await waitFor(() => expect(json).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Commit' })).not.toBeInTheDocument();
  });

  it('jumps to a file from the list', () => {
    const value = show();
    fireEvent.click(screen.getByRole('button', { name: 'All steps' }));
    const list = within(screen.getByRole('dialog'));
    fireEvent.click(list.getByRole('button', { name: /b\.ts/ }));
    expect(value.onOpenFile).toHaveBeenCalledWith('src/b.ts');
  });

  it("goes back with the browser's own back", () => {
    show({ threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')] });
    fireEvent.click(screen.getByRole('button', { name: 'Send 1' }));
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('button', { name: 'Send 1' })).toBeInTheDocument();
  });
});
