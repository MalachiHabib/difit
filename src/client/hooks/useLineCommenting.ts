import { useCallback, useContext, useEffect, useState, type MouseEvent } from 'react';

import type {
  CommentThread,
  DiffLine,
  DiffSide,
  LineNumber,
  LineSelection,
} from '../../types/diff';
import { LookContext } from '../contexts/LookContext';

export type CommentTrigger = {
  fileIndex: number;
  chunkIndex: number;
  lineIndex: number;
};

type Options = {
  lines: DiffLine[];
  filename?: string;
  onAddComment: (
    line: LineNumber,
    body: string,
    codeContent?: string,
    side?: DiffSide,
  ) => Promise<void>;
  /** The line a comment was asked for from the keyboard. */
  commentTrigger?: CommentTrigger | null;
  onCommentTriggerHandled?: () => void;
  /** Where a comment asked for on a line goes, or null when the layout takes none there. Must keep its identity between renders. */
  placeOf: (line: DiffLine) => LineSelection | null;
};

/** Gets the threads that sit under a line, oldest first. A range sits under its last line. */
export function threadsOnLine(threads: CommentThread[], lineNumber: number, side: DiffSide) {
  return threads
    .filter((thread) => {
      const line = Array.isArray(thread.line) ? thread.line[1] : thread.line;
      return line === lineNumber && (!thread.side || thread.side === side);
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const rangeOf = (a: number, b: number): LineNumber =>
  a === b ? a : [Math.min(a, b), Math.max(a, b)];

/**
 * Picks the lines a new comment goes on: from the + button, a drag over several lines, a
 * shift-click from the last line clicked, or the keyboard. The layout decides what each row means.
 */
export function useLineCommenting({
  lines,
  filename,
  onAddComment,
  commentTrigger,
  onCommentTriggerHandled,
  placeOf,
}: Options) {
  const [drag, setDrag] = useState<{ side: DiffSide; start: number; end: number } | null>(null);
  const [commentingLine, setCommentingLine] = useState<{
    side: DiffSide;
    lineNumber: LineNumber;
  } | null>(null);
  const [selectionAnchor, setSelectionAnchor] = useState<LineSelection | null>(null);

  // Handle comment trigger from keyboard navigation
  useEffect(() => {
    const line = commentTrigger ? lines[commentTrigger.lineIndex] : undefined;
    if (!line || !(line.newLineNumber || line.oldLineNumber)) return;
    const place = placeOf(line);
    if (place) setCommentingLine(place);
    // Spent even where the layout takes no comment, so a reload can't fire it on another line.
    onCommentTriggerHandled?.();
  }, [commentTrigger, lines, onCommentTriggerHandled, placeOf]);

  const toggleComment = useCallback(
    (side: DiffSide, lineNumber: LineNumber) => {
      const isOpen = commentingLine?.side === side && commentingLine.lineNumber === lineNumber;
      setCommentingLine(isOpen ? null : { side, lineNumber });
    },
    [commentingLine],
  );

  /** Comments on the lines from the last one clicked to this one, or on this one alone. */
  const openRangeComment = (selection: LineSelection) => {
    const from = selectionAnchor?.side === selection.side ? selectionAnchor : selection;
    toggleComment(selection.side, rangeOf(from.lineNumber, selection.lineNumber));
    setSelectionAnchor(selection);
  };

  const handleCommentButtonMouseDown = (
    event: MouseEvent<HTMLButtonElement>,
    selection: LineSelection | null,
  ) => {
    event.stopPropagation();
    if (event.shiftKey) event.preventDefault();
    if (!selection) return;
    if (event.shiftKey) {
      openRangeComment(selection);
      return;
    }
    const { side, lineNumber } = selection;
    setSelectionAnchor(selection);
    setDrag({ side, start: lineNumber, end: lineNumber });
  };

  /** Stretches the drag to a line, on the side it started on. */
  const dragTo = (lineNumber: number) =>
    setDrag((current) =>
      current && current.end !== lineNumber ? { ...current, end: lineNumber } : current,
    );

  // Global mouse up handler for drag selection: commit the selection wherever
  // the mouse is released, not only on the comment button itself
  useEffect(() => {
    if (!drag) return undefined;

    const handleGlobalMouseUp = () => {
      // Defer so the click event fired after mouseup doesn't immediately
      // close the newly opened (still empty) comment form
      setTimeout(() => {
        toggleComment(drag.side, rangeOf(drag.start, drag.end));
        setDrag(null);
      }, 0);
    };

    document.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
      document.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [drag, toggleComment]);

  const commentRange = commentingLine && {
    side: commentingLine.side,
    start: Array.isArray(commentingLine.lineNumber)
      ? commentingLine.lineNumber[0]
      : commentingLine.lineNumber,
    end: Array.isArray(commentingLine.lineNumber)
      ? commentingLine.lineNumber[1]
      : commentingLine.lineNumber,
  };

  // The code on the selected lines, for a suggestion to start from
  const getSelectedCode = () => {
    if (!commentRange) return '';
    const { side, start, end } = commentRange;
    const numberOf = (line: DiffLine) => (side === 'old' ? line.oldLineNumber : line.newLineNumber);
    if (start === end) return lines.find((line) => numberOf(line) === start)?.content ?? '';
    return lines
      .filter((line) => {
        const lineNumber = numberOf(line);
        return lineNumber !== undefined && lineNumber >= start && lineNumber <= end;
      })
      .map((line) => line.content ?? '')
      .join('\n');
  };
  const selectedCode = getSelectedCode();

  const openLook = useContext(LookContext);
  // Removed lines aren't in the code any more, so there's nothing to look at.
  const handleLook =
    openLook && filename && commentRange?.side === 'new'
      ? (question: string) => {
          const { start, end } = commentRange;
          openLook({ file: filename, start, end }, question);
        }
      : undefined;

  return {
    /** The lines being dragged over, lowest first. */
    dragRange: drag && {
      side: drag.side,
      start: Math.min(drag.start, drag.end),
      end: Math.max(drag.start, drag.end),
    },
    /** The lines the open comment form is about. The form goes under the last one. */
    commentRange,
    setSelectionAnchor,
    openRangeComment,
    handleCommentButtonMouseDown,
    dragTo,
    /** What the open comment form needs. */
    formProps: {
      onSubmit: async (body: string) => {
        if (!commentingLine) return;
        await onAddComment(commentingLine.lineNumber, body, selectedCode, commentingLine.side);
        setCommentingLine(null);
      },
      onCancel: () => setCommentingLine(null),
      onLook: handleLook,
      selectedCode,
      filename,
    },
  };
}
