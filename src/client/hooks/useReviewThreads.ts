import { useMemo } from 'react';

import type { CommentThread, DiffCommentThread, DiffFile } from '../../types/diff';
import { GENERAL_THREAD_PATH, isPlanThreadPath } from '../../utils/commentFormatting';
import { addressedComments, askPlace } from '../utils/askReview';
import { hasMultipleCommentAuthors } from '../utils/commentAuthors';
import { getNewMessageIds, isUnsent } from '../utils/commentFreshness';
import { buildFileLineIndex, isThreadOutdated } from '../utils/outdatedComments';
import { agentNotes } from '../utils/threadTurn';
import { splitRounds, type useRounds, type useThreadHistories } from './useRounds';

interface UseReviewThreadsOptions {
  threads: DiffCommentThread[];
  threadHistories: ReturnType<typeof useThreadHistories>;
  rounds: ReturnType<typeof useRounds>['rounds'];
  lastSubmittedAt: string | null | undefined;
  navigableFiles: DiffFile[];
  filesByPath: Map<string, DiffFile>;
  widgetFilePaths: Set<string>;
}

/** The comments as the page shows them: on the lines they're about now, by file and by round. */
export function useReviewThreads({
  threads,
  threadHistories,
  rounds,
  lastSubmittedAt,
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

  const normalizedThreads = useMemo<CommentThread[]>(
    () =>
      threads.map((written) => {
        // A comment stays on the code it was written about as lines move above or inside it.
        const pinned = threadHistories[written.id];
        const thread: DiffCommentThread =
          pinned && written.position.side !== 'old'
            ? {
                ...written,
                position: {
                  ...written.position,
                  line:
                    pinned.start === pinned.end
                      ? pinned.start
                      : { start: pinned.start, end: pinned.end },
                },
              }
            : written;
        const newMessageIds = getNewMessageIds(thread.messages, lastSubmittedAt);
        return {
          id: thread.id,
          file: thread.filePath,
          line:
            typeof thread.position.line === 'number'
              ? thread.position.line
              : ([thread.position.line.start, thread.position.line.end] as [number, number]),
          side: thread.position.side,
          createdAt: thread.createdAt,
          updatedAt: thread.updatedAt,
          codeContent: thread.codeSnapshot?.content,
          // Plan, general and diagram source threads have no file in the diff, so they never go out of date.
          isOutdated:
            !isPlanThreadPath(thread.filePath) &&
            thread.filePath !== GENERAL_THREAD_PATH &&
            !widgetFilePaths.has(thread.filePath) &&
            isThreadOutdated(thread, fileLineIndexByPath.get(thread.filePath)),
          isNew: newMessageIds.length > 0,
          newMessageIds,
          isUnsent: isUnsent(thread.messages.at(-1), lastSubmittedAt),
          // Removed lines say where they were, never a line number that's now other code.
          wasAt:
            pinned?.removedIn === undefined
              ? undefined
              : askPlace(thread.filePath, pinned, pinned.removedIn).text,
          messages: thread.messages,
          category: thread.category,
          tags: thread.tags,
        };
      }),
    [threads, threadHistories, fileLineIndexByPath, widgetFilePaths, lastSubmittedAt],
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
