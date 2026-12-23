import React, { useState, useCallback, useMemo } from 'react';

import {
  type DiffChunk as DiffChunkType,
  type DiffLine,
  type DiffSide,
  type CommentThread,
  type LineNumber,
  type LineSelection,
} from '../../types/diff';
import { type CursorPosition } from '../hooks/keyboardNavigation';
import { threadsOnLine, useLineCommenting, type CommentTrigger } from '../hooks/useLineCommenting';
import {
  computeWordLevelDiff,
  shouldComputeWordDiff,
  type WordLevelDiffResult,
} from '../utils/wordLevelDiff';
import { useFileLevelTokensLookup } from '../contexts/FileLevelTokensContext';

import { CommentButton } from './CommentButton';
import { CommentForm } from './CommentForm';
import { CommentThreadCard } from './CommentThreadCard';
import { EnhancedPrismSyntaxHighlighter } from './EnhancedPrismSyntaxHighlighter';
import type { AppearanceSettings } from './SettingsModal';
import { WordLevelDiffHighlighter } from './WordLevelDiffHighlighter';

interface SideBySideDiffChunkProps {
  chunk: DiffChunkType;
  chunkIndex: number;
  threads: CommentThread[];
  showAuthorBadges?: boolean;
  onAddComment: (
    line: LineNumber,
    body: string,
    codeContent?: string,
    side?: DiffSide,
  ) => Promise<void>;
  onRemoveThread: (threadId: string) => void;
  onReplyToThread: (threadId: string, body: string) => Promise<void>;
  onRemoveMessage: (threadId: string, messageId: string) => void;
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => void;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  cursor?: CursorPosition | null;
  fileIndex?: number;
  onLineClick?: (
    fileIndex: number,
    chunkIndex: number,
    lineIndex: number,
    side: 'left' | 'right',
  ) => void;
  commentTrigger?: CommentTrigger | null;
  onCommentTriggerHandled?: () => void;
  filename?: string;
}

interface SideBySideLine {
  oldLine?: DiffLine;
  newLine?: DiffLine;
  oldLineNumber?: number;
  newLineNumber?: number;
  oldLineOriginalIndex?: number;
  newLineOriginalIndex?: number;
  wordLevelDiff?: WordLevelDiffResult;
}

interface ClickedLineTarget {
  selection: LineSelection;
  lineIndex: number;
  navigationSide: 'left' | 'right';
}

// Type guard to check if a line is an expanded line (#6)
const isExpandedLine = (line: DiffLine | undefined): boolean => {
  return line !== undefined && 'isExpanded' in line && line.isExpanded === true;
};

// Utility function to get split line class (#10)
const getSideBySideLineClass = (line: DiffLine | undefined, isExpanded: boolean): string => {
  if (isExpanded) {
    return 'bg-github-bg-tertiary/80';
  }
  if (line?.type === 'delete') {
    return 'bg-diff-deletion-bg';
  }
  if (line?.type === 'add') {
    return 'bg-diff-addition-bg';
  }
  if (line?.type === 'normal') {
    return 'bg-transparent';
  }
  return 'bg-github-bg-secondary';
};

const getClickedLineTarget = (
  target: HTMLElement,
  sideLine: SideBySideLine,
): ClickedLineTarget | null => {
  const isInOldSide = target.closest('td:nth-child(1)') || target.closest('td:nth-child(2)');
  if (isInOldSide) {
    if (
      !sideLine.oldLineNumber ||
      sideLine.oldLineOriginalIndex === undefined ||
      sideLine.oldLineOriginalIndex < 0
    ) {
      return null;
    }
    return {
      selection: {
        side: 'old',
        lineNumber: sideLine.oldLineNumber,
      },
      lineIndex: sideLine.oldLineOriginalIndex,
      navigationSide: 'left',
    };
  }

  const isInNewSide = target.closest('td:nth-child(3)') || target.closest('td:nth-child(4)');
  if (!isInNewSide) return null;

  if (
    !sideLine.newLineNumber ||
    sideLine.newLineOriginalIndex === undefined ||
    sideLine.newLineOriginalIndex < 0
  ) {
    return null;
  }
  return {
    selection: {
      side: 'new',
      lineNumber: sideLine.newLineNumber,
    },
    lineIndex: sideLine.newLineOriginalIndex,
    navigationSide: 'right',
  };
};

// The keyboard comments on the code as it is now, so a removed line takes none.
const placeOf = (line: DiffLine): LineSelection | null =>
  line.type !== 'delete' && line.newLineNumber
    ? { side: 'new', lineNumber: line.newLineNumber }
    : null;

