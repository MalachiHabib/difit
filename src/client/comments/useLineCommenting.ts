import type { CommentThread } from '../types';
import { useCallback, useContext, useEffect, useState, type MouseEvent } from 'react';

import type { DiffLine, DiffSide, LineNumber, LineSelection } from '../../types/diff';
import { LookContext } from '../looks/LookContext';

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
  commentTrigger?: CommentTrigger | null;
  onCommentTriggerHandled?: () => void;
  placeOf: (line: DiffLine) => LineSelection | null;
};

export function threadsOnLine(threads: CommentThread[], lineNumber: number, side: DiffSide) {
  return threads.filter((thread) => {
    const line = Array.isArray(thread.line) ? thread.line[1] : thread.line;
    return line === lineNumber && (!thread.side || thread.side === side);
  });
}

const rangeOf = (a: number, b: number): LineNumber =>
  a === b ? a : [Math.min(a, b), Math.max(a, b)];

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

  useEffect(() => {
    const line = commentTrigger ? lines[commentTrigger.lineIndex] : undefined;
    if (!line || !(line.newLineNumber || line.oldLineNumber)) return;
    const place = placeOf(line);
    if (place) setCommentingLine(place);
    onCommentTriggerHandled?.();
  }, [commentTrigger, lines, onCommentTriggerHandled, placeOf]);

  const toggleComment = useCallback(
    (side: DiffSide, lineNumber: LineNumber) => {
      const isOpen = commentingLine?.side === side && commentingLine.lineNumber === lineNumber;
      setCommentingLine(isOpen ? null : { side, lineNumber });
    },
    [commentingLine],
  );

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

  const dragTo = (lineNumber: number) =>
    setDrag((current) =>
      current && current.end !== lineNumber ? { ...current, end: lineNumber } : current,
    );

  useEffect(() => {
    if (!drag) return undefined;

    const handleGlobalMouseUp = () => {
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
  const handleLook =
    openLook && filename && commentRange?.side === 'new'
      ? (question: string) => {
          const { start, end } = commentRange;
          openLook({ file: filename, start, end }, question);
        }
      : undefined;

  return {
    dragRange: drag && {
      side: drag.side,
      start: Math.min(drag.start, drag.end),
      end: Math.max(drag.start, drag.end),
    },
    commentRange,
    setSelectionAnchor,
    openRangeComment,
    handleCommentButtonMouseDown,
    dragTo,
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
