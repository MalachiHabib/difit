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
  onLineComment: vi.fn(),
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

  it('starts with what came back on your comments, then what else changed, then files', () => {
    const value = show({
      threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')],
      rounds: [{ n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' }],
      round: 1,
      alsoChanged: [{ path: 'src/a.ts', chunks: [] }],
      viewedFiles: new Set(['src/a.ts']),
    });
    expect(screen.getByText('rename this')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Also changed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'b.ts' })).toBeInTheDocument();
    expect(value.onToggleViewed).not.toHaveBeenCalled();
  });

  it('does not show what a round changed in a file you just read whole', () => {
    const round = {
      rounds: [{ n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' }],
      round: 1,
      alsoChanged: [{ path: 'src/a.ts', chunks: [] }],
    };
    show(round);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    cleanup();
    show({ ...round, viewedFiles: new Set(['src/a.ts', 'src/b.ts']) });
    expect(screen.getByRole('heading', { name: 'All looked at' })).toBeInTheDocument();
  });

  it('answers the ask on screen, and stays on it', () => {
    const value = show({
      threads: [thread('t', 'rename this', '2026-01-01T00:00:00Z')],
      rounds: [{ n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' }],
      round: 1,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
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
