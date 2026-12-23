import type {
  CommentImport,
  CommentThread,
  DiffCommentThread,
  DiffSelection,
} from '../types/diff.js';
import type { Look } from '../types/look.js';
import type { WatchEvent } from '../types/watch.js';
import { formatCommentsOutput } from '../utils/commentFormatting.js';
import { mergeCommentImports } from '../utils/commentImports.js';
import {
  createDiffSelection,
  diffSelectionsEqual,
  getDiffSelectionKey,
} from '../utils/diffSelection.js';
import { formatQuestion, isOpenLook, isWaiting } from '../utils/looks.js';

import type { ReviewRound, ReviewStore, StoredReview } from './reviewStore.js';

/** The comments, rounds and design questions on one diff. */
export interface CommentSession {
  threads: DiffCommentThread[];
  version: number;
  rounds: ReviewRound[];
  threadSnapshots: Record<string, string>;
  looks: Look[];
}

type Query = Record<string, unknown>;

type CommentSessionsOptions = {
  /** Where sessions are kept. A diff piped in on stdin has no repository to keep them in. */
  store: ReviewStore | undefined;
  /** The diff the review shows. */
  current: DiffSelection;
  /** How many sends there have been, which is saved with the review. */
  sends: () => number;
  broadcast: (event: WatchEvent) => void;
};

/** Keeps a review's comments, rounds and design questions, one session for each diff they were made on. */
export class CommentSessions {
  /** The diff the review shows now. It moves when its refs do. */
  current: DiffSelection;
  private readonly sessions = new Map<string, CommentSession>();
  // Questions an agent has been handed. Kept in memory, so after a relaunch they go out again.
  private readonly takenQuestions = new Set<string>();

  constructor(private readonly options: CommentSessionsOptions) {
    this.current = options.current;
  }

  /**
   * Picks up the review where it left off, unless `isClean` asks for a fresh one, and adds the
   * comments it was launched with. Returns how many sends there were, and when the last one was.
   */
  restore(
    imports: CommentImport[],
    isClean: boolean,
  ): { sends: number; lastSubmittedAt: string | null } {
    const { store } = this.options;
    const key = getDiffSelectionKey(this.current);
    if (isClean) store?.clear(key);
    const stored = this.readStored(key);
    const threads = mergeCommentImports(stored.threads, imports).threads;
    const session: CommentSession = {
      threads,
      version: threads.length > 0 ? 1 : 0,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: stored.looks ?? [],
    };
    this.sessions.set(key, session);
    this.noteThreadSnapshots(key, session);
    store?.write(key, {
      threads,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: stored.looks,
    });
    const lastRound = stored.rounds.at(-1);
    return {
      sends: Math.max(lastRound?.send ?? lastRound?.n ?? 0, stored.sends ?? 0),
      lastSubmittedAt: lastRound?.sentAt ?? null,
    };
  }

  /** Gets the session on a diff, or on the one the review shows. */
  get(selection: DiffSelection = this.current): CommentSession {
    const key = getDiffSelectionKey(selection);
    const existing = this.sessions.get(key);
    if (existing) return existing;

    const stored = this.readStored(key);
    const session: CommentSession = {
      threads: stored.threads,
      version: 0,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: stored.looks ?? [],
    };
    this.sessions.set(key, session);
    return session;
  }

  /** Gets the diff a request names with `base`, `target` and `baseMode`, or the one the review shows. */
  selectionIn({ base, target, baseMode }: Query): DiffSelection {
    const { current } = this;
    const hasBase = typeof base === 'string';
    const hasTarget = typeof target === 'string';
    if (!hasBase && !hasTarget && typeof baseMode !== 'string') return current;

    return createDiffSelection(
      hasBase ? base : current.baseCommitish,
      hasTarget ? target : current.targetCommitish,
      baseMode === 'merge-base' ? baseMode : undefined,
    );
  }

  /** Gets the session on the diff a request names. */
  sessionIn(query: Query): CommentSession {
    return this.get(this.selectionIn(query));
  }

  save(selection: DiffSelection = this.current, session = this.get(selection)): void {
    this.options.store?.write(getDiffSelectionKey(selection), {
      threads: session.threads,
      rounds: session.rounds,
      threadSnapshots: session.threadSnapshots,
      sends: this.options.sends(),
      looks: session.looks,
    });
  }

