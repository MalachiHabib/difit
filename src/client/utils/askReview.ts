import { diffLines } from 'diff';

import type { DiffChunk, DiffLine } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { optionAnswer } from '../../utils/threadState';
import type { RoundContent, RoundThread, ThreadHistory, ThreadSegment } from '../hooks/useRounds';

/**
 * What happened to an ask in a round, worked out from the code alone: its lines changed, stayed
 * as they were, or were removed. A whole-review ask has no lines, so it was answered or not.
 */
export type AskOutcome = 'changed' | 'unchanged' | 'removed' | 'silent' | 'answered';

/** One comment you sent in a round, with what difit knows about it. */
export type Ask = {
  part: RoundThread;
  outcome: AskOutcome;
  /** Lines added and removed near it in this round. */
  added: number;
  removed: number;
};

/** The reviewer's own mark on an ask. The agent never sets it. */
export type AskMark = 'ok' | 'follow';

const isGeneral = (part: RoundThread) => part.thread.file === GENERAL_THREAD_PATH;

/** Works out an ask's outcome in round `n` from its history. */
export function askOutcome(
  part: RoundThread,
  history: ThreadHistory | undefined,
  n: number,
): Omit<Ask, 'part'> {
  const answered = part.replies.length > 0;
  if (isGeneral(part)) return { outcome: answered ? 'answered' : 'silent', added: 0, removed: 0 };
  const segment = history?.segments.find((s) => s.round === n);
  const added = segment?.added ?? 0;
  const removed = segment?.removed ?? 0;
  if (history?.removedIn === n) return { outcome: 'removed', added, removed };
  if (added + removed > 0) return { outcome: 'changed', added, removed };
  return { outcome: answered ? 'unchanged' : 'silent', added, removed };
}

/** A round's asks in reading order: whole-review asks first, then by file and line. */
export function asksOf(content: RoundContent, histories: Record<string, ThreadHistory>): Ask[] {
  const line = (part: RoundThread) =>
    histories[part.thread.id]?.at[content.round.n]?.start ??
    (Array.isArray(part.thread.line) ? part.thread.line[0] : part.thread.line);
  const files = [...content.threads].sort(
    (a, b) => a.thread.file.localeCompare(b.thread.file) || line(a) - line(b),
  );
  return [...content.general, ...files]
    .filter((part) => part.sent.length > 0)
    .map((part) => ({ part, ...askOutcome(part, histories[part.thread.id], content.round.n) }));
}

const span = (range: { start: number; end: number }) =>
  range.start === range.end ? `${range.start}` : `${range.start}–${range.end}`;

/**
 * Where an ask points in round `n`, never as a stale line number. Lines a round removed show
 * where they were before it, with the round that removed them.
 */
export function askPlace(
  file: string,
  history: ThreadHistory | undefined,
  n: number,
  short = false,
): { text: string; range?: { start: number; end: number }; gone: boolean } {
  const name = short ? (file.split('/').at(-1) ?? file) : file;
  if (file === GENERAL_THREAD_PATH) return { text: 'Whole change', gone: false };
  if (!history) return { text: name, gone: false };
  const removedIn = history.removedIn;
  if (removedIn !== undefined && removedIn <= n) {
    const before = Object.entries(history.at)
      .map(([round, range]) => ({ round: Number(round), range }))
      .filter((entry) => entry.round < removedIn)
      .sort((a, b) => b.round - a.round)[0]?.range;
    return {
      text: `was ${name}${before ? `:${span(before)}` : ''} · removed in Round ${removedIn}`,
      range: before,
      gone: true,
    };
  }
  const range = history.at[n] ?? { start: history.start, end: history.end };
  return { text: `${name}:${span(range)}`, range, gone: false };
}

type HunkRange = { oldStart: number; oldEnd: number; newStart: number; newEnd: number };

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function hunkRanges(patch: string): HunkRange[] {
  return patch.split('\n').flatMap((text) => {
    const match = HUNK.exec(text);
    if (!match) return [];
    const oldStart = Number(match[1]);
    const newStart = Number(match[3]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);
    return [
      {
        oldStart,
        oldEnd: oldStart + oldCount - 1,
        newStart,
        newEnd: newStart + newCount - 1,
      },
    ];
  });
}

