import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommentThread, DiffFile } from '../../types/diff';
import { LookContext } from '../contexts/LookContext';
import { WordHighlightProvider } from '../contexts/WordHighlightContext';

import { MobileFile, type MobileFileProps } from './MobileFile';

const file: DiffFile = {
  path: 'src/cache.ts',
  status: 'modified',
  additions: 1,
  deletions: 1,
  chunks: [
    {
      header: '@@',
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 2,
      lines: [
        { type: 'delete', content: 'oldCall();', oldLineNumber: 1 },
        { type: 'add', content: 'newCall();', newLineNumber: 1 },
      ],
    },
  ],
};

const thread: CommentThread = {
  id: 't1',
  file: 'src/cache.ts',
  line: 1,
  side: 'new',
  createdAt: '',
  updatedAt: '',
  messages: [{ id: 'm1', body: 'rename this please', author: 'someone', createdAt: '' }],
} as unknown as CommentThread;

const show = (overrides: Partial<MobileFileProps> = {}, openLook = vi.fn()) => {
  const props: MobileFileProps = {
    file,
    threads: [],
    position: '1 of 2',
    isViewed: false,
    onComment: vi.fn(),
    onDone: vi.fn(),
    isLast: false,
    onBack: vi.fn(),
    ...overrides,
  };
  render(
    <WordHighlightProvider>
      <LookContext.Provider value={openLook}>
        <MobileFile {...props} />
      </LookContext.Provider>
    </WordHighlightProvider>,
  );
  return { props, openLook };
};

describe('MobileFile', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('shows the file name and what is next', () => {
    const { props } = show();
    expect(screen.getByText('cache.ts')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next file' }));
    expect(props.onDone).toHaveBeenCalled();
  });

  it('says Done on the last file and Nothing to show without chunks', () => {
    show({ isLast: true, file: { ...file, chunks: [] } });
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.getByText('Nothing to show')).toBeInTheDocument();
  });

  it('comments on a tapped line on its own side', () => {
    const { props } = show();
    fireEvent.click(screen.getByText('oldCall'));
    expect(screen.getByRole('button', { name: 'Add comment' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Look closer/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'drop it' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add comment' }));
    expect(props.onComment).toHaveBeenCalledWith(1, 'drop it', 'oldCall();', 'old');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('looks closer at a line that still exists and shows existing comments', () => {
    const { openLook } = show({ threads: [thread] });
    expect(screen.getByText('rename this please')).toBeInTheDocument();
    fireEvent.click(screen.getByText('newCall'));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'why?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Look closer/ }));
    expect(openLook).toHaveBeenCalledWith({ file: 'src/cache.ts', start: 1, end: 1 }, 'why?');
  });
});