export function SideBySideDiffChunk({
  chunk,
  chunkIndex,
  threads,
  showAuthorBadges = false,
  onAddComment,
  onRemoveThread,
  onReplyToThread,
  onRemoveMessage,
  onUpdateMessage,
  syntaxTheme,
  cursor = null,
  fileIndex = 0,
  onLineClick,
  commentTrigger,
  onCommentTriggerHandled,
  filename,
}: SideBySideDiffChunkProps) {
  const { getOldTokens, getNewTokens } = useFileLevelTokensLookup();
  const {
    dragRange,
    commentRange,
    setSelectionAnchor,
    openRangeComment,
    handleCommentButtonMouseDown,
    dragTo,
    formProps,
  } = useLineCommenting({
    lines: chunk.lines,
    filename,
    onAddComment,
    commentTrigger,
    onCommentTriggerHandled,
    placeOf,
  });
  const [hoveredLine, setHoveredLine] = useState<LineSelection | null>(null);

  const handleRowClick = ({
    isShiftClick,
    target,
    sideLine,
  }: {
    isShiftClick: boolean;
    target: HTMLElement;
    sideLine: SideBySideLine;
  }) => {
    if (dragRange) return;

    const clickedLine = getClickedLineTarget(target, sideLine);
    if (!clickedLine) return;

    if (isShiftClick) {
      openRangeComment(clickedLine.selection);
      return;
    }

    setSelectionAnchor(clickedLine.selection);
    onLineClick?.(fileIndex, chunkIndex, clickedLine.lineIndex, clickedLine.navigationSide);
  };

  const getProcomputedTokens = useCallback(
    (getTokens: typeof getOldTokens, lineNumber: number | null | undefined) => {
      if (lineNumber == null) return null;
      const lineTokens = getTokens?.(lineNumber) ?? null;
      return lineTokens ? [lineTokens] : null;
    },
    [],
  );

  const getCommentLayout = (sideLine: SideBySideLine): 'left' | 'right' | 'full' => {
    // Side by side, a comment on the deleted side fills the left half and one on the
    // added side the right half.
    // On an unchanged line it spans the full width.
    if (sideLine.oldLine?.type === 'delete' && sideLine.newLine?.type === 'add') {
      // On a changed line, newLineNumber tells which side it is
      return sideLine.newLineNumber ? 'right' : 'left';
    }
    if (sideLine.oldLine?.type === 'delete') {
      return 'left';
    }
    if (sideLine.newLine?.type === 'add') {
      return 'right';
    }
    return 'full';
  };

  const getSelectedLineStyle = (side: DiffSide, sideLine: SideBySideLine): string => {
    const lineNumber = side === 'old' ? sideLine.oldLineNumber : sideLine.newLineNumber;
    if (!lineNumber) {
      return '';
    }

    // Show selection during drag
    if (dragRange?.side === side && lineNumber >= dragRange.start && lineNumber <= dragRange.end) {
      const first = lineNumber === dragRange.start ? ' after:border-t-2' : '';
      const last = lineNumber === dragRange.end ? ' after:border-b-2' : '';
      return `after:bg-blue-100 after:absolute after:inset-0 after:opacity-30 after:border-l-4 after:border-blue-500 after:pointer-events-none${first}${last}`;
    }

    // Show selection for existing comment
    if (
      commentRange?.side === side &&
      lineNumber >= commentRange.start &&
      lineNumber <= commentRange.end
    ) {
      return 'after:bg-diff-selected-bg after:absolute after:inset-0 after:border-l-5 after:border-l-diff-selected-border after:pointer-events-none';
    }

    return '';
  };

  // Convert unified diff to split format
  const convertToSideBySide = useCallback(
    (lines: DiffLine[]): SideBySideLine[] => {
      const result: SideBySideLine[] = [];
      let oldLineNum = chunk.oldStart;
      let newLineNum = chunk.newStart;

      let i = 0;
      while (i < lines.length) {
        const line = lines[i];
        if (!line) {
          i++;
          continue;
        }

        if (line.type === 'normal') {
          result.push({
            oldLine: line,
            newLine: { ...line },
            oldLineNumber: line.oldLineNumber ?? oldLineNum,
            newLineNumber: line.newLineNumber ?? newLineNum,
            oldLineOriginalIndex: i,
            newLineOriginalIndex: i,
          });
          oldLineNum++;
          newLineNum++;
          i++;
        } else if (line.type === 'delete') {
          // Look ahead for corresponding add
          let j = i + 1;
          while (j < lines.length && lines[j]?.type === 'delete') {
            j++;
          }

          const deleteLines = lines.slice(i, j);
          const deleteStartIndex = i;
          const addLines: DiffLine[] = [];
          const addStartIndex = j;

          // Collect corresponding add lines
          while (j < lines.length && lines[j]?.type === 'add') {
            const addLine = lines[j];
            if (addLine) {
              addLines.push(addLine);
            }
            j++;
          }

          // Pair delete and add lines
          const maxLines = Math.max(deleteLines.length, addLines.length);
          for (let k = 0; k < maxLines; k++) {
            const deleteLine = deleteLines[k];
            const addLine = addLines[k];

            // Compute word-level diff if both lines exist
            let wordLevelDiff: WordLevelDiffResult | undefined;
            if (deleteLine && addLine) {
              if (shouldComputeWordDiff(deleteLine.content, addLine.content)) {
                wordLevelDiff = computeWordLevelDiff(deleteLine.content, addLine.content);
              }
            }

            result.push({
              oldLine: deleteLine,
              newLine: addLine,
              oldLineNumber: deleteLine ? (deleteLine.oldLineNumber ?? oldLineNum + k) : undefined,
              newLineNumber: addLine ? (addLine.newLineNumber ?? newLineNum + k) : undefined,
              oldLineOriginalIndex: deleteLine ? deleteStartIndex + k : undefined,
              newLineOriginalIndex: addLine ? addStartIndex + k : undefined,
              wordLevelDiff,
            });
          }

          oldLineNum += deleteLines.length;
          newLineNum += addLines.length;
          i = j;
        } else if (line.type === 'add') {
          result.push({
            newLine: line,
            newLineNumber: line.newLineNumber ?? newLineNum,
            newLineOriginalIndex: i,
          });
          newLineNum++;
          i++;
        }
      }

      return result;
    },
    [chunk.oldStart, chunk.newStart],
  );

  const sideBySideLines = useMemo(
    () => convertToSideBySide(chunk.lines),
    [chunk.lines, convertToSideBySide],
  );

  return (
    <div className="bg-github-bg-primary overflow-hidden">
      <table className="w-full table-fixed border-collapse font-mono text-sm leading-5">
        <tbody>
          {sideBySideLines.map((sideLine, index) => {
            const oldThreads = sideLine.oldLineNumber
              ? threadsOnLine(threads, sideLine.oldLineNumber, 'old')
              : [];
            const newThreads = sideLine.newLineNumber
              ? threadsOnLine(threads, sideLine.newLineNumber, 'new')
              : [];
            const allThreads = [...oldThreads, ...newThreads];

            // Use the stored original indices
            const oldLineOriginalIndex = sideLine.oldLineOriginalIndex ?? -1;
            const newLineOriginalIndex = sideLine.newLineOriginalIndex ?? -1;

            // Check if the current side's line matches the cursor position
            const isHighlighted = (() => {
              if (!cursor) return false;

              // Only highlight the line on the current side
              if (cursor.side === 'left' && oldLineOriginalIndex >= 0) {
                return (
                  cursor.chunkIndex === chunkIndex && cursor.lineIndex === oldLineOriginalIndex
                );
              } else if (cursor.side === 'right' && newLineOriginalIndex >= 0) {
                return (
                  cursor.chunkIndex === chunkIndex && cursor.lineIndex === newLineOriginalIndex
                );
              }

              return false;
            })();

            // Generate IDs for navigation with side suffix
            const oldLineNavId =
              oldLineOriginalIndex >= 0
                ? `file-${fileIndex}-chunk-${chunkIndex}-line-${oldLineOriginalIndex}-left`
                : undefined;
            const newLineNavId =
              newLineOriginalIndex >= 0
                ? `file-${fileIndex}-chunk-${chunkIndex}-line-${newLineOriginalIndex}-right`
                : undefined;

            // Determine which cell to highlight
            const highlightOldCell = isHighlighted && cursor?.side === 'left';
            const highlightNewCell = isHighlighted && cursor?.side === 'right';

            const cellHighlightClass = 'keyboard-cursor';
            const oldSelection = sideLine.oldLineNumber
              ? {
                  side: 'old' as const,
                  lineNumber: sideLine.oldLineNumber,
                }
              : null;
            const newSelection = sideLine.newLineNumber
              ? {
                  side: 'new' as const,
                  lineNumber: sideLine.newLineNumber,
                }
              : null;

            return (
              <React.Fragment key={index}>
                <tr
                  data-diff-line-row="true"
                  data-new-line={sideLine.newLineNumber || undefined}
                  className="group cursor-pointer"
                  onClick={(e) => {
                    const target = e.target;
                    if (!(target instanceof HTMLElement)) return;
                    if (e.shiftKey) {
                      e.preventDefault();
                    }
                    handleRowClick({
                      isShiftClick: e.shiftKey,
                      target,
                      sideLine,
                    });
                  }}
                  onMouseEnter={(e) => {
                    const target = e.target;
                    if (!(target instanceof HTMLElement)) return;
                    const isInOldSide =
                      target.closest('td:nth-child(1)') || target.closest('td:nth-child(2)');
                    const isInNewSide =
                      target.closest('td:nth-child(3)') || target.closest('td:nth-child(4)');

                    if (isInOldSide && sideLine.oldLineNumber) {
                      setHoveredLine({
                        side: 'old',
                        lineNumber: sideLine.oldLineNumber,
                      });
                    } else if (isInNewSide && sideLine.newLineNumber) {
                      setHoveredLine({
                        side: 'new',
                        lineNumber: sideLine.newLineNumber,
                      });
                    }
                  }}
                  onMouseMove={(e) => {
                    const target = e.target;
                    if (!(target instanceof HTMLElement)) return;
                    const isInOldSide =
                      target.closest('td:nth-child(1)') || target.closest('td:nth-child(2)');
                    const isInNewSide =
                      target.closest('td:nth-child(3)') || target.closest('td:nth-child(4)');

                    // Update hover state based on mouse position
                    if (isInOldSide && sideLine.oldLineNumber) {
                      if (
                        hoveredLine?.side !== 'old' ||
                        hoveredLine?.lineNumber !== sideLine.oldLineNumber
                      ) {
                        setHoveredLine({
                          side: 'old',
                          lineNumber: sideLine.oldLineNumber,
                        });
                      }
                    } else if (isInNewSide && sideLine.newLineNumber) {
                      if (
                        hoveredLine?.side !== 'new' ||
                        hoveredLine?.lineNumber !== sideLine.newLineNumber
                      ) {
                        setHoveredLine({
                          side: 'new',
                          lineNumber: sideLine.newLineNumber,
                        });
                      }
                    }

                    // Handle dragging
                    const draggedTo =
                      dragRange?.side === 'old' ? sideLine.oldLineNumber : sideLine.newLineNumber;
                    if (dragRange && draggedTo) dragTo(draggedTo);
                  }}
                  onMouseLeave={() => setHoveredLine(null)}
                >
                  {/* Old side */}
                  <td
                    id={oldLineNavId}
                    className={`w-[var(--line-number-width)] min-w-[var(--line-number-width)] max-w-[var(--line-number-width)] px-2 text-right text-github-text-muted bg-github-bg-secondary border-r border-github-border select-none align-top relative overflow-visible ${highlightOldCell ? cellHighlightClass : ''}`}
                  >
                    <span className="relative">{sideLine.oldLineNumber || ''}</span>
                    {hoveredLine?.side === 'old' &&
                      hoveredLine?.lineNumber === sideLine.oldLineNumber && (
                        <CommentButton
                          onMouseDown={(e) => handleCommentButtonMouseDown(e, oldSelection)}
                        />
                      )}
                  </td>
                  <td
                    className={`w-1/2 p-0 align-top border-r border-github-border relative ${getSideBySideLineClass(sideLine.oldLine, isExpandedLine(sideLine.oldLine))} ${getSelectedLineStyle('old', sideLine)} ${highlightOldCell ? cellHighlightClass : ''}`}
                  >
                    {sideLine.oldLine && (
                      <div className="flex items-center relative min-h-[20px] px-3">
                        {sideLine.wordLevelDiff ? (
                          <WordLevelDiffHighlighter
                            segments={sideLine.wordLevelDiff.oldSegments}
                            className="flex-1 text-github-text-primary whitespace-pre-wrap break-all overflow-wrap-break-word select-text"
                          />
                        ) : (
                          <EnhancedPrismSyntaxHighlighter
                            code={sideLine.oldLine.content}
                            className="flex-1 text-github-text-primary whitespace-pre-wrap break-all overflow-wrap-break-word select-text [&_pre]:m-0 [&_pre]:p-0 [&_pre]:!bg-transparent [&_pre]:font-inherit [&_pre]:text-inherit [&_pre]:leading-inherit [&_code]:!bg-transparent [&_code]:font-inherit [&_code]:text-inherit [&_code]:leading-inherit"
                            syntaxTheme={syntaxTheme}
                            filename={filename}
                            precomputedTokens={getProcomputedTokens(
                              getOldTokens,
                              sideLine.oldLine.oldLineNumber,
                            )}
                          />
                        )}
                      </div>
                    )}
                  </td>

                  {/* New side */}
                  <td
                    id={newLineNavId}
                    className={`w-[var(--line-number-width)] min-w-[var(--line-number-width)] max-w-[var(--line-number-width)] px-2 text-right text-github-text-muted bg-github-bg-secondary border-r border-github-border select-none align-top relative overflow-visible ${highlightNewCell ? cellHighlightClass : ''}`}
                  >
                    <span className="relative">{sideLine.newLineNumber || ''}</span>
                    {hoveredLine?.side === 'new' &&
                      hoveredLine?.lineNumber === sideLine.newLineNumber && (
                        <CommentButton
                          onMouseDown={(e) => handleCommentButtonMouseDown(e, newSelection)}
                        />
                      )}
                  </td>
                  <td
                    className={`w-1/2 p-0 align-top relative ${getSideBySideLineClass(sideLine.newLine, isExpandedLine(sideLine.newLine))} ${getSelectedLineStyle('new', sideLine)} ${highlightNewCell ? cellHighlightClass : ''}`}
                  >
                    {sideLine.newLine && (
                      <div className="flex items-center relative min-h-[20px] px-3">
                        {sideLine.wordLevelDiff ? (
                          <WordLevelDiffHighlighter
                            segments={sideLine.wordLevelDiff.newSegments}
                            className="flex-1 text-github-text-primary whitespace-pre-wrap break-all overflow-wrap-break-word select-text"
                          />
                        ) : (
                          <EnhancedPrismSyntaxHighlighter
                            code={sideLine.newLine.content}
                            className="flex-1 text-github-text-primary whitespace-pre-wrap break-all overflow-wrap-break-word select-text [&_pre]:m-0 [&_pre]:p-0 [&_pre]:!bg-transparent [&_pre]:font-inherit [&_pre]:text-inherit [&_pre]:leading-inherit [&_code]:!bg-transparent [&_code]:font-inherit [&_code]:text-inherit [&_code]:leading-inherit"
                            syntaxTheme={syntaxTheme}
                            filename={filename}
                            precomputedTokens={getProcomputedTokens(
                              getNewTokens,
                              sideLine.newLine.newLineNumber,
                            )}
                          />
                        )}
                      </div>
                    )}
                  </td>
                </tr>

                {/* Comment threads row */}
                {allThreads.length > 0 && (
                  <tr className="bg-github-bg-secondary">
                    <td colSpan={4} className="p-0 border-t border-github-border">
                      {allThreads.map((thread) => {
                        const threadSide = thread.side || 'new';
                        let layout: 'left' | 'right' | 'full';

                        if (threadSide === 'old' && sideLine.oldLineNumber) {
                          layout = 'left';
                        } else if (threadSide === 'new' && sideLine.newLineNumber) {
                          layout = 'right';
                        } else {
                          layout = getCommentLayout(sideLine);
                        }

                        return (
                          <div
                            key={thread.id}
                            className={`flex ${
                              layout === 'left'
                                ? 'justify-start'
                                : layout === 'right'
                                  ? 'justify-end'
                                  : 'justify-center'
                            }`}
                          >
                            <div className={`${layout === 'full' ? 'w-full' : 'w-1/2'}`}>
                              <div className="m-2 mx-3">
                                <CommentThreadCard
                                  thread={thread}
                                  showAuthorBadges={showAuthorBadges}
                                  onRemoveThread={onRemoveThread}
                                  onReplyToThread={onReplyToThread}
                                  onRemoveMessage={onRemoveMessage}
                                  onUpdateMessage={onUpdateMessage}
                                  syntaxTheme={syntaxTheme}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </td>
                  </tr>
                )}

                {/* Comment form row */}
                {commentRange &&
                  commentRange.end ===
                    (commentRange.side === 'old'
                      ? sideLine.oldLineNumber
                      : sideLine.newLineNumber) && (
                    <tr className="bg-github-bg-secondary">
                      <td colSpan={4} className="p-0">
                        <div
                          className={`flex ${commentRange.side === 'old' ? 'justify-start' : 'justify-end'}`}
                        >
                          <div className={`w-1/2`}>
                            <CommentForm {...formProps} syntaxTheme={syntaxTheme} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
