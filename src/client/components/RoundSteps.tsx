import { ChevronLeft, ChevronRight, CornerDownLeft, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { Round } from '../hooks/useRounds';

const SEEN_KEY = 'difit.roundsSeen';

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** A round is ready once the agent is back waiting for the next send, or once that send closed it. */
const isReady = (round: Round, rounds: Round[]) =>
  round.doneAt !== undefined || rounds.some((other) => other.n > round.n);

/** The rounds this browser has opened, so a round that arrived since shows as new to you. */
function useSeenRounds(reviewKey: string) {
  const [seen, setSeen] = useState<number[]>(() => {
    try {
      const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number[]>;
      return all[reviewKey] ?? [];
    } catch {
      return [];
    }
  });
  const markSeen = (n: number) => {
    if (seen.includes(n)) return;
    const next = [...seen, n];
    setSeen(next);
    try {
      const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number[]>;
      localStorage.setItem(SEEN_KEY, JSON.stringify({ ...all, [reviewKey]: next }));
    } catch {
      // Private mode: new rounds just stay marked new.
    }
  };
  return { seen, markSeen };
}

/**
 * Keeps the step the review shows: the whole change (null) or one round. It opens on the newest
 * round. A send doesn't move it: you stay where you are until the round you sent arrives.
 */
export function useRoundStep(rounds: Round[]) {
  const [step, setStep] = useState<number | null>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || rounds.length === 0) return;
    opened.current = true;
    const ready = [...rounds].reverse().find((round) => isReady(round, rounds));
    setStep(ready?.n ?? null);
  }, [rounds]);
  return [step, setStep] as const;
}

/**
 * Notices a round arriving: the newest round becoming ready while you're elsewhere. Returns that
 * round until you open it or dismiss it, and marks the tab title meanwhile.
 */
export function useArrival(rounds: Round[], step: number | null) {
  const latest = rounds.at(-1);
  const latestReady = latest ? isReady(latest, rounds) : false;
  const [arrived, setArrived] = useState<number | null>(null);
  const wasReady = useRef<boolean | null>(null);
  useEffect(() => {
    // The first look at a review isn't an arrival: only a change while it's open is.
    if (wasReady.current === false && latestReady && latest && step !== latest.n) {
      setArrived(latest.n);
    }
    wasReady.current = latestReady;
  }, [latestReady, latest, step]);
  useEffect(() => {
    if (arrived !== null && step === arrived) setArrived(null);
  }, [arrived, step]);
  useEffect(() => {
    if (arrived === null) return;
    const title = document.title;
    document.title = `● Round ${arrived} ready · ${title}`;
    return () => {
      document.title = title;
    };
  }, [arrived]);
  return { arrived, dismiss: () => setArrived(null) };
}

/**
 * The card that says a round has arrived. It's the only signal the agent gives: no status while
 * it works. Enter opens the round.
 */
export function ArrivalCard({
  round,
  onOpen,
  onDismiss,
}: {
  round: Round;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      // With ⌘ or Ctrl it's Send, not open.
      if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        onOpen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpen]);
  return (
    <div
      role="dialog"
      aria-label={`Round ${round.n} is ready`}
      className="fixed bottom-16 right-6 z-50 w-80 rounded-lg border border-github-border bg-github-bg-primary p-4 shadow-xl"
    >
      <div className="flex items-start gap-2">
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#a371f7]" />
        <div className="flex-1">
          <p className="font-semibold text-github-text-primary">Round {round.n} is ready</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-github-text-muted hover:text-github-text-primary"
        >
          <X size={14} />
        </button>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-github-accent py-1.5 text-sm font-semibold text-white"
      >
        Open round {round.n} <CornerDownLeft size={13} />
      </button>
    </div>
  );
}

/**
 * The review's top level, in the banner: the whole change, then each round, one at a time.
 * Everything below shows only the step picked here. `[` and `]` move between steps.
 */
export function RoundSteps({
  rounds,
  step,
  onStep,
  reviewKey,
}: {
  rounds: Round[];
  step: number | null;
  onStep: (step: number | null) => void;
  reviewKey: string;
}) {
  const { seen, markSeen } = useSeenRounds(reviewKey);
  const current = rounds.find((round) => round.n === step);
  const currentReady = current ? isReady(current, rounds) : false;
  useEffect(() => {
    if (current && currentReady) markSeen(current.n);
  });

  // With many rounds the one you're on can be past the edge.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const picked = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (nav.current && picked)
      nav.current.scrollLeft = picked.offsetLeft - nav.current.offsetLeft - 16;
  }, [step, rounds.length]);

  const steps: (number | null)[] = [null, ...rounds.map((round) => round.n)];
  const index = steps.indexOf(step);
  const go = (offset: number) => {
    const next = steps[index + offset];
    if (next !== undefined) onStep(next);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if (event.key === '[') go(-1);
      if (event.key === ']') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <nav
      ref={nav}
      aria-label="Rounds"
      className="[scrollbar-width:none] flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
    >
      <button
        type="button"
        hidden={rounds.length === 0}
        onClick={() => go(-1)}
        disabled={index <= 0}
        aria-label="Previous step ([)"
        className="rounded p-1 text-github-text-secondary hover:bg-black/5 disabled:opacity-30 max-md:hidden"
      >
        <ChevronLeft size={16} />
      </button>
      {steps.map((n, position) => {
        const round = rounds.find((r) => r.n === n);
        const ready = round ? isReady(round, rounds) : true;
        const isNew = round && ready && !seen.includes(round.n);
        const isPicked = n === step;
        return (
          <div key={n ?? 'whole'} className="flex shrink-0 items-center">
            {position > 0 && (
              <span className="mx-1 h-px w-4 bg-github-border max-md:w-1" aria-hidden />
            )}
            <button
              type="button"
              onClick={() => onStep(n)}
              aria-current={isPicked ? 'step' : undefined}
              title={round && !ready ? 'Sent; the agent has not finished it yet' : undefined}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                isPicked
                  ? 'border-github-accent bg-github-accent font-semibold text-white'
                  : ready
                    ? 'border-github-border bg-github-bg-primary text-github-text-primary hover:border-github-accent'
                    : 'border-dashed border-github-border bg-transparent text-github-text-muted'
              }`}
            >
              {n === null ? 'Whole change' : `Round ${n}`}
              {round && !ready && (
                <span className="text-xs font-normal">· sent {timeOf(round.sentAt)}</span>
              )}
              {isNew && !isPicked && (
                <span
                  className="h-2 w-2 rounded-full bg-[#a371f7]"
                  title="Arrived since you last looked"
                />
              )}
            </button>
          </div>
        );
      })}
      {rounds.length === 0 && (
        <span className="flex shrink-0 items-center">
          <span className="mx-1 h-px w-4 bg-github-border max-md:w-1" aria-hidden />
          <span className="rounded-full border border-dashed border-github-border px-3 py-1 text-sm text-github-text-muted">
            Round 1
          </span>
        </span>
      )}
      <button
        type="button"
        hidden={rounds.length === 0}
        onClick={() => go(1)}
        disabled={index >= steps.length - 1}
        aria-label="Next step (])"
        className="rounded p-1 text-github-text-secondary hover:bg-black/5 disabled:opacity-30 max-md:hidden"
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}
