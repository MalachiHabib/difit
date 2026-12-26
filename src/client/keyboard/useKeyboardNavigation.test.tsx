import { renderHook, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type React from 'react';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import type { DiffFile } from '../../types/diff';

import { useKeyboardNavigation } from './useKeyboardNavigation';

Element.prototype.scrollIntoView = vi.fn();
const mockGetElementById = vi.spyOn(document, 'getElementById');
const mockQuerySelector = vi.spyOn(document, 'querySelector');

Object.defineProperty(window, 'innerHeight', {
  writable: true,
  configurable: true,
  value: 768,
});

Object.defineProperty(window, 'pageYOffset', {
  writable: true,
  configurable: true,
  value: 0,
});

window.scrollTo = vi.fn();

const createMockElement = () => ({
  scrollIntoView: vi.fn(),
  getBoundingClientRect: vi.fn(() => ({
    top: 100,
    bottom: 200,
    left: 0,
    right: 100,
    width: 100,
    height: 100,
  })),
  offsetTop: 150,
});

const createMockScrollContainer = () => ({
  getBoundingClientRect: vi.fn(() => ({
    top: 0,
    bottom: 768,
    left: 0,
    right: 1024,
    width: 1024,
    height: 768,
  })),
  scrollTop: 0,
  scrollHeight: 2000,
  clientHeight: 768,
});

const mockFiles: DiffFile[] = [
  {
    path: 'file1.js',
    status: 'modified',
    additions: 1,
    deletions: 1,
    chunks: [
      {
        oldStart: 1,
        oldLines: 3,
        newStart: 1,
        newLines: 4,
        lines: [
          { type: 'delete', oldLineNumber: 1, content: '- old line' },
          { type: 'add', newLineNumber: 1, content: '+ new line' },
          {
            type: 'normal',
            oldLineNumber: 2,
            newLineNumber: 2,
            content: '  unchanged',
          },
          {
            type: 'normal',
            oldLineNumber: 3,
            newLineNumber: 3,
            content: '  another unchanged',
          },
        ],
        header: '@@ -1,3 +1,4 @@',
      },
    ],
  },
  {
    path: 'file2.js',
    status: 'modified',
    additions: 1,
    deletions: 0,
    chunks: [
      {
        oldStart: 1,
        oldLines: 2,
        newStart: 1,
        newLines: 2,
        lines: [
          {
            type: 'normal',
            oldLineNumber: 1,
            newLineNumber: 1,
            content: '  first line',
          },
          { type: 'add', newLineNumber: 2, content: '+ added line' },
        ],
        header: '@@ -1,2 +1,2 @@',
      },
    ],
  },
];

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <HotkeysProvider initiallyActiveScopes={['navigation']}>{children}</HotkeysProvider>
);