  /**
   * Shows the diff the review resolves to now. After a commit the reviewer approved, its session
   * comes along: against HEAD that commit moves the base, and the base names the review.
   */
  moveTo(next: DiffSelection, isAfterCommit: boolean): void {
    const previous = this.current;
    this.current = next;
    if (!isAfterCommit || diffSelectionsEqual(previous, next)) return;
    const session = this.get(previous);
    this.sessions.set(getDiffSelectionKey(next), session);
    this.save(next, session);
  }

  /** Replaces the threads on a diff. If they changed, saves them, tells open pages and returns true. */
  updateThreads(selection: DiffSelection, threads: DiffCommentThread[]): boolean {
    const session = this.get(selection);
    const previous = JSON.stringify(session.threads);
    session.threads = threads;
    if (previous === JSON.stringify(threads)) return false;

    this.noteThreadSnapshots(getDiffSelectionKey(selection), session);
    session.version += 1;
    this.save(selection, session);
    this.tellCommentsChanged(session, new Date().toISOString());
    return true;
  }

  /** Starts a round. Each send records the working tree, so the review can show what changed since. */
  recordRound(send: number, sentAt: string, diagrams: ReviewRound['diagrams']): void {
    const session = this.get();
    const n = (session.rounds.at(-1)?.n ?? 0) + 1;
    const snapshot = this.options.store?.snapshot(getDiffSelectionKey(this.current), n);
    session.rounds = [...session.rounds, { n, send, sentAt, snapshot, diagrams }];
    // A look that became a comment goes out with it, so there's nothing left to come back to.
    session.looks = this.openLooks(session);
    this.save();
    this.tellCommentsChanged(session, sentAt);
  }

  /** Marks the round a send started as done by the agent, so the page can open it. */
  finishRound(send: number): void {
    const session = this.get();
    const round = session.rounds.find((candidate) => (candidate.send ?? candidate.n) === send);
    if (!round || round.doneAt) return;
    round.doneAt = new Date().toISOString();
    this.save();
    this.tellCommentsChanged(session, round.doneAt);
  }

  openLooks(session: CommentSession): Look[] {
    const threadIds = new Set(session.threads.map((thread) => thread.id));
    return session.looks.filter((look) => isOpenLook(look, threadIds));
  }

  /** Gets the open questions no agent has been handed yet. */
  untakenLooks(): Look[] {
    return this.openLooks(this.get()).filter(
      (look) => isWaiting(look) && !this.takenQuestions.has(look.messages.at(-1)?.id ?? ''),
    );
  }

  /** Hands the open questions to the agent as text, once each. If there are none, returns an empty string. */
  takeQuestions(): string {
    const looks = this.untakenLooks();
    const text = looks
      .map((look) => {
        const isFirst = !look.messages.some((message) => this.takenQuestions.has(message.id));
        return formatQuestion(look, isFirst);
      })
      .join('\n\n');
    for (const look of looks) {
      for (const message of look.messages) this.takenQuestions.add(message.id);
    }
    return text;
  }

  saveLooks(session: CommentSession, looks: Look[]): void {
    session.looks = looks;
    if (session === this.get()) this.save();
    this.options.broadcast({ type: 'looksChanged', timestamp: new Date().toISOString() });
  }

  private readStored(key: string): StoredReview {
    return this.options.store?.read(key) ?? { threads: [], rounds: [], threadSnapshots: {} };
  }

  // Each new thread records the code it was written against, so its history starts there.
  private noteThreadSnapshots(key: string, session: CommentSession): void {
    const { store } = this.options;
    if (!store) return;
    const fresh = session.threads.filter((thread) => !session.threadSnapshots[thread.id]);
    if (fresh.length === 0) return;
    const commit = store.snapshot(key, `t-${Date.now()}`);
    if (!commit) return;
    for (const thread of fresh) session.threadSnapshots[thread.id] = commit;
  }

  private tellCommentsChanged({ version }: CommentSession, timestamp: string): void {
    this.options.broadcast({ type: 'commentsChanged', version, timestamp });
  }
}

function toCommentThread(thread: DiffCommentThread): CommentThread {
  const { line, side } = thread.position;
  return {
    id: thread.id,
    file: thread.filePath,
    line: typeof line === 'number' ? line : [line.start, line.end],
    side,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    codeContent: thread.codeSnapshot?.content,
    messages: thread.messages,
    category: thread.category,
    tags: thread.tags,
  };
}

/** Writes a session's comments as text, for an agent or a terminal. If there are none, returns an empty string. */
export const commentsText = ({ threads }: CommentSession): string =>
  threads.length > 0 ? formatCommentsOutput(threads.map(toCommentThread)) : '';
