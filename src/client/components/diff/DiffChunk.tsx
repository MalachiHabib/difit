import type { CommentThread } from '../../types';
import React, { useState, useMemo, memo } from 'react';

import {
  type DiffChunk as DiffChunkType,
  type DiffLine,
  type DiffSide,
  type LineNumber,
  type DiffViewMode,
  type LineSelection,
} from '../../../types/diff';
import { DEFAULT_DIFF_VIEW_MODE } from '../../utils/diffMode';
import { type CursorPosition } from '../../hooks/keyboardNavigation';
import {
  threadsOnLine,
  useLineCommenting,
  type CommentTrigger,
} from '../../hooks/useLineCommenting';
import {
  computeWordLevelDiff,
  shouldComputeWordDiff,
  type DiffSegment,
} from '../../utils/wordLevelDiff';

import { CommentForm } from '../comments/CommentForm';
import { CommentThreadCard } from '../comments/CommentThreadCard';
import { DiffLineRow } from './DiffLineRow';
import type { AppearanceSettings } from '../../utils/appearanceSettings';
import { SideBySideDiffChunk } from './SideBySideDiffChunk';

interface DiffChunkProps {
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
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => Promise<void>;
  mode?: DiffViewMode;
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
  /** The chunk is a whole file: plain source in one column, whatever the diff layout. */
  isWholeFile?: boolean;
}

// Every line has one row, so a comment asked for on it goes there.
const placeOf = (line: DiffLine): LineSelection | null => {
  const lineNumber = line.newLineNumber || line.oldLineNumber;
  return lineNumber ? { side: line.type === 'delete' ? 'old' : 'new', lineNumber } : null;
};

/** One chunk of a diff, in the layout the reviewer chose. */
export const DiffChunk = memo(function DiffChunk({
  mode = DEFAULT_DIFF_VIEW_MODE,
  isWholeFile = false,
  ...props
}: DiffChunkProps) {
  if (mode === 'split' && !isWholeFile) return <SideBySideDiffChunk {...props} />;
  return <UnifiedDiffChunk {...props} mode={mode} isWholeFile={isWholeFile} />;
});

