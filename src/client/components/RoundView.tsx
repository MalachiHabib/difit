import { useEffect, useState } from 'react';

import type { CommentThread, DiffFile } from '../../types/diff';
import type { MergedChunk } from '../hooks/useExpandedLines';
import { splitRounds, type Round, type ThreadHistory } from '../hooks/useRounds';

/** One round's own diff: what changed between its send and the next one, or now. */
export function useRoundDiff(
  getApiUrl: (path: string) => string,
  n: number | null,
  diffVersion: unknown,
) {
  const [files, setFiles] = useState<{ n: number; files: DiffFile[] } | null>(null);
  useEffect(() => {
    if (n === null) return;
    let cancelled = false;
    void fetch(getApiUrl(`/api/rounds/${n}/diff`))
      .then((response) => (response.ok ? response.json() : { files: [] }))
      .then((data: { files?: DiffFile[] }) => {
        if (!cancelled) setFiles({ n, files: data.files ?? [] });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, n, diffVersion]);
  return files && files.n === n ? files.files : null;
}

/** A round's diff has no hidden context to open: each hunk shows as it came. */
export function asMergedChunks(file: DiffFile): MergedChunk[] {
  return file.chunks.map((chunk, index) => ({
    ...chunk,
    originalIndices: [index],
    hiddenLinesBefore: 0,
    hiddenLinesAfter: 0,
  }));
}

/**
 * The comments that took part in a round, by file, each on its lines as they were when the round
 * closed, so they sit on the round's own diff.
 */
export function roundThreadsByFile(
  threads: CommentThread[],
  rounds: Round[],
  histories: Record<string, ThreadHistory>,
  n: number,
) {
  const content = splitRounds(threads, rounds).contents.find((c) => c.round.n === n);
  const byFile = new Map<string, CommentThread[]>();
  for (const { thread, sent, replies } of content?.threads ?? []) {
    const at = histories[thread.id]?.at[n];
    // Only this round's messages, after the comment that started the thread.
    const inRound = new Set([...sent, ...replies].map((message) => message.id));
    const messages = thread.messages.filter(
      (message, index) => index === 0 || inRound.has(message.id),
    );
    const placed: CommentThread = {
      ...thread,
      messages,
      ...(at
        ? { line: at.start === at.end ? at.start : ([at.start, at.end] as [number, number]) }
        : {}),
    };
    byFile.set(thread.file, [...(byFile.get(thread.file) ?? []), placed]);
  }
  return byFile;
}