/**
 * Cuts chunks down to the changes in `patch` with `context` lines around them. A round's chunks
 * can hold other comments' changes nearby; an ask shows only its own.
 */
export function focusChunks(chunks: DiffChunk[], patch: string, context = 3): DiffChunk[] {
  const ranges = hunkRanges(patch);
  if (ranges.length === 0) return chunks;
  const within = (
    n: number | undefined,
    from: (r: HunkRange) => number,
    to: (r: HunkRange) => number,
  ) => n !== undefined && ranges.some((r) => n >= from(r) && n <= to(r));
  const isOwn = (line: DiffLine) =>
    (line.type === 'delete' &&
      within(
        line.oldLineNumber,
        (r) => r.oldStart,
        (r) => r.oldEnd,
      )) ||
    (line.type === 'add' &&
      within(
        line.newLineNumber,
        (r) => r.newStart,
        (r) => r.newEnd,
      ));
  const result: DiffChunk[] = [];
  let found = false;
  for (const chunk of chunks) {
    const own = chunk.lines.map(isOwn);
    if (own.some(Boolean)) found = true;
    const keep = chunk.lines.map((_, index) =>
      own.some((isIt, other) => isIt && Math.abs(other - index) <= context),
    );
    let run: DiffLine[] = [];
    const close = () => {
      if (run.length > 0) result.push(chunkOf(run));
      run = [];
    };
    chunk.lines.forEach((line, index) => {
      if (keep[index]) run.push(line);
      else close();
    });
    close();
  }
  return found ? result : chunks;
}

/**
 * Finds the one change marked at new-side `line`, as a patch header `focusChunks` can cut to.
 * Removed lines leave nothing to mark, so they're marked on the line now in their place.
 */
export function changeAt(chunks: DiffChunk[], line: number): string | undefined {
  for (const chunk of chunks) {
    let oldLine = chunk.oldStart;
    let newLine = chunk.newStart;
    let removed = 0;
    let added = 0;
    const found = () => {
      const start = newLine - added;
      return removed + added > 0 && line >= start && line <= Math.max(start, newLine - 1);
    };
    const header = () => `@@ -${oldLine - removed},${removed} +${newLine - added},${added} @@`;
    for (const { type } of chunk.lines) {
      if (type === 'delete') {
        removed += 1;
        oldLine += 1;
      } else if (type === 'add') {
        added += 1;
        newLine += 1;
      } else {
        if (found()) return header();
        removed = 0;
        added = 0;
        oldLine += 1;
        newLine += 1;
      }
    }
    if (found()) return header();
  }
  return undefined;
}

/** A comment behind a change, and where the rounds show it. */
export type ChangeSource = {
  part: RoundThread;
  /** The latest round it took part in. */
  round: number;
  /** What to open there: its ask, or what the agent started. */
  item: string;
};

/** The comments a round's `change` in `file` came from. Empty when no comment explains it. */
export function sourcesOf(
  change: string,
  file: string,
  n: number,
  contents: RoundContent[],
  histories: Record<string, ThreadHistory>,
): ChangeSource[] {
  const own = hunkRanges(change);
  const touches = (threadId: string) =>
    hunkRanges(histories[threadId]?.segments.find((s) => s.round === n)?.patch ?? '').some((a) =>
      own.some(
        (b) =>
          (a.oldStart <= b.oldEnd && b.oldStart <= a.oldEnd) ||
          (a.newStart <= b.newEnd && b.newStart <= a.newEnd),
      ),
    );
  const sources = new Map<string, ChangeSource>();
  for (const { round, threads, fromAgent } of [...contents].reverse()) {
    for (const part of threads) {
      const { id, file: path } = part.thread;
      if (path !== file || sources.has(id) || !touches(id)) continue;
      if (part.sent.length > 0) sources.set(id, { part, round: round.n, item: id });
      else if (fromAgent.some((thread) => thread.id === id))
        sources.set(id, { part, round: round.n, item: 'agent' });
    }
  }
  return [...sources.values()];
}

/** A comment whose lines the agent changed after it was sent, and what it changed for it. */
export type Addressed = ChangeSource & {
  /** Where its lines are now. */
  start: number;
  end: number;
  segment: ThreadSegment;
};

/**
 * The comments that are done with: you sent something on them, the round it went out in is over,
 * and that round changed their lines. One answered in words alone, or waiting, isn't.
 */
