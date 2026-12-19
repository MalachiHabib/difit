import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { Round } from '../hooks/useRounds';

const SEEN_KEY = 'difit.roundsSeen';

/** The rounds this browser has opened, so a round the agent finished since shows as new to you. */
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
 * Keeps the step the review shows: the whole change (null) or one round. It moves to the newest
 * round whenever a send adds one, so what changed is what you see next.
 */
export function useRoundStep(rounds: Round[]) {
  const [step, setStep] = useState<number | null>(null);
  const latest = rounds.at(-1)?.n;
  useEffect(() => {
    if (latest !== undefined) setStep(latest);
  }, [latest]);
  return [step, setStep] as const;
}

/**
 * The review's top level: the whole change, then each round, one at a time. Everything below
 * shows only the step picked here.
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
  // A round counts as seen once you've had it open while the agent's summary was in.
  const current = rounds.find((round) => round.n === step);
  const hasSummary = (current?.notes?.length ?? 0) > 0;
  useEffect(() => {
    if (current && hasSummary) markSeen(current.n);
  });
  if (rounds.length === 0) return null;

  const steps: (number | null)[] = [null, ...rounds.map((round) => round.n)];
  const index = steps.indexOf(step);
  const go = (offset: number) => {
    const next = steps[index + offset];
    if (next !== undefined) onStep(next);
  };

  return (
    <nav
      aria-label="Rounds"
      className="flex shrink-0 items-center gap-1 border-b border-github-border bg-github-bg-secondary px-3 py-1.5"
    >
      <button
        type="button"
        onClick={() => go(-1)}
        disabled={index <= 0}
        aria-label="Previous step"
        className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary disabled:opacity-30"
      >
        <ChevronLeft size={16} />
      </button>
      {steps.map((n, position) => {
        const round = rounds.find((r) => r.n === n);
        const isNew = round && (round.notes?.length ?? 0) > 0 && !seen.includes(round.n);
        const isPicked = n === step;
        return (
          <div key={n ?? 'whole'} className="flex items-center">
            {position > 0 && <span className="mx-1 h-px w-4 bg-github-border" aria-hidden />}
            <button
              type="button"
              onClick={() => onStep(n)}
              aria-current={isPicked ? 'step' : undefined}
              className={`relative flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                isPicked
                  ? 'border-github-accent bg-github-accent font-semibold text-white'
                  : 'border-github-border bg-github-bg-primary text-github-text-secondary hover:text-github-text-primary'
              }`}
            >
              {n === null ? 'Whole change' : `Round ${n}`}
              {isNew && (
                <span
                  className="h-2 w-2 rounded-full bg-[#a371f7]"
                  title="The agent finished this round since you last looked"
                />
              )}
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => go(1)}
        disabled={index >= steps.length - 1}
        aria-label="Next step"
        className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary disabled:opacity-30"
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}
