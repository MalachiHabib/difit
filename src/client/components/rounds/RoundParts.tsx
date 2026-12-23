import type { Message } from '../../../review/model';
import type { ThreadHistory, ThreadSegment } from '../../utils/rounds';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { DiffChunk } from '../../../types/diff';
import { viewsOf } from '../../utils/diagramEvents';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The colour of the agent's words and of diagrams. */
export const PURPLE = 'text-[#a371f7]';

/** A comment's first line without its Markdown marks. */
export const firstLine = (messages: Message[]) =>
  (messages[0]?.body ?? '').replace(/[`*_>#]/g, '').split('\n')[0] ?? '';

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-github-border bg-github-bg-primary px-1 font-mono text-[10px] leading-4 text-github-text-secondary">
      {children}
    </kbd>
  );
}

/** The name of the stretch a change happened in. */
const segmentLabel = (round: number) => (round === 0 ? 'Before you sent it' : `Round ${round}`);

/**
 * Marks what reins worked out from the code itself, as against what the agent says. Facts are
 * plain and grey; the agent's words are quoted and labelled.
 */
function Fact({ children }: { children: ReactNode }) {
  return (
    <span
      className="font-mono text-[11px] text-github-text-secondary"
      title="Worked out by reins from the code"
    >
      {children}
    </span>
  );
}

/** Diff chunks with line numbers on both sides, as a compact unified diff. */
function ChunksView({ chunks }: { chunks: DiffChunk[] }) {
  return (
    <div className="overflow-x-auto rounded border border-github-border font-mono text-[12px] leading-5">
      {chunks.map((chunk, index) => (
        <div key={chunk.header}>
          {index > 0 && (
            <div className="border-y border-github-border bg-github-bg-tertiary px-2 text-[11px] text-github-text-muted">
              ⋯
            </div>
          )}
          {chunk.lines.map((line, lineIndex) => {
            const tone =
              line.type === 'add'
                ? 'bg-green-500/10'
                : line.type === 'delete'
                  ? 'bg-red-500/10'
                  : '';
            const mark = line.type === 'add' ? '+' : line.type === 'delete' ? '−' : ' ';
            return (
              <div key={lineIndex} className={`flex ${tone}`}>
                <span className="w-10 shrink-0 select-none pr-2 text-right text-github-text-muted">
                  {line.oldLineNumber ?? ''}
                </span>
                <span className="w-10 shrink-0 select-none pr-2 text-right text-github-text-muted">
                  {line.newLineNumber ?? ''}
                </span>
                <span
                  className={`w-4 shrink-0 select-none ${line.type === 'add' ? 'text-green-600' : 'text-red-500'}`}
                >
                  {mark}
                </span>
                <span className="whitespace-pre pr-4 text-github-text-primary">{line.content}</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** A patch as coloured lines. */
function PatchView({ patch }: { patch: string }) {
  return (
    <pre className="overflow-x-auto rounded border border-github-border bg-github-bg-secondary py-1 font-mono text-[11px] leading-4">
      {patch.split('\n').map((line, index) => {
        const tone = line.startsWith('@@')
          ? 'text-github-text-muted'
          : line.startsWith('+')
            ? 'bg-green-500/10 text-green-700 dark:text-green-400'
            : line.startsWith('-')
              ? 'bg-red-500/10 text-red-700 dark:text-red-400'
              : 'text-github-text-secondary';
        return (
          <div key={index} className={`px-2 ${tone}`}>
            {line || ' '}
          </div>
        );
      })}
    </pre>
  );
}

/** One stretch of a comment's history: "Round 2 · +3 −1", opening to the patch. */
function SegmentRow({ segment, open }: { segment: ThreadSegment; open?: boolean }) {
  const [isOpen, setIsOpen] = useState(open ?? false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        aria-expanded={isOpen}
        className="flex items-center gap-1.5 text-left hover:text-github-text-primary"
      >
        {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        <Fact>
          {segmentLabel(segment.round)} · <span className="text-green-600">+{segment.added}</span>{' '}
          <span className="text-red-500">−{segment.removed}</span>
        </Fact>
      </button>
      {isOpen && (
        <div className="mt-1">
          {segment.chunks && segment.chunks.length > 0 ? (
            <ChunksView chunks={segment.chunks} />
          ) : (
            <PatchView patch={segment.patch} />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * What changed near a comment since you wrote it, round by round, from saved copies of the code.
 * `only` limits it to one round.
 */
function ThreadChanges({
  history,
  only,
  open,
}: {
  history: ThreadHistory | undefined;
  only?: number;
  open?: boolean;
}) {
  const segments = (history?.segments ?? []).filter((s) => only === undefined || s.round === only);
  if (segments.length === 0) return null;
  return (
    <div className="space-y-1">
      {segments.map((segment) => (
        <SegmentRow key={segment.round} segment={segment} open={open} />
      ))}
    </div>
  );
}

/** Under each comment in the diff: what changed near it since you wrote it. */
export function ThreadChangesFooter({
  history,
  only,
}: {
  history: ThreadHistory | undefined;
  /** Shows one round's changes alone. */
  only?: number;
}) {
  if (!history) return null;
  return (
    <div className="ml-4 pl-3 pt-1">
      <ThreadChanges history={history} only={only} open={only !== undefined} />
    </div>
  );
}

/** The view ids in the current diagram source, for linking names in replies. */
export function viewIdsOf(source: string | undefined): ReadonlySet<string> {
  return new Set(source ? viewsOf(source).keys() : []);
}