export function addressedComments(
  { contents, drafts }: { contents: RoundContent[]; drafts: RoundThread[] },
  histories: Record<string, ThreadHistory>,
): Addressed[] {
  const seen = new Set(drafts.map(({ thread }) => thread.id));
  const result: Addressed[] = [];
  for (const { round, next, threads } of [...contents].reverse()) {
    for (const part of threads) {
      const { id, side } = part.thread;
      if (seen.has(id) || part.sent.length === 0) continue;
      // Only the latest thing you said counts.
      seen.add(id);
      const history = histories[id];
      const segment = history?.segments.find((s) => s.round === round.n);
      if (side === 'old' || !history || !segment || !(round.doneAt || next)) continue;
      // Options you haven't picked from still need you.
      const options = optionAnswer(part.thread);
      if (options && !options.answerId) continue;
      const { start, end } = history;
      result.push({ part, round: round.n, item: id, start, end, segment });
    }
  }
  return result;
}

function chunkOf(lines: DiffLine[]): DiffChunk {
  const oldStart = lines.find((l) => l.oldLineNumber !== undefined)?.oldLineNumber ?? 0;
  const newStart = lines.find((l) => l.newLineNumber !== undefined)?.newLineNumber ?? 0;
  return {
    header: `@@ -${oldStart} +${newStart} @@`,
    oldStart,
    oldLines: lines.filter((l) => l.type !== 'add').length,
    newStart,
    newLines: lines.filter((l) => l.type !== 'delete').length,
    lines,
  };
}

/** A row of a side-by-side view: the old line on the left, the new on the right. */
export type SideRow = { left?: DiffLine; right?: DiffLine };

/** Pairs a chunk's lines for a side-by-side view: removals beside the additions that follow. */
export function sideBySide(lines: DiffLine[]): SideRow[] {
  const rows: SideRow[] = [];
  let deletes: DiffLine[] = [];
  let adds: DiffLine[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(deletes.length, adds.length); i += 1) {
      rows.push({ left: deletes[i], right: adds[i] });
    }
    deletes = [];
    adds = [];
  };
  for (const line of lines) {
    if (line.type === 'delete') {
      // A removal after additions starts a new pair.
      if (adds.length > 0) flush();
      deletes.push(line);
    } else if (line.type === 'add') {
      adds.push(line);
    } else {
      flush();
      rows.push({ left: line, right: line });
    }
  }
  flush();
  return rows;
}

/** Lines `range` of a file's text, with `context` lines around, as one unchanged chunk. */
export function contextChunk(
  text: string,
  range: { start: number; end: number },
  context = 3,
): DiffChunk {
  const all = text.split('\n');
  if (all.at(-1) === '') all.pop();
  const from = Math.max(1, range.start - context);
  const to = Math.min(all.length, range.end + context);
  const lines: DiffLine[] = [];
  for (let n = from; n <= to; n += 1) {
    lines.push({ type: 'normal', content: all[n - 1] ?? '', oldLineNumber: n, newLineNumber: n });
  }
  return {
    header: '',
    oldStart: from,
    oldLines: lines.length,
    newStart: from,
    newLines: lines.length,
    lines,
  };
}

