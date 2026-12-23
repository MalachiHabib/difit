import type { Round } from '../../../review/model';
import type { AlsoChangedFile, RoundContent } from '../../utils/rounds';
import { ArrowRight, Check, CircleDashed, Shapes, Sparkles } from 'lucide-react';
import { lazy, Suspense } from 'react';

import { useCommit } from '../../hooks/useCommit';
import { focusChunks, type Ask } from '../../utils/askReview';

import { AskCode } from './AskCode';
import { Peekable } from './AskPane';
import { commitHeading, CommitSteps } from './CommitSteps';
import { firstLine, Kbd, plural, PURPLE } from './RoundParts';
import type { AppearanceSettings } from '../../utils/appearanceSettings';

const InlineDiagram = lazy(() => import('../../widgets/InlineDiagram'));

/** An ask not settled yet, and the round it's in. */
export type OpenAsk = { n: number; ask: Ask };

/** What the round changed that no comment asked for. */
export function AlsoPane({
  files,
  syntaxTheme,
  n,
  onPeek,
}: {
  files: AlsoChangedFile[];
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  n: number;
  onPeek: (file: string) => void;
}) {
  return (
    <article className="mx-auto max-w-[1180px] space-y-5 px-8 pb-16 pt-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-github-text-primary">
          <Sparkles size={16} className="text-github-warning" /> Also changed in Round {n}
        </h2>
      </header>
      {files.map((file) => (
        <Peekable key={file.path} label={file.path} onPeek={() => onPeek(file.path)}>
          <AskCode
            chunks={file.patch ? focusChunks(file.chunks, file.patch) : file.chunks}
            file={file.path}
            syntaxTheme={syntaxTheme}
          />
        </Peekable>
      ))}
    </article>
  );
}

/** The diagram views the round added or changed. */
export function DiagramsPane({
  views,
  source,
  isCurrent,
  n,
}: {
  views: { id: string; how: string }[];
  source: string;
  isCurrent: boolean;
  n: number;
}) {
  return (
    <article className="mx-auto max-w-[1180px] space-y-5 px-8 pb-16 pt-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-github-text-primary">
          <Shapes size={16} className={PURPLE} /> Diagrams in Round {n}
        </h2>
      </header>
      <Suspense fallback={null}>
        {views.map((view) => (
          <InlineDiagram key={view.id} source={source} viewId={view.id} isCurrent={isCurrent} />
        ))}
      </Suspense>
    </article>
  );
}

/**
 * The end of the round: what's still open, or that it's reviewed, and the way to the next. The end
 * of the latest round finishes the work: commit, then push.
 */
export function DonePane({
  content,
  open,
  canFinish,
  commitVersion,
  isNextLatest,
  onOpen,
  nextRound,
  onStep,
}: {
  content: RoundContent;
  open: OpenAsk[];
  /** Whether nothing is open, unsent or still with the agent. */
  canFinish: boolean;
  commitVersion: string;
  isNextLatest: boolean;
  onOpen: (n: number, threadId: string) => void;
  nextRound: Round | undefined;
  onStep: (n: number | null) => void;
}) {
  const n = content.round.n;
  // The send that closed this round is still with the agent, so there's nothing to go on to.
  const waiting = isNextLatest && nextRound !== undefined && !nextRound.doneAt;
  const done = open.length === 0;
  const commit = useCommit(canFinish, commitVersion);
  const heading = (commit.state && commitHeading(commit.state)) ?? `Round ${n} reviewed`;
  return (
    <div className="flex min-h-full items-start justify-center px-8 py-16">
      <div className="w-full max-w-xl space-y-6">
        <div className="text-center">
          <div
            className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${
              done
                ? 'bg-github-accent/15 text-github-accent'
                : 'bg-github-bg-tertiary text-github-text-muted'
            }`}
          >
            {done ? <Check size={28} /> : <CircleDashed size={28} />}
          </div>
          <h2 className="text-2xl font-semibold text-github-text-primary">
            {done ? heading : `${plural(open.length, 'ask')} still open`}
          </h2>
        </div>

        {!done && (
          <ul className="space-y-1">
            {open.map(({ n: round, ask }) => (
              <li key={`${round}:${ask.part.thread.id}`}>
                <button
                  type="button"
                  onClick={() => onOpen(round, ask.part.thread.id)}
                  className="flex w-full items-center gap-2 rounded-md border border-github-border px-3 py-2 text-left text-sm text-github-text-primary hover:border-github-accent"
                >
                  <span className="min-w-0 flex-1 truncate">{firstLine(ask.part.sent)}</span>
                  {round !== n && (
                    <span className="shrink-0 text-xs text-github-text-muted">Round {round}</span>
                  )}
                  <ArrowRight size={14} className="text-github-text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {commit.state && (
          <CommitSteps state={commit.state} isBusy={commit.isBusy} onAct={commit.act} />
        )}

        {nextRound && !waiting && (
          <button
            type="button"
            onClick={() => onStep(nextRound.n)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-github-border px-4 py-2.5 text-sm font-semibold text-github-text-primary hover:bg-github-bg-tertiary"
          >
            On to Round {nextRound.n} <ArrowRight size={14} /> <Kbd>]</Kbd>
          </button>
        )}
      </div>
    </div>
  );
}
