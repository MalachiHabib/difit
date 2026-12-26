import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

import { DEFAULT_DIFF_VIEW_MODE } from '../diff/diffMode';
import { NAVIGATION_SELECTORS } from './selectors';
import { type CursorLine, cursorLineAt, findCursorLine } from './cursorLine';
import { getElementId, getCommentKey } from './domHelpers';
import { fixSide, hasContentOnSide } from './lineHelpers';
import { hasCommandKey, SHORTCUT_SCOPE } from './shortcutScope';
import { useGoKeys } from './useGoKeys';

import {
  type CursorPosition,
  type NavigationDirection,
  type NavigationFilter,
  type NavigationResult,
  type UseKeyboardNavigationProps,
  type UseKeyboardNavigationReturn,
  createNavigationFilters,
  createScrollToElement,
} from './index';
import type { CommentNavigationItem } from './types';
import { getStartPosition, findNextMatchingPosition } from './navigationCore';

export function useKeyboardNavigation({
  files,
  comments,
  viewMode = DEFAULT_DIFF_VIEW_MODE,
  reviewedFiles,
  onToggleReviewed,
  onToggleWholeFile,
  onCreateComment,
  onLook,
  onRefresh,
  getHoveredFileIndex,
  enabled = true,
  isShowingFiles = true,
  bracketsStepFiles = true,
}: UseKeyboardNavigationProps): UseKeyboardNavigationReturn {
  const [cursor, setCursor] = useState<CursorPosition | null>(null);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const lastCursorRef = useRef<CursorPosition | null>(null);
  useEffect(() => {
    if (cursor) {
      lastCursorRef.current = cursor;
    }
  }, [cursor]);

  const scrollToElement = useMemo(() => createScrollToElement(), []);

  const cursorLineRef = useRef<{ cursor: CursorPosition; line: CursorLine } | null>(null);
  useEffect(() => {
    if (!cursor) {
      cursorLineRef.current = null;
      return;
    }
    const known = cursorLineRef.current;
    if (known?.cursor === cursor) {
      const found = findCursorLine(known.line, cursor, files);
      const hasMoved =
        found && (found.chunkIndex !== cursor.chunkIndex || found.lineIndex !== cursor.lineIndex);
      if (hasMoved) {
        const position = fixSide(found, files);
        setCursor(position);
        scrollToElement(getElementId(position, viewMode));
      }
      return;
    }
    const line = cursorLineAt(cursor, files);
    cursorLineRef.current = line && { cursor, line };
  }, [cursor, files, viewMode, scrollToElement]);

  const commentIndex = useMemo(() => {
    const index = new Map<string, CommentNavigationItem[]>();
    comments.forEach((thread) => {
      const lineNum = Array.isArray(thread.line) ? thread.line[0] : thread.line;
      const key = getCommentKey(thread.file, lineNum, thread.side);
      if (!index.has(key)) {
        index.set(key, []);
      }
      index.get(key)?.push(thread);
    });
    return index;
  }, [comments]);

  const filters = useMemo(
    () => createNavigationFilters(files, commentIndex, viewMode, reviewedFiles),
    [files, commentIndex, viewMode, reviewedFiles],
  );

  const navigate = useCallback(
    (direction: NavigationDirection, filter: NavigationFilter): NavigationResult => {
      if (files.length === 0) {
        return { position: null, scrollTarget: null };
      }

      const startPosition = getStartPosition(cursor ?? lastCursorRef.current);
      return findNextMatchingPosition(startPosition, direction, filter, files, viewMode);
    },
    [cursor, files, viewMode],
  );

  const createNavigationCommand = useCallback(
    (filter: NavigationFilter) => {
      return (direction: NavigationDirection) => {
        const result = navigate(direction, filter);
        if (result.position) {
          setCursor(result.position);
          if (result.scrollTarget) {
            scrollToElement(result.scrollTarget);
          }
        }
      };
    },
    [navigate, scrollToElement],
  );

  const navigateToLine = useMemo(
    () => createNavigationCommand(filters.line),
    [createNavigationCommand, filters.line],
  );

  const navigateToChunk = useMemo(
    () => createNavigationCommand(filters.chunk),
    [createNavigationCommand, filters.chunk],
  );

  const navigateToFile = useMemo(
    () => createNavigationCommand(filters.file),
    [createNavigationCommand, filters.file],
  );

  const navigateToComment = useMemo(
    () => createNavigationCommand(filters.comment),
    [createNavigationCommand, filters.comment],
  );

  const switchSide = useCallback(
    (side: 'left' | 'right') => {
      if (!cursor || viewMode !== 'split') return;

      let newCursor = { ...cursor, side };

      const currentLine =
        files[cursor.fileIndex]?.chunks[cursor.chunkIndex]?.lines[cursor.lineIndex];
      if (currentLine) {
        if (side === 'left' && currentLine.type === 'add' && cursor.lineIndex > 0) {
          const prevLine =
            files[cursor.fileIndex]?.chunks[cursor.chunkIndex]?.lines[cursor.lineIndex - 1];
          if (prevLine?.type === 'delete') {
            newCursor = { ...newCursor, lineIndex: cursor.lineIndex - 1 };
            setCursor(newCursor);
            scrollToElement(getElementId(newCursor, viewMode));
            return;
          }
        } else if (side === 'right' && currentLine.type === 'delete') {
          const nextLine =
            files[cursor.fileIndex]?.chunks[cursor.chunkIndex]?.lines[cursor.lineIndex + 1];
          if (nextLine?.type === 'add') {
            newCursor = { ...newCursor, lineIndex: cursor.lineIndex + 1 };
            setCursor(newCursor);
            scrollToElement(getElementId(newCursor, viewMode));
            return;
          }
        }
      }

      if (!hasContentOnSide(newCursor, files)) {
        const file = files[cursor.fileIndex];
        if (!file) return;

        const currentChunk = file.chunks[cursor.chunkIndex];
        if (currentChunk) {
          for (let i = cursor.lineIndex + 1; i < currentChunk.lines.length; i++) {
            const testPos = { ...newCursor, lineIndex: i };
            if (hasContentOnSide(testPos, files)) {
              newCursor = testPos;
              break;
            }
          }

          if (!hasContentOnSide(newCursor, files)) {
            for (let i = cursor.lineIndex - 1; i >= 0; i--) {
              const testPos = { ...newCursor, lineIndex: i };
              if (hasContentOnSide(testPos, files)) {
                newCursor = testPos;
                break;
              }
            }
          }
        }

        if (!hasContentOnSide(newCursor, files)) {
          for (let chunkIdx = cursor.chunkIndex + 1; chunkIdx < file.chunks.length; chunkIdx++) {
            const chunk = file.chunks[chunkIdx];
            if (!chunk) continue;
            for (let lineIdx = 0; lineIdx < chunk.lines.length; lineIdx++) {
              const testPos = {
                ...newCursor,
                chunkIndex: chunkIdx,
                lineIndex: lineIdx,
              };
              if (hasContentOnSide(testPos, files)) {
                newCursor = testPos;
                break;
              }
            }
            if (hasContentOnSide(newCursor, files)) break;
          }

          if (!hasContentOnSide(newCursor, files)) {
            for (let chunkIdx = cursor.chunkIndex - 1; chunkIdx >= 0; chunkIdx--) {
              const chunk = file.chunks[chunkIdx];
              if (!chunk) continue;
              for (let lineIdx = chunk.lines.length - 1; lineIdx >= 0; lineIdx--) {
                const testPos = {
                  ...newCursor,
                  chunkIndex: chunkIdx,
                  lineIndex: lineIdx,
                };
                if (hasContentOnSide(testPos, files)) {
                  newCursor = testPos;
                  break;
                }
              }
              if (hasContentOnSide(newCursor, files)) break;
            }
          }
        }
      }

      setCursor(newCursor);
      scrollToElement(getElementId(newCursor, viewMode));
    },
    [cursor, viewMode, scrollToElement, files],
  );

  const moveToCenterOfViewport = useCallback(() => {
    const scrollContainer = document.querySelector(
      NAVIGATION_SELECTORS.SCROLL_CONTAINER,
    ) as HTMLElement | null;
    if (!scrollContainer) return;

    const containerRect = scrollContainer.getBoundingClientRect();
    const centerY = containerRect.top + containerRect.height / 2;

    let closestDistance = Infinity;
    let closestPosition: CursorPosition | null = null;

    files.forEach((file, fileIndex) => {
      file.chunks.forEach((chunk, chunkIndex) => {
        chunk.lines.forEach((_, lineIndex) => {
          const sides = viewMode === 'split' ? (['left', 'right'] as const) : (['right'] as const);

          for (const side of sides) {
            const position: CursorPosition = {
              fileIndex,
              chunkIndex,
              lineIndex,
              side,
            };

            if (viewMode === 'split' && !hasContentOnSide(position, files)) {
              continue;
            }

            const elementId = getElementId(position, viewMode);
            const element = document.getElementById(elementId);

            if (element) {
              const rect = element.getBoundingClientRect();
              const elementCenterY = rect.top + rect.height / 2;
              const distance = Math.abs(elementCenterY - centerY);

              if (rect.top < containerRect.bottom && rect.bottom > containerRect.top) {
                if (distance < closestDistance) {
                  closestDistance = distance;
                  closestPosition = position;
                }
              }
            }
          }
        });
      });
    });

    if (closestPosition) {
      setCursor(closestPosition);
    }
  }, [files, viewMode, setCursor]);

  const setCursorPosition = useCallback(
    (position: CursorPosition | null) => {
      if (!position) {
        setCursor(null);
        return;
      }
      const fixedPosition = fixSide(position, files);
      setCursor(fixedPosition);
      scrollToElement(getElementId(fixedPosition, viewMode));
    },
    [files, viewMode, scrollToElement],
  );

  const shownPane = () =>
    [...document.querySelectorAll<HTMLElement>(NAVIGATION_SELECTORS.TOP_PANE)].at(-1) ??
    document.querySelector<HTMLElement>(NAVIGATION_SELECTORS.SCROLL_CONTAINER);

  const goToEdge = (edge: 'top' | 'bottom') => {
    const pane = shownPane();
    if (pane) pane.scrollTop = edge === 'top' ? 0 : pane.scrollHeight;
    if (!isShowingFiles) return;

    const beforeFirst = getStartPosition(null);
    const start = { ...beforeFirst, side: cursor?.side ?? beforeFirst.side };
    const { position, scrollTarget } = findNextMatchingPosition(
      start,
      edge === 'top' ? 'next' : 'prev',
      filters.line,
      files,
      viewMode,
    );
    if (!position) return;
    setCursor(position);
    if (scrollTarget) scrollToElement(scrollTarget);
  };

  const scrollHalfPage = (direction: 1 | -1) => {
    const pane = shownPane();
    if (!pane) return;
    pane.scrollTop += (direction * pane.clientHeight) / 2;
    if (isShowingFiles) moveToCenterOfViewport();
  };

  const pageOptions = {
    enabled,
    scopes: SHORTCUT_SCOPE,
    enableOnFormTags: false,
    preventDefault: true,
  };
  const hotkeyOptions = { ...pageOptions, enabled: enabled && isShowingFiles };
  const symbolOptions = { ...hotkeyOptions, useKey: true, ignoreEventWhen: hasCommandKey };

  useGoKeys({ g: () => goToEdge('top') }, enabled);
  useHotkeys('shift+g', () => goToEdge('bottom'), pageOptions);
  useHotkeys('ctrl+d', () => scrollHalfPage(1), pageOptions);
  useHotkeys('ctrl+u', () => scrollHalfPage(-1), pageOptions);

  useHotkeys('j, down', () => navigateToLine('next'), hotkeyOptions, [navigateToLine]);
  useHotkeys('k, up', () => navigateToLine('prev'), hotkeyOptions, [navigateToLine]);

  useHotkeys('n', () => navigateToChunk('next'), hotkeyOptions, [navigateToChunk]);
  useHotkeys('p', () => navigateToChunk('prev'), hotkeyOptions, [navigateToChunk]);

  useHotkeys('shift+n', () => navigateToComment('next'), hotkeyOptions, [navigateToComment]);
  useHotkeys('shift+p', () => navigateToComment('prev'), hotkeyOptions, [navigateToComment]);

  const bracketOptions = {
    ...symbolOptions,
    enabled: hotkeyOptions.enabled && bracketsStepFiles,
  };
  useHotkeys(']', () => navigateToFile('next'), bracketOptions, [navigateToFile]);
  useHotkeys('[', () => navigateToFile('prev'), bracketOptions, [navigateToFile]);

  useHotkeys(
    '{',
    () => {
      if (files.length > 0) {
        setCursor({
          fileIndex: 0,
          chunkIndex: 0,
          lineIndex: 0,
          side: viewMode === 'split' ? 'left' : 'right',
        });
        scrollToElement(
          getElementId(
            {
              fileIndex: 0,
              chunkIndex: 0,
              lineIndex: 0,
              side: viewMode === 'split' ? 'left' : 'right',
            },
            viewMode,
          ),
        );
      }
    },
    symbolOptions,
    [files, viewMode, scrollToElement],
  );

  useHotkeys(
    '}',
    () => {
      if (files.length > 0) {
        const lastFileIndex = files.length - 1;
        const lastFile = files[lastFileIndex];
        if (lastFile && lastFile.chunks.length > 0) {
          setCursor({
            fileIndex: lastFileIndex,
            chunkIndex: 0,
            lineIndex: 0,
            side: viewMode === 'split' ? 'left' : 'right',
          });
          scrollToElement(
            getElementId(
              {
                fileIndex: lastFileIndex,
                chunkIndex: 0,
                lineIndex: 0,
                side: viewMode === 'split' ? 'left' : 'right',
              },
              viewMode,
            ),
          );
        }
      }
    },
    symbolOptions,
    [files, viewMode, scrollToElement],
  );

  useHotkeys(
    'h, left',
    () => switchSide('left'),
    { ...hotkeyOptions, enabled: hotkeyOptions.enabled && viewMode === 'split' },
    [switchSide, viewMode],
  );
  useHotkeys(
    'l, right',
    () => switchSide('right'),
    { ...hotkeyOptions, enabled: hotkeyOptions.enabled && viewMode === 'split' },
    [switchSide, viewMode],
  );

  const focusNextUnviewedFile = useCallback(
    (afterIndex: number) => {
      const totalFiles = files.length;
      for (let offset = 1; offset < totalFiles; offset++) {
        const fileIndex = (afterIndex + offset) % totalFiles;
        const file = files[fileIndex];
        if (!file || !file.chunks[0]?.lines[0]) continue;
        if (reviewedFiles.has(file.path)) continue;

        const position = fixSide(
          {
            fileIndex,
            chunkIndex: 0,
            lineIndex: 0,
            side: viewMode === 'split' ? 'left' : 'right',
          },
          files,
        );
        setCursor(position);
        scrollToElement(getElementId(position, viewMode));
        return;
      }
    },
    [files, reviewedFiles, viewMode, scrollToElement],
  );

  const rememberFilePosition = useCallback(
    (fileIndex: number) => {
      const file = files[fileIndex];
      if (!file || !file.chunks[0]?.lines[0]) return;

      lastCursorRef.current = fixSide(
        {
          fileIndex,
          chunkIndex: 0,
          lineIndex: 0,
          side: viewMode === 'split' ? 'left' : 'right',
        },
        files,
      );
    },
    [files, viewMode],
  );

  useHotkeys(
    'v',
    () => {
      const fileIndex = cursor?.fileIndex ?? getHoveredFileIndex?.() ?? null;
      if (fileIndex !== null) {
        const file = files[fileIndex];
        if (file) {
          onToggleReviewed(file.path);
        }
      }
    },
    hotkeyOptions,
    [cursor, files, onToggleReviewed, getHoveredFileIndex],
  );

  useHotkeys(
    'space',
    (event) => {
      const control =
        event.target instanceof Element &&
        event.target.closest('button, a, summary, [role="button"], [role="checkbox"]');
      if (control && control.matches(':focus-visible')) return;

      const fileIndex = cursor?.fileIndex ?? getHoveredFileIndex?.() ?? null;
      const file = fileIndex === null ? undefined : files[fileIndex];
      if (!file || !onToggleWholeFile) return;
      event.preventDefault();
      if (!event.repeat) onToggleWholeFile(file.path);
    },
    { ...hotkeyOptions, preventDefault: false },
    [cursor, files, onToggleWholeFile, getHoveredFileIndex],
  );

  useHotkeys(
    'shift+v',
    () => {
      const fileIndex =
        cursor?.fileIndex ?? getHoveredFileIndex?.() ?? lastCursorRef.current?.fileIndex ?? null;
      if (fileIndex === null) return;
      const file = files[fileIndex];
      if (!file) return;

      if (!reviewedFiles.has(file.path)) {
        onToggleReviewed(file.path);
      }
      focusNextUnviewedFile(fileIndex);
    },
    hotkeyOptions,
    [cursor, files, reviewedFiles, onToggleReviewed, getHoveredFileIndex, focusNextUnviewedFile],
  );

  useHotkeys(
    'shift+r',
    () => {
      if (onRefresh) {
        onRefresh();
      }
    },
    pageOptions,
    [onRefresh],
  );

  useHotkeys(
    'c',
    () => {
      if (cursor && onCreateComment) {
        const line = files[cursor.fileIndex]?.chunks[cursor.chunkIndex]?.lines[cursor.lineIndex];
        if (line && line.type !== 'delete') {
          onCreateComment();
        }
      }
    },
    hotkeyOptions,
    [cursor, files, onCreateComment],
  );

  useHotkeys(
    'd',
    () => {
      const file = cursor && files[cursor.fileIndex];
      const line = cursor && file?.chunks[cursor.chunkIndex]?.lines[cursor.lineIndex];
      if (file && line?.newLineNumber && line.type !== 'delete') {
        onLook?.(file.path, line.newLineNumber);
      }
    },
    hotkeyOptions,
    [cursor, files, onLook],
  );

  useHotkeys('?', () => setIsHelpOpen(true), { ...symbolOptions, enabled });

  useHotkeys(
    '.',
    (event) => {
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
        return;
      }
      moveToCenterOfViewport();
      event.preventDefault();
    },
    { ...hotkeyOptions, useKey: true, preventDefault: false },
    [moveToCenterOfViewport],
  );

  return {
    cursor,
    isHelpOpen,
    setIsHelpOpen,
    setCursorPosition,
    rememberFilePosition,
  };
}
