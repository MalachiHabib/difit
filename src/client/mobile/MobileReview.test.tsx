import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
  onLineComment: vi.fn(() => 'new'),
  onWholeComment: vi.fn(),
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

  const file1 = () => screen.getByRole('heading', { name: 'a.ts' });

  it('goes through the files with Next, and marks each one looked at', () => {
    const value = show();
    expect(file1()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(value.onToggleViewed).toHaveBeenCalledWith('src/a.ts');
    expect(screen.getByRole('heading', { name: 'b.ts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(file1()).toBeInTheDocument();
  });

  it('opens on the first file not looked at, and ends when there are none', () => {
    show({ viewedFiles: new Set(['src/a.ts']) });
    expect(screen.getByRole('heading', { name: 'b.ts' })).toBeInTheDocument();
    cleanup();
    show({ viewedFiles: new Set(['src/a.ts', 'src/b.ts']) });
    expect(screen.getByRole('heading', { name: 'All looked at' })).toBeInTheDocument();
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
    expect(screen.queryByText('rename this')).not.toBeInTheDocument();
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

  it('ends on what you wrote, to remove or send', () => {
    const value = show({
      threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')],
      viewedFiles: new Set(['src/a.ts', 'src/b.ts']),
    });
    expect(screen.getByRole('heading', { name: 'Ready to send' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove this comment' }));
    expect(value.onRemoveMessage).toHaveBeenCalledWith('t', 't-m');
    fireEvent.click(screen.getByRole('button', { name: 'Send 1 comment' }));
    expect(value.onSend).toHaveBeenCalled();
  });

  it('shows what changed before the tests of it', () => {
    show({ files: [file('src/a.test.ts'), file('src/b.ts')] });
    expect(screen.getByRole('heading', { name: 'b.ts' })).toBeInTheDocument();
  });

  it('offers to commit a change you had nothing to say about', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        request: null,
        repo: { branch: 'main', isDirty: true, canPush: false, isPushed: false },
      }),
    } as Response);
    show({ viewedFiles: new Set(['src/a.ts', 'src/b.ts']) });
    expect(await screen.findByRole('button', { name: 'Commit' })).toBeInTheDocument();
  });

  it('jumps to any step from the list', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'All steps' }));
    fireEvent.click(screen.getByRole('button', { name: /b\.ts/ }));
    expect(screen.getByRole('heading', { name: 'b.ts' })).toBeInTheDocument();
  });

  it("goes back a step with the browser's own back", () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(file1()).toBeInTheDocument();
  });
});