/** The view ids whose lens covers any of `range` in `file`, from `// lens` lines in the source. */
export function lensViewsFor(
  source: string | undefined,
  file: string,
  range: { start: number; end: number } | undefined,
): string[] {
  if (!source || !range) return [];
  const ids: string[] = [];
  for (const text of source.split('\n')) {
    const match = /^\s*\/\/\s*lens\s+(\w+)\s*:\s*(\S+):(\d+)-(\d+)/.exec(text);
    if (!match) continue;
    const [, id, path, from, to] = match;
    if (path !== file || !id) continue;
    if (Number(from) <= range.end && Number(to) >= range.start && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The view ids a message names in backticks, like `userFlow`, that exist in `known`. */
export function viewsNamed(body: string, known: ReadonlySet<string>): string[] {
  const ids: string[] = [];
  for (const match of body.matchAll(/`(\w+)`/g)) {
    const id = match[1];
    if (id && known.has(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** What you said on an ask after its round: in which later round, or not sent yet. */
export type FollowUp = {
  /** The round it went out in. Undefined while it waits for the next send. */
  round?: number;
  /** Replies on the ask, and comments on lines, which say where they are. */
  messages: { id: string; body: string; place?: string }[];
};

/**
 * Finds what you did about an ask after round `n`, from your own messages: replies on it, and the
 * line comments `isLinked` says were written from its file. If you did nothing, returns undefined.
 */
export function followUpOn(
  threadId: string,
  n: number,
  { contents, drafts }: { contents: RoundContent[]; drafts: RoundThread[] },
  isLinked: (commentId: string) => boolean,
): FollowUp | undefined {
  const messagesIn = (parts: RoundThread[]) =>
    parts
      .filter(({ thread }) => thread.id === threadId || isLinked(thread.id))
      .flatMap(({ thread, sent }) => {
        const line = Array.isArray(thread.line) ? thread.line[1] : thread.line;
        const place =
          thread.id === threadId ? undefined : `${thread.file.split('/').at(-1)}:${line}`;
        return sent.map(({ id, body }) => ({ id, body, place }));
      });
  for (const later of contents.filter((content) => content.round.n > n)) {
    const messages = messagesIn([...later.general, ...later.threads]);
    if (messages.length > 0) return { round: later.round.n, messages };
  }
  const messages = messagesIn(drafts);
  return messages.length > 0 ? { messages } : undefined;
}

/**
 * The next ask still open after `from`, going round to the start. Returns null when every ask is
 * settled.
 */
export function nextOpen(ids: string[], isSettled: (id: string) => boolean, from: string | null) {
  const start = from === null ? -1 : ids.indexOf(from);
  for (let step = 1; step <= ids.length; step += 1) {
    const id = ids[(start + step) % ids.length];
    if (id !== undefined && !isSettled(id)) return id;
  }
  return null;
}

/**
 * A whole file as it stood after a round, with the round's changes in place: added lines marked,
 * and removed lines put back, struck, where they were. `chunks` are the round's chunks for the file.
 */
export function wholeFileRows(text: string, chunks: DiffChunk[]): DiffLine[] {
  const all = text.split('\n');
  if (all.at(-1) === '') all.pop();
  const added = new Set<number>();
  // Removed lines, by the line now in their place.
  const removedBefore = new Map<number, DiffLine[]>();
  for (const chunk of chunks) {
    chunk.lines.forEach((line, index) => {
      if (line.type === 'add' && line.newLineNumber !== undefined) added.add(line.newLineNumber);
      if (line.type !== 'delete') return;
      const next = chunk.lines.slice(index + 1).find((l) => l.type !== 'delete');
      const previous = chunk.lines
        .slice(0, index)
        .reverse()
        .find((l) => l.type !== 'delete' && l.newLineNumber !== undefined);
      const anchor = next?.newLineNumber ?? (previous?.newLineNumber ?? 0) + 1;
      removedBefore.set(anchor, [...(removedBefore.get(anchor) ?? []), line]);
    });
  }
  const rows: DiffLine[] = [];
  for (let n = 1; n <= all.length + 1; n += 1) {
    rows.push(...(removedBefore.get(n) ?? []));
    if (n > all.length) break;
    rows.push({
      type: added.has(n) ? 'add' : 'normal',
      content: all[n - 1] ?? '',
      newLineNumber: n,
    });
  }
  return rows;
}

/** What waits for the next send, in words: "2 line comments, 1 on the whole change". */
export function draftSummary(drafts: RoundThread[]): string {
  const whole = drafts.filter(isGeneral).length;
  const lines = drafts.length - whole;
  const parts = [
    lines > 0 ? `${lines} line comment${lines === 1 ? '' : 's'}` : '',
    whole > 0 ? `${whole} on the whole change` : '',
  ].filter(Boolean);
  return parts.join(', ');
}

/** Finds where a line of `then` is in `now`, or undefined when it has changed or gone. */
export function lineNow(then: string, now: string): (line: number) => number | undefined {
  const found = new Map<number, number>();
  let old = 1;
  let current = 1;
  for (const part of diffLines(then, now)) {
    const count = part.count ?? 0;
    if (!part.added && !part.removed) {
      for (let i = 0; i < count; i += 1) found.set(old + i, current + i);
    }
    if (!part.added) old += count;
    if (!part.removed) current += count;
  }
  return (line) => found.get(line);
}
