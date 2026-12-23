import { Check, CircleDashed, Equal, GitCompare, MessageSquare, Reply, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

import type { ThreadHistory } from '../../hooks/useRounds';
import { askPlace, type Ask, type AskOutcome, type FollowUp } from '../../utils/askReview';

import { firstLine, Kbd } from './RoundParts';

/** How each outcome reads, and its glyph. All of it is worked out from the code. */
const OUTCOMES: Record<AskOutcome, { icon: typeof Check; tone: string; short: string }> = {
  changed: { icon: GitCompare, tone: 'text-github-accent', short: 'changed' },
  unchanged: { icon: Equal, tone: 'text-github-text-muted', short: 'nothing changed' },
  removed: { icon: Trash2, tone: 'text-github-danger', short: 'lines removed' },
  silent: { icon: CircleDashed, tone: 'text-github-warning', short: 'no reply' },
  answered: { icon: MessageSquare, tone: 'text-github-text-secondary', short: 'answered' },
};

/** One of your asks in a round's index, small once it's settled. */
export function RailAsk({
  ask,
  index,
  n,
  history,
  isCurrent,
  mark,
  followUp,
  onClick,
}: {
  ask: Ask;
  index: number;
  n: number;
  history: ThreadHistory | undefined;
  isCurrent: boolean;
  mark: 'ok' | 'follow' | undefined;
  followUp: FollowUp | undefined;
  onClick: () => void;
}) {
  const { icon: Icon, tone, short } = OUTCOMES[ask.outcome];
  const place = askPlace(ask.part.thread.file, history, n, true);
  const settled = mark !== undefined || followUp !== undefined;
  const settledAs = followUp || mark === 'follow' ? 'follow' : 'ok';
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={isCurrent ? 'true' : undefined}
        className={`group flex w-full items-start gap-2 rounded-md px-2.5 text-left transition-colors ${
          settled ? 'py-1' : 'py-2'
        } ${
          isCurrent
            ? 'bg-github-bg-primary shadow-[inset_2px_0_var(--color-github-accent)] ring-1 ring-github-border'
            : 'hover:bg-github-bg-tertiary'
        }`}
      >
        <span className="mt-0.5 shrink-0" title={short}>
          {settled ? (
            settledAs === 'ok' ? (
              <Check size={13} className="text-github-accent" />
            ) : (
              <Reply size={13} className="text-github-warning" />
            )
          ) : (
            <Icon size={13} className={tone} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block text-[13px] leading-[18px] ${
              settled ? 'truncate text-github-text-muted' : 'line-clamp-2 text-github-text-primary'
            }`}
          >
            <span className="mr-1 text-github-text-muted">{index + 1}.</span>
            {firstLine(ask.part.sent)}
          </span>
          {!settled && (
            <span className="mt-0.5 block truncate font-mono text-[10.5px] text-github-text-muted">
              {place.text.split(' · ')[0]}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Another page of the round, below the asks. */
export function RailItem({
  isCurrent,
  onClick,
  icon,
  label,
}: {
  isCurrent: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={isCurrent ? 'true' : undefined}
      className={`flex w-full items-start gap-2 rounded-md px-2.5 py-1.5 text-left ${
        isCurrent
          ? 'bg-github-bg-primary shadow-[inset_2px_0_var(--color-github-accent)] ring-1 ring-github-border'
          : 'hover:bg-github-bg-tertiary'
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-github-text-primary">{label}</span>
      </span>
    </button>
  );
}

/** The keys a round answers to. */
export function KeyHints() {
  return (
    <div className="flex flex-wrap gap-x-2.5 gap-y-1 border-t border-github-border px-4 py-2 text-[10.5px] text-github-text-muted">
      <span>
        <Kbd>j</Kbd> <Kbd>k</Kbd> move
      </span>
      <span>
        <Kbd>y</Kbd> looks right
      </span>
      <span>
        <Kbd>f</Kbd> follow up
      </span>
      <span>
        <Kbd>space</Kbd> whole file
      </span>
      <span>
        <Kbd>d</Kbd> look closer
      </span>
      <span>
        <Kbd>[</Kbd> <Kbd>]</Kbd> rounds
      </span>
    </div>
  );
}
