import type { CommentThread, DiffChunk, DiffCommentMessage } from '../../types/diff';
import {
  splitRounds,
  type Round,
  type RoundChanges,
  type RoundThread,
  type ThreadHistory,
} from '../hooks/useRounds';

import { CommentBodyRenderer } from './CommentBodyRenderer';
import {
  AgentSays,
  AlsoChanged,
  ChangeTotals,
  Fact,
  plural,
  RoundDiagrams,
  RoundNotes,
  ThreadChanges,
  timeOf,
  useRoundChanges,
} from './RoundParts';

/**
 * One round's summary page: what difit worked out, the agent's own summary and diagrams, then
 * each comment you sent with the reply it got. Nothing from other rounds.
 */
export function RoundSummary({
  n,
  threads,
  rounds,
  histories,
  latestChanges,
  changesBetween,
  diagramSource,
  onShowChange,
  alsoChanged,
}: {
  n: number;
  threads: CommentThread[];
  rounds: Round[];
  histories: Record<string, ThreadHistory>;
  latestChanges: RoundChanges | null;
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  diagramSource: string | undefined;
  onShowChange: (thread: CommentThread) => void;
  alsoChanged: { path: string; chunks: DiffChunk[] }[] | null;
}) {
  const content = splitRounds(threads, rounds).contents.find((c) => c.round.n === n);
  const changes = useRoundChanges(content, changesBetween, latestChanges);
  if (!content) return null;
  const { round, next } = content;
  const parts = [...content.general, ...content.threads];
  return (
    <div className="mx-auto max-w-3xl space-y-5 px-6 py-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold text-github-text-primary">Round {round.n}</h1>
        <p className="flex flex-wrap gap-x-3">
          <Fact>
            You sent {plural(parts.filter((p) => p.sent.length > 0).length, 'comment')} at{' '}
            {timeOf(round.sentAt)}
            {next ? ` · round closed at ${timeOf(next.sentAt)}` : ''}
          </Fact>
          <ChangeTotals changes={changes} />
        </p>
      </header>
      {(round.notes?.length ?? 0) === 0 && !next && (
        <Fact>No summary from the agent yet. Changes show as they land.</Fact>
      )}
      <RoundNotes content={content} />
      <RoundDiagrams content={content} currentSource={diagramSource} />
      <div className="space-y-3">
        {parts.map((part) => (
          <SummaryCard
            key={part.thread.id}
            part={part}
            round={round.n}
            history={histories[part.thread.id]}
            onShowChange={onShowChange}
          />
        ))}
      </div>
      <AlsoChanged files={alsoChanged} />
    </div>
  );
}

function Said({ who, messages }: { who: 'You' | 'Agent'; messages: DiffCommentMessage[] }) {
  if (messages.length === 0) return null;
  const body = messages.map((message) => (
    <CommentBodyRenderer key={message.id} body={message.body} />
  ));
  if (who === 'Agent') return <AgentSays label="Agent replied">{body}</AgentSays>;
  return (
    <div className="border-l-2 border-github-border pl-3">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-github-text-muted">
        You
      </div>
      {body}
    </div>
  );
}

function SummaryCard({
  part,
  round,
  history,
  onShowChange,
}: {
  part: RoundThread;
  round: number;
  history: ThreadHistory | undefined;
  onShowChange: (thread: CommentThread) => void;
}) {
  const { thread } = part;
  const isGeneral = thread.file === 'general';
  const at = history?.at[round];
  return (
    <article className="space-y-2 rounded-md border border-github-border p-3">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-github-text-secondary">
          {isGeneral
            ? 'Whole review'
            : `${thread.file}${at ? `:${at.start === at.end ? at.start : `${at.start}–${at.end}`}` : ''}`}
        </span>
        <span className="flex-1" />
        {!isGeneral && (
          <button
            type="button"
            onClick={() => onShowChange(thread)}
            className="text-xs text-github-accent hover:underline"
          >
            See it in the changes →
          </button>
        )}
      </div>
      <Said who="You" messages={part.sent} />
      <Said who="Agent" messages={part.replies} />
      {part.replies.length === 0 && <Fact>No reply in this round.</Fact>}
      {!isGeneral && <ThreadChanges history={history} only={round} />}
    </article>
  );
}