function UnifiedDiffChunk({
  chunk,
  chunkIndex,
  threads,
  showAuthorBadges = false,
  onAddComment,
  onRemoveThread,
  onReplyToThread,
  onRemoveMessage,
  onUpdateMessage,
  mode,
  syntaxTheme,
  cursor = null,
  fileIndex = 0,
  onLineClick,
  commentTrigger,
  onCommentTriggerHandled,
  filename,
  isWholeFile = false,
}: DiffChunkProps) {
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
  const [hoveredLine, setHoveredLine] = useState<number | null>(null);

  const getSelectedLineStyle = (lineNumber: number | undefined, side: DiffSide): string => {
    if (!lineNumber) {
      return '';
    }

    // Show selection during drag, on either side: the two share one column
    if (dragRange && lineNumber >= dragRange.start && lineNumber <= dragRange.end) {
      const first = lineNumber === dragRange.start ? ' drag-selected-first' : '';
      const last = lineNumber === dragRange.end ? ' drag-selected-last' : '';
      return `drag-selected${first}${last}`;
    }

    // Show selection for existing comment
    if (
      commentRange?.side === side &&
      lineNumber >= commentRange.start &&
      lineNumber <= commentRange.end
    ) {
      return 'comment-selected';
    }

    return '';
  };

  // Compute word-level diff for unified mode
  // Maps line index to diff segments for that line
  const wordLevelDiffMap = useMemo(() => {
    const map = new Map<number, DiffSegment[]>();
    const lines = chunk.lines;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line) {
        i++;
        continue;
      }

      if (line.type === 'delete') {
        // Look ahead for corresponding add lines
        let j = i + 1;
        while (j < lines.length && lines[j]?.type === 'delete') {
          j++;
        }

        const deleteLines = lines.slice(i, j);
        const deleteStartIndex = i;
        const addLines: { line: DiffLine; index: number }[] = [];

        while (j < lines.length && lines[j]?.type === 'add') {
          const addLine = lines[j];
          if (addLine) {
            addLines.push({ line: addLine, index: j });
          }
          j++;
        }

        // Pair delete and add lines and compute word-level diff
        const maxLines = Math.max(deleteLines.length, addLines.length);
        for (let k = 0; k < maxLines; k++) {
          const deleteLine = deleteLines[k];
          const addLineInfo = addLines[k];

          if (deleteLine && addLineInfo) {
            if (shouldComputeWordDiff(deleteLine.content, addLineInfo.line.content)) {
              const wordLevelDiff = computeWordLevelDiff(
                deleteLine.content,
                addLineInfo.line.content,
              );
              map.set(deleteStartIndex + k, wordLevelDiff.oldSegments);
              map.set(addLineInfo.index, wordLevelDiff.newSegments);
            }
          }
        }

        i = j;
      } else {
        i++;
      }
    }

    return map;
  }, [chunk.lines]);

  const columnCount = isWholeFile ? 2 : 3;

  return (
    <div className="bg-github-bg-primary">
      <table className="w-full table-fixed border-collapse font-mono text-sm leading-5">
        <tbody>
          {chunk.lines.map((line, index) => {
            const currentLineNumber = line.newLineNumber || line.oldLineNumber || 0;
            const currentLineSide: DiffSide = line.type === 'delete' ? 'old' : 'new';
            // Determine which line number and side to use for fetching comments
            // Delete lines: use oldLineNumber and 'old' side
            // Add/normal lines: use newLineNumber and 'new' side
            const commentLineNumber =
              line.type === 'delete' ? line.oldLineNumber : line.newLineNumber;
            const commentSide: DiffSide = line.type === 'delete' ? 'old' : 'new';
            const lineThreads = commentLineNumber
              ? threadsOnLine(threads, commentLineNumber, commentSide)
              : [];
            // Generate ID for all lines to match the format used in useKeyboardNavigation
            const baseLineId = `file-${fileIndex}-chunk-${chunkIndex}-line-${index}`;
            // Keyboard navigation in the split layout looks for a side suffix; a whole file has
            // one column, so it answers to both.
            const isSplitWholeFile = isWholeFile && mode === 'split';
            const lineId = isSplitWholeFile ? `${baseLineId}-right` : baseLineId;
            const isCurrentLine =
              cursor && cursor.chunkIndex === chunkIndex && cursor.lineIndex === index;
            const selection = commentLineNumber
              ? { side: commentSide, lineNumber: commentLineNumber }
              : null;

            return (
              <React.Fragment key={index}>
                <DiffLineRow
                  line={line}
                  index={index}
                  lineId={lineId}
                  isCurrentLine={isCurrentLine || false}
                  hoveredLineIndex={hoveredLine}
                  selectedLineStyle={getSelectedLineStyle(
                    line.newLineNumber || line.oldLineNumber,
                    line.type === 'delete' ? 'old' : 'new',
                  )}
                  onMouseEnter={() => {
                    setHoveredLine(index);
                  }}
                  onMouseLeave={() => setHoveredLine(null)}
                  onMouseMove={() => {
                    if (currentLineNumber) dragTo(currentLineNumber);
                  }}
                  onCommentButtonMouseDown={(e) => handleCommentButtonMouseDown(e, selection)}
                  syntaxTheme={syntaxTheme}
                  filename={filename}
                  diffSegments={wordLevelDiffMap.get(index)}
                  isWholeFile={isWholeFile}
                  anchorIds={isSplitWholeFile ? [`${baseLineId}-left`] : undefined}
                  onClick={(e) => {
                    // Determine the side based on line type for unified mode
                    const side = line.type === 'delete' ? 'left' : 'right';
                    if (e.shiftKey) {
                      e.preventDefault();
                    }
                    if (selection && e.shiftKey) {
                      openRangeComment(selection);
                      return;
                    }
                    if (selection) setSelectionAnchor(selection);
                    onLineClick?.(fileIndex, chunkIndex, index, side);
                  }}
                />

                {lineThreads.map((thread) => (
                  <tr key={thread.id} className="bg-github-bg-secondary">
                    <td colSpan={columnCount} className="p-0 border-t border-github-border">
                      <div className="flex justify-center">
                        <div className="w-full m-2 mx-4">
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
                    </td>
                  </tr>
                ))}

                {commentRange?.side === currentLineSide &&
                  commentRange.end === currentLineNumber && (
                    <tr className="bg-[var(--bg-secondary)]">
                      <td colSpan={columnCount} className="p-0">
                        <div className="flex justify-center">
                          <div className="w-full">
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
