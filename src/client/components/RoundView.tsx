import { Radio } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { CommentThread, DiffFile } from '../../types/diff';
import type { MergedChunk } from '../hooks/useExpandedLines';
import {
  splitRounds,
  type Round,
  type RoundChanges,
  type RoundContent,
  type ThreadHistory,
} from '../hooks/useRounds';

import { CommentBodyRenderer } from './CommentBodyRenderer';
import {
  AgentSays,
  ChangeTotals,
  Fact,
  plural,
  RoundDiagrams,
  RoundNotes,
  timeOf,
  useRoundChanges,
} from './RoundParts';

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
  for (const { thread } of content?.threads ?? []) {
    const at = histories[thread.id]?.at[n];
    const placed: CommentThread = at
      ? { ...thread, line: at.start === at.end ? at.start : [at.start, at.end] }
      : thread;
    byFile.set(thread.file, [...(byFile.get(thread.file) ?? []), placed]);
  }
  return byFile;
}

type Props = {
  threads: CommentThread[];
  rounds: Round[];
  picked: number | null;
  onPick: (n: number | null) => void;
  roundFiles: DiffFile[] | null;
  latestChanges: RoundChanges | null;
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  diagramSource: string | undefined;
  onSelect: (thread: CommentThread) => void;
};

/**
 * Picks what the diff shows: the whole change, or one round's own changes. With a round picked,
 * its header holds what difit worked out, the agent's summary and diagrams, and the comments that
 * have no line in the round's diff.
 */
export function RoundBar({
  threads,
  rounds,
  picked,
  onPick,
  roundFiles,
  latestChanges,
  changesBetween,
  diagramSource,
  onSelect,
}: Props) {
  const { contents } = splitRounds(threads, rounds);
  const content = contents.find((c) => c.round.n === picked);
  if (contents.length === 0) return null;
  const choice = (n: number | null, label: React.ReactNode) => (
    <button
      key={n ?? 'all'}
      type="button"
      onClick={() => onPick(n)}
      aria-pressed={picked === n}
      className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${
        picked === n
          ? 'bg-github-accent font-semibold text-white'
          : 'text-github-text-secondary hover:bg-github-bg-tertiary'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="sticky top-0 z-20 mb-4 border-b border-github-border bg-github-bg-primary">
      <div className="flex items-center gap-1 px-4 py-1.5">
        <span className="mr-2 text-xs text-github-text-muted">Show</span>
        {choice(null, 'Whole change')}
        {contents.map((c) =>
          choice(
            c.round.n,
            <>
              Round {c.round.n}
              {!c.next && <Radio size={11} aria-label="live" />}
            </>,
          ),
        )}
      </div>
      {content && (
        <RoundHeader
          content={content}
          roundFiles={roundFiles}
          latestChanges={latestChanges}
          changesBetween={changesBetween}
          diagramSource={diagramSource}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}

function RoundHeader({
  content,
  roundFiles,
  latestChanges,
  changesBetween,
  diagramSource,
  onSelect,
}: {
  content: RoundContent;
  roundFiles: DiffFile[] | null;
  latestChanges: RoundChanges | null;
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  diagramSource: string | undefined;
  onSelect: (thread: CommentThread) => void;
}) {
  const changes = useRoundChanges(content, changesBetween, latestChanges);
  const { round, next } = content;
  const shownFiles = new Set(roundFiles?.map((file) => file.path));
  const offDiff = content.threads.filter(({ thread }) => !shownFiles.has(thread.file));
  return (
    <div className="max-h-[45vh] space-y-2 overflow-y-auto border-t border-github-border px-4 py-2">
      <p className="flex flex-wrap items-center gap-x-3">
        <Fact>
          Round {round.n} · sent {timeOf(round.sentAt)}
          {next ? ` · closed ${timeOf(next.sentAt)}` : ' · still open'}
        </Fact>
        <Fact>{plural(content.threads.length + content.general.length, 'comment')}</Fact>
        <ChangeTotals changes={changes} />
        <Fact>The diff below shows only this round's changes.</Fact>
      </p>
      <RoundNotes content={content} />
      <RoundDiagrams content={content} currentSource={diagramSource} />
      {content.general.map(({ thread, sent, replies }) => (
        <div key={thread.id} className="space-y-1 rounded-md border border-github-border p-2">
          <Fact>Whole review</Fact>
          {sent.map((message) => (
            <CommentBodyRenderer key={message.id} body={message.body} />
          ))}
          {replies.length > 0 && (
            <AgentSays label="Agent replied">
              {replies.map((message) => (
                <CommentBodyRenderer key={message.id} body={message.body} />
              ))}
            </AgentSays>
          )}
        </div>
      ))}
      {offDiff.length > 0 && (
        <div className="space-y-0.5">
          <Fact>Nothing changed in these files this round:</Fact>
          {offDiff.map(({ thread, sent }) => (
            <button
              key={thread.id}
              type="button"
              onClick={() => onSelect(thread)}
              className="block max-w-full truncate text-left text-xs text-github-accent hover:underline"
            >
              {thread.file} · {sent.at(-1)?.body.split('\n')[0] ?? 'reply'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
