import { useMemo } from 'react';

import { WHOLE_REVIEW } from '../../review/comments';
import { isPlanPath } from '../../review/commentText';
import type { Comment, Round } from '../../review/model';
import type { DiffFile } from '../../types/diff';
import type { CommentThread } from '../types';
import { addressedComments, askPlace } from '../utils/askReview';
import { hasMultipleCommentAuthors } from '../utils/commentAuthors';
import { getNewMessageIds, isUnsent } from '../utils/commentFreshness';
import { buildFileLineIndex, isOutdated } from '../utils/outdatedComments';
import { splitRounds } from '../utils/rounds';
import { agentNotes } from '../utils/threadTurn';
import type { useThreadHistories } from './useRounds';

interface UseReviewThreadsOptions {
  comments: Comment[];
  threadHistories: ReturnType<typeof useThreadHistories>;
  rounds: Round[];
  navigableFiles: DiffFile[];
  filesByPath: Map<string, DiffFile>;
  widgetFilePaths: Set<string>;
}

/** The comments as the page shows them: on the lines they're about now, by file and by round. */
export function useReviewThreads({
  comments,
  threadHistories,
  rounds,
  navigableFiles,
  filesByPath,
  widgetFilePaths,
}: UseReviewThreadsOptions) {
  const fileLineIndexByPath = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildFileLineIndex>>();
    navigableFiles.forEach((file) => {
      map.set(file.path, buildFileLineIndex(file));
    });
    return map;
  }, [navigableFiles]);

  const latest = rounds.at(-1)?.n ?? 0;
  const normalizedThreads = useMemo<CommentThread[]>(
    () =>
      comments.map(({ id, on, code, messages }) => {
        const written =
          on === 'review' ? { file: WHOLE_REVIEW, side: 'new' as const, start: 1, end: 1 } : on;
        // A comment stays on the code it was written about as lines move above or inside it.
        const pinned = threadHistories[id];
        const place = pinned ? { ...written, start: pinned.start, end: pinned.end } : written;
        const newMessageIds = getNewMessageIds(messages, latest);
        // Plan, general and diagram comments have no file in the diff, so they never go out of date.
        const isInDiff =
          on !== 'review' && !isPlanPath(place.file) && !widgetFilePaths.has(place.file);
        return {
          id,
          file: place.file,
          line: place.start === place.end ? place.start : [place.start, place.end],
          side: place.side,
          codeContent: code,
          isOutdated: isInDiff && isOutdated(place, code, fileLineIndexByPath.get(place.file)),
          isNew: newMessageIds.length > 0,
          newMessageIds,
          isUnsent: isUnsent(messages.at(-1)),
          // Removed lines say where they were, never a line number that's now other code.
          wasAt:
            pinned?.removedIn === undefined
              ? undefined
              : askPlace(place.file, pinned, pinned.removedIn).text,
          messages,
        };
      }),
    [comments, threadHistories, fileLineIndexByPath, widgetFilePaths, latest],
  );
  const showAuthorBadges = useMemo(
    () => hasMultipleCommentAuthors(normalizedThreads.flatMap((thread) => thread.messages)),
    [normalizedThreads],
  );
  const split = useMemo(() => splitRounds(normalizedThreads, rounds), [normalizedThreads, rounds]);
  const wholeChangeNotes = useMemo(() => agentNotes(normalizedThreads), [normalizedThreads]);
  const threadsByFile = useMemo(() => {
    const map = new Map<string, CommentThread[]>();
    normalizedThreads.forEach((thread) => {
      const entry = map.get(thread.file);
      if (entry) {
        entry.push(thread);
      } else {
        map.set(thread.file, [thread]);
      }
    });
    return map;
  }, [normalizedThreads]);

  // A comment that has been dealt with leaves only its bar in the gutter, which opens it. In a
  // deleted file there's no line to put the bar on.
  const addressed = useMemo(
    () =>
      addressedComments(split, threadHistories).filter(({ part }) => {
        const file = filesByPath.get(part.thread.file);
        return file !== undefined && file.status !== 'deleted';
      }),
    [split, threadHistories, filesByPath],
  );
  const { cardThreads, cardsByFile } = useMemo(() => {
    const done = new Set(addressed.map(({ part }) => part.thread.id));
    const hasCard = (thread: CommentThread) => !done.has(thread.id);
    return {
      cardThreads: normalizedThreads.filter(hasCard),
      cardsByFile: new Map(
        [...threadsByFile].map(([path, fileThreads]) => [path, fileThreads.filter(hasCard)]),
      ),
    };
  }, [normalizedThreads, threadsByFile, addressed]);

  return {
    normalizedThreads,
    showAuthorBadges,
    split,
    wholeChangeNotes,
    threadsByFile,
    addressed,
    cardThreads,
    cardsByFile,
  };
}
