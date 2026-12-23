import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { CommentThread, DiffChunk as DiffChunkData } from '../../../types/diff';
import { DEFAULT_DIFF_VIEW_MODE } from '../../utils/diffMode';
import { WordHighlightProvider } from '../../contexts/WordHighlightContext';
import { buildWholeFileChunk } from '../../utils/fileView';

import { DiffChunk } from './DiffChunk';
import { SideBySideDiffChunk } from './SideBySideDiffChunk';

const testChunk: DiffChunkData = {
  header: '@@ -10,3 +10,3 @@',
  oldStart: 10,
  oldLines: 2,
  newStart: 10,
  newLines: 3,
  lines: [
    {
      type: 'normal',
      content: 'const first = 1;',
      oldLineNumber: 10,
      newLineNumber: 10,
    },
    {
      type: 'normal',
      content: 'const second = 2;',
      oldLineNumber: 11,
      newLineNumber: 11,
    },
    {
      type: 'add',
      content: 'const third = 3;',
      newLineNumber: 12,
    },
  ],
};

const noop = () => {};
const asyncNoop = async () => {};
const renderWithProviders = (ui: ReactNode) =>
  render(<WordHighlightProvider>{ui}</WordHighlightProvider>);

describe('DiffChunk range comments', () => {
  it('opens a unified range comment with shift-click', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWithProviders(
      <DiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        mode="unified"
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
      />,
    );

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[0]!);
    fireEvent.click(rows[2]!, { shiftKey: true });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Please revisit this range' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        [10, 12],
        'Please revisit this range',
        ['const first = 1;', 'const second = 2;', 'const third = 3;'].join('\n'),
        'new',
      );
    });
  });

  it('opens a split-view range comment with shift-click on the same side', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWithProviders(
      <SideBySideDiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
      />,
    );

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[0]!.children[2]!);
    fireEvent.click(rows[2]!.children[2]!, { shiftKey: true });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Please revisit this range' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        [10, 12],
        'Please revisit this range',
        ['const first = 1;', 'const second = 2;', 'const third = 3;'].join('\n'),
        'new',
      );
    });
  });

  it('falls back to a single-line comment when shift-click has no anchor', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWithProviders(
      <DiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        mode={DEFAULT_DIFF_VIEW_MODE}
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
      />,
    );

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[2]!.children[2]!, { shiftKey: true });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Single line only' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(12, 'Single line only', 'const third = 3;', 'new');
    });
  });

  it('keeps a unified range when shift-clicking the comment button', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWithProviders(
      <DiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        mode="unified"
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
      />,
    );

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[0]!);
    fireEvent.mouseEnter(rows[2]!);
    const commentButton = screen.getByRole('button', { name: 'Add a comment' });
    fireEvent.mouseDown(commentButton, { shiftKey: true });
    fireEvent.click(commentButton, { shiftKey: true });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Please revisit this range' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        [10, 12],
        'Please revisit this range',
        ['const first = 1;', 'const second = 2;', 'const third = 3;'].join('\n'),
        'new',
      );
    });
  });

  it('keeps a split-view range when shift-clicking the comment button', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWithProviders(
      <SideBySideDiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
      />,
    );

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[0]!.children[2]!);
    fireEvent.mouseEnter(rows[2]!.children[2]!);
    const commentButton = screen.getByRole('button', { name: 'Add a comment' });
    fireEvent.mouseDown(commentButton, { shiftKey: true });
    fireEvent.click(commentButton, { shiftKey: true });

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Please revisit this range' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        [10, 12],
        'Please revisit this range',
        ['const first = 1;', 'const second = 2;', 'const third = 3;'].join('\n'),
        'new',
      );
    });
  });
});

describe.each(['unified', 'split'] as const)('DiffChunk in the %s layout', (mode) => {
  const renderChunk = (props: Partial<ComponentProps<typeof DiffChunk>>) =>
    renderWithProviders(
      <DiffChunk
        chunk={testChunk}
        chunkIndex={0}
        threads={[]}
        onAddComment={asyncNoop}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="src/example.ts"
        mode={mode}
        {...props}
      />,
    );

  it('comments on the lines dragged over, from either end', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderChunk({ onAddComment });
    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    const cell = (row: number) => rows[row]!.children[mode === 'split' ? 2 : 1]!;

    fireEvent.mouseEnter(cell(2));
    fireEvent.mouseOver(cell(2));
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Add a comment' }));
    fireEvent.mouseMove(cell(0));
    fireEvent.mouseUp(document);

    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'All of it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() =>
      expect(onAddComment).toHaveBeenCalledWith([10, 12], 'All of it', expect.any(String), 'new'),
    );
  });

  it('takes a keyboard comment on a removed line only where the line has a row of its own', () => {
    const onCommentTriggerHandled = vi.fn();
    const removed: DiffChunkData = {
      ...testChunk,
      lines: [{ type: 'delete', content: 'gone', oldLineNumber: 10 }],
    };
    renderChunk({
      chunk: removed,
      commentTrigger: { fileIndex: 0, chunkIndex: 0, lineIndex: 0 },
      onCommentTriggerHandled,
    });
    expect(screen.queryAllByRole('textbox')).toHaveLength(mode === 'unified' ? 1 : 0);
    expect(onCommentTriggerHandled).toHaveBeenCalled();
  });
});

describe('DiffChunk whole file', () => {
  const wholeFile = buildWholeFileChunk(['# Title', '', 'Unchanged prose.', 'More prose.']);
  const thread: CommentThread = {
    id: 'thread-1',
    file: 'docs/guide.md',
    line: 4,
    side: 'new',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    messages: [
      {
        id: 'message-1',
        body: 'An existing comment on line four',
        author: 'User',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ],
  };

  const renderWholeFile = (mode: 'split' | 'unified', onAddComment = vi.fn()) =>
    renderWithProviders(
      <DiffChunk
        chunk={wholeFile}
        chunkIndex={0}
        threads={[thread]}
        mode={mode}
        isWholeFile
        onAddComment={onAddComment}
        onRemoveThread={noop}
        onReplyToThread={asyncNoop}
        onRemoveMessage={noop}
        onUpdateMessage={asyncNoop}
        filename="docs/guide.md"
      />,
    );

  it('shows every line in one numbered column, without +/- marks, even in the split layout', () => {
    const { container } = renderWholeFile('split');
    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    expect(rows).toHaveLength(4);
    expect(rows[0]!.children).toHaveLength(2);
    expect(rows[2]!.textContent).toBe('3Unchanged prose.');
    expect(rows[2]!.className).not.toMatch(/diff-addition|diff-deletion/);
  });

  it('answers to both sides of the split layout for keyboard navigation', () => {
    const { container } = renderWholeFile('split');
    expect(container.querySelector('#file-0-chunk-0-line-2-right')).not.toBeNull();
    expect(container.querySelector('#file-0-chunk-0-line-2-left')).not.toBeNull();
  });

  it('stores a comment on any line as a comment on the new side at that line', async () => {
    const onAddComment = vi.fn().mockResolvedValue(undefined);
    const { container } = renderWholeFile('unified', onAddComment);

    const rows = container.querySelectorAll('[data-diff-line-row="true"]');
    fireEvent.click(rows[2]!, { shiftKey: true });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tighten this' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(3, 'Tighten this', 'Unchanged prose.', 'new');
    });
  });

  it('shows existing new-side comments under their lines', () => {
    renderWholeFile('unified');
    expect(screen.getByText('An existing comment on line four')).toBeTruthy();
  });
});