describe('useKeyboardNavigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetElementById.mockImplementation(() => createMockElement() as any);
    mockQuerySelector.mockImplementation(() => createMockScrollContainer() as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Line Navigation (j/k)', () => {
    it('should navigate to next line with j key', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      await user.keyboard('j');

      expect(result.current.cursor).toEqual({
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 0,
        side: 'left',
      });
    });

    it('should navigate to previous line with k key', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 2,
          side: 'right',
        });
      });

      await user.keyboard('k');

      expect(result.current.cursor).toEqual({
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 1,
        side: 'right',
      });
    });
  });

  describe('File Navigation (]/[)', () => {
    it('should navigate to next file with ] key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      await user.keyboard('{\\]}');

      expect(result.current.cursor).not.toBeNull();
      expect(result.current.cursor?.fileIndex).toBeGreaterThanOrEqual(0);
      expect(result.current.cursor?.fileIndex).toBeLessThan(mockFiles.length);
    });

    it('should navigate to previous file with [ key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 1,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'right',
        });
      });

      await user.keyboard('{\\[}');

      expect(result.current.cursor?.fileIndex).toBe(0);
    });

    it('should jump to first file with Shift+[ key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 1,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'right',
        });
      });

      await user.keyboard('[ShiftLeft>][BracketLeft][/ShiftLeft]');

      expect(result.current.cursor?.fileIndex).toBe(0);
      expect(result.current.cursor?.chunkIndex).toBe(0);
      expect(result.current.cursor?.lineIndex).toBe(0);
    });

    it('should jump to last file with Shift+] key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'right',
        });
      });

      await user.keyboard('[ShiftLeft>][BracketRight][/ShiftLeft]');

      expect(result.current.cursor?.fileIndex).toBe(mockFiles.length - 1);
      expect(result.current.cursor?.chunkIndex).toBe(0);
      expect(result.current.cursor?.lineIndex).toBe(0);
    });
  });

  describe('Chunk Navigation (n/p)', () => {
    it('should navigate to next chunk with n key', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      await user.keyboard('n');

      expect(result.current.cursor).not.toBeNull();
    });
  });

  describe('Comment Navigation (N/P)', () => {
    it('should navigate to old-side and new-side comments on the same line separately', async () => {
      const user = userEvent.setup();
      const comments = [
        { file: 'file1.js', line: 1, side: 'old' as const },
        { file: 'file1.js', line: 1, side: 'new' as const },
      ];

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments,
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      await user.keyboard('{Shift>}n{/Shift}');
      expect(result.current.cursor).toEqual({
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 0,
        side: 'left',
      });

      await user.keyboard('{Shift>}n{/Shift}');
      expect(result.current.cursor).toEqual({
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 1,
        side: 'right',
      });
    });

    it('should navigate back to the old-side comment with Shift+P', async () => {
      const user = userEvent.setup();
      const comments = [
        { file: 'file1.js', line: 1, side: 'old' as const },
        { file: 'file1.js', line: 1, side: 'new' as const },
      ];

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments,
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      await user.keyboard('{Shift>}n{/Shift}');
      await user.keyboard('{Shift>}n{/Shift}');
      await user.keyboard('{Shift>}p{/Shift}');

      expect(result.current.cursor).toEqual({
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 0,
        side: 'left',
      });
    });
  });

  describe('Help Modal (?)', () => {
    it('should toggle help modal with ? key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      expect(result.current.isHelpOpen).toBe(false);

      await user.keyboard('{Shift>}?{/Shift}');

      expect(result.current.isHelpOpen).toBe(true);
    });
  });

  describe('Review Toggle (v)', () => {
    it('should toggle reviewed state with v key', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('v');

      expect(onToggleReviewed).toHaveBeenCalledWith('file1.js');
    });

    it('should toggle reviewed state of hovered file when there is no cursor', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(),
            getHoveredFileIndex: () => 1,
          }),
        { wrapper },
      );

      await user.keyboard('v');

      expect(onToggleReviewed).toHaveBeenCalledWith('file2.js');
    });

    it('should prefer cursor file over hovered file', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(),
            getHoveredFileIndex: () => 1,
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('v');

      expect(onToggleReviewed).toHaveBeenCalledWith('file1.js');
    });
  });

  describe('Whole File Toggle (Space)', () => {
    const wholeFile1: DiffFile = {
      ...mockFiles[0]!,
      chunks: [
        {
          header: '',
          oldStart: 0,
          oldLines: 0,
          newStart: 1,
          newLines: 40,
          lines: Array.from({ length: 40 }, (_, index) => ({
            type: 'normal' as const,
            newLineNumber: index + 1,
            content: `line ${index + 1}`,
          })),
        },
      ],
    };

    const setup = (hovered: number | null = null) => {
      const onToggleWholeFile = vi.fn();
      const hook = renderHook(
        ({ files }: { files: DiffFile[] }) =>
          useKeyboardNavigation({
            files,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            onToggleWholeFile,
            reviewedFiles: new Set<string>(),
            getHoveredFileIndex: () => hovered,
          }),
        { wrapper, initialProps: { files: mockFiles } },
      );
      return { ...hook, onToggleWholeFile, user: userEvent.setup() };
    };

    it('switches the file the cursor is on, over the hovered one', async () => {
      const { result, user, onToggleWholeFile } = setup(1);
      act(() =>
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        }),
      );
      await user.keyboard(' ');
      expect(onToggleWholeFile.mock.calls).toEqual([['file1.js']]);
    });

    it('switches the hovered file when there is no cursor', async () => {
      const { user, onToggleWholeFile } = setup(1);
      await user.keyboard(' ');
      expect(onToggleWholeFile.mock.calls).toEqual([['file2.js']]);
    });

    it('leaves Space to the page when no file is focused', () => {
      const { onToggleWholeFile } = setup();
      const event = new KeyboardEvent('keydown', {
        key: ' ',
        code: 'Space',
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(onToggleWholeFile).not.toHaveBeenCalled();
    });

    it('keeps the cursor on the same line when the chunks change, and back', () => {
      const { result, rerender } = setup();
      const lineAt = (files: DiffFile[]) => {
        const at = result.current.cursor!;
        return files[at.fileIndex]!.chunks[at.chunkIndex]!.lines[at.lineIndex]!.newLineNumber;
      };
      const lastChunk = mockFiles[0]!.chunks.length - 1;
      const lineIndex = mockFiles[0]!.chunks[lastChunk]!.lines.length - 1;
      act(() =>
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: lastChunk,
          lineIndex,
          side: 'right',
        }),
      );
      const before = lineAt(mockFiles);

      const wholeFiles = [wholeFile1, ...mockFiles.slice(1)];
      rerender({ files: wholeFiles });
      expect(result.current.cursor).toMatchObject({ chunkIndex: 0, lineIndex: before! - 1 });

      rerender({ files: mockFiles });
      expect(lineAt(mockFiles)).toBe(before);
    });

    it('moves from a deleted line to the code that follows it', () => {
      const { result, rerender } = setup();
      act(() =>
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        }),
      );
      rerender({ files: [wholeFile1, ...mockFiles.slice(1)] });
      expect(result.current.cursor).toMatchObject({ chunkIndex: 0, lineIndex: 0 });
    });
  });

  describe('Page keys', () => {
    const setup = (props: Partial<Parameters<typeof useKeyboardNavigation>[0]> = {}) => {
      const pane = createMockScrollContainer();
      mockQuerySelector.mockImplementation(() => pane as any);
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
            ...props,
          }),
        { wrapper },
      );
      return { result, pane, user: userEvent.setup() };
    };
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      act(() => void document.dispatchEvent(event));
      return event;
    };

    it('goes to the last line with G and the first with gg', async () => {
      const { result, pane, user } = setup();
      await user.keyboard('{Shift>}G{/Shift}');
      expect(result.current.cursor).toMatchObject({ fileIndex: 1, chunkIndex: 0, lineIndex: 1 });
      expect(pane.scrollTop).toBe(2000);
      await user.keyboard('gg');
      expect(result.current.cursor).toMatchObject({ fileIndex: 0, chunkIndex: 0, lineIndex: 0 });
      expect(pane.scrollTop).toBe(0);
    });

    it('stops looking for a line when every file is viewed', async () => {
      const { result, user } = setup({ reviewedFiles: new Set(['file1.js', 'file2.js']) });
      await user.keyboard('j');
      await user.keyboard('gg');
      expect(result.current.cursor).toBeNull();
    });

    it('scrolls half a page with Ctrl+d and Ctrl+u, without looking closer', async () => {
      const onLook = vi.fn();
      const { result, pane, user } = setup({ onLook });
      await user.keyboard('j');
      await user.keyboard('j');
      await user.keyboard('{Control>}d{/Control}');
      expect(pane.scrollTop).toBe(384);
      expect(result.current.cursor).not.toBeNull();
      await user.keyboard('{Control>}u{/Control}');
      expect(pane.scrollTop).toBe(0);
      expect(onLook).not.toHaveBeenCalled();
    });

    it.each(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])(
      'leaves %s to the page away from the files tab',
      (code) => {
        const { result } = setup({ isShowingFiles: false, viewMode: 'split' });
        expect(press({ key: code, code }).defaultPrevented).toBe(false);
        expect(result.current.cursor).toBeNull();
      },
    );

    it('scrolls and opens help away from the files tab, without a cursor', async () => {
      const { result, pane, user } = setup({ isShowingFiles: false });
      await user.keyboard('{Shift>}G{/Shift}');
      expect(pane.scrollTop).toBe(2000);
      await user.keyboard('gg');
      expect(pane.scrollTop).toBe(0);
      expect(result.current.cursor).toBeNull();
      press({ key: '?', code: 'Slash', shiftKey: true });
      expect(result.current.isHelpOpen).toBe(true);
    });

    it.each([
      { key: ']', code: 'BracketRight', metaKey: true, shiftKey: true },
      { key: '}', code: 'BracketRight', metaKey: true, shiftKey: true },
      { key: '{', code: 'BracketLeft', ctrlKey: true, shiftKey: true },
      { key: '[', code: 'BracketLeft', metaKey: true },
    ])('does not step files when a command key is held: %o', (init) => {
      const { result } = setup();
      expect(press(init).defaultPrevented).toBe(false);
      expect(result.current.cursor).toBeNull();
    });
  });

  describe('Mark Viewed and Advance (Shift+V)', () => {
    it('should mark current file as viewed and move cursor to next unviewed file', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('{Shift>}v{/Shift}');

      expect(onToggleReviewed).toHaveBeenCalledWith('file1.js');
      expect(result.current.cursor?.fileIndex).toBe(1);
    });

    it('should not mark again when the current file is already viewed', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(['file1.js']),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('{Shift>}v{/Shift}');

      expect(onToggleReviewed).not.toHaveBeenCalled();
      expect(result.current.cursor?.fileIndex).toBe(1);
    });

    it('should keep cursor when all other files are already viewed', async () => {
      const user = userEvent.setup();
      const onToggleReviewed = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed,
            reviewedFiles: new Set<string>(['file2.js']),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('{Shift>}v{/Shift}');

      expect(onToggleReviewed).toHaveBeenCalledWith('file1.js');
      expect(result.current.cursor?.fileIndex).toBe(0);
    });
  });

  describe('Cursor Memory', () => {
    it('should resume file navigation from the last cursor after it is cleared', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 2,
          side: 'right',
        });
      });
      act(() => {
        result.current.setCursorPosition(null);
      });

      expect(result.current.cursor).toBeNull();

      await user.keyboard('{\\]}');

      expect(result.current.cursor?.fileIndex).toBe(1);
    });

    it('should remember a file position without showing the cursor', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.rememberFilePosition(0);
      });

      expect(result.current.cursor).toBeNull();

      await user.keyboard('{\\]}');
      expect(result.current.cursor?.fileIndex).toBe(1);
    });
  });

  describe('Refresh (shift+r)', () => {
    it('should trigger refresh with shift+r key', async () => {
      const user = userEvent.setup();
      const onRefresh = vi.fn();

      renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
            onRefresh,
          }),
        { wrapper },
      );

      await user.keyboard('{Shift>}r{/Shift}');

      expect(onRefresh).toHaveBeenCalled();
    });
  });

  describe('Add Comment (c)', () => {
    it('should trigger comment creation on add/normal lines with c key', async () => {
      const user = userEvent.setup();
      const onCreateComment = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
            onCreateComment,
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 2,
          side: 'right',
        });
      });

      await user.keyboard('c');

      expect(onCreateComment).toHaveBeenCalled();
    });

    it('should not trigger comment creation on deleted lines', async () => {
      const user = userEvent.setup();
      const onCreateComment = vi.fn();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
            onCreateComment,
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('c');

      expect(onCreateComment).not.toHaveBeenCalled();
    });
  });

  describe('Side Switching (h/l)', () => {
    it('should switch to left side with h key', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'split',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 2,
          side: 'right',
        });
      });

      await user.keyboard('h');

      expect(result.current.cursor?.side).toBe('left');
    });

    it('should switch to right side with l key', async () => {
      const user = userEvent.setup();

      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'split',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      act(() => {
        result.current.setCursorPosition({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: 'left',
        });
      });

      await user.keyboard('l');

      expect(result.current.cursor?.side).toBe('right');
    });
  });

  describe('Move to Center (.)', () => {
    it('should move cursor to the center of viewport with . key', async () => {
      const user = userEvent.setup();
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'unified',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      const elements = [
        { id: 'file-0-chunk-0-line-0', top: 100, bottom: 150 },
        { id: 'file-0-chunk-0-line-1', top: 300, bottom: 350 },
        { id: 'file-0-chunk-0-line-2', top: 380, bottom: 430 },
        { id: 'file-0-chunk-0-line-3', top: 500, bottom: 550 },
      ];

      mockGetElementById.mockImplementation((id) => {
        const element = elements.find((e) => e.id === id);
        if (element) {
          return {
            getBoundingClientRect: () => ({
              top: element.top,
              bottom: element.bottom,
              height: element.bottom - element.top,
            }),
          } as any;
        }
        return null;
      });

      await user.keyboard('{.}');

      expect(result.current.cursor).not.toBeNull();
    });
  });

  describe('Set Cursor Position', () => {
    it('should fix side when setting cursor position in split mode', () => {
      const { result } = renderHook(
        () =>
          useKeyboardNavigation({
            files: mockFiles,
            comments: [],
            viewMode: 'split',
            onToggleReviewed: vi.fn(),
            reviewedFiles: new Set<string>(),
          }),
        { wrapper },
      );

      const position = {
        fileIndex: 0,
        chunkIndex: 0,
        lineIndex: 0,
        side: 'right' as const,
      };

      act(() => {
        result.current.setCursorPosition(position);
      });

      expect(result.current.cursor).toEqual({
        ...position,
        side: 'left',
      });
    });
  });
});
