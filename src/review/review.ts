import { createId } from '../utils/createId.js';
import { REVIEWER_AUTHOR } from '../utils/reviewProtocol.js';

import { AgentPresence } from './agentPresence.js';
import type { ReviewSubmissions } from './agentStatus.js';
import type { NewComment } from './commentInput.js';
import { addComments, editMessage, isNamed, removeComment } from './comments.js';
import { formatCommentsOutput } from './commentText.js';
import { CommitFlow } from './commitFlow.js';
import { buildComment, formatHeldSpots, formatQuestion, isOpenLook, isWaiting } from './looks.js';
import { type Look, type LookSpot, type ReviewContents, ReviewError, type Round } from './model.js';
import type { ReviewStore } from './reviewStore.js';

type ReviewParts = {
  /** Where the review is saved. A diff piped in on stdin has no repository to save it in. */
  store: ReviewStore | undefined;
  /** Names the diff under review, which is what it's saved by. */
  key: string;
  repoPath: string;
  /** Whether the review is of the working tree. If not, there's nothing to commit or push. */
  isWorkingTree: boolean;
  /** Reads the review's diagrams as they are now. */
  readDiagrams: () => Round['diagrams'];
};

type Question = LookSpot & { id?: string; body: string; viewing?: string; name?: string };

/**
 * One review: its comments, rounds and design questions, and everything that can happen to them.
 * The page and the CLI both end up here. It knows nothing about HTTP or the terminal.
 */
export class Review {
  readonly agent = new AgentPresence();
  readonly commit: CommitFlow;
  /** Goes up with every change, so a page can tell it has to load the review again. */
  version = 0;
  private saved: ReviewContents = { comments: [], rounds: [], looks: [] };
  private key: string;
  // Questions an agent has been handed. Kept in memory, so after a relaunch they go out again.
  private readonly takenQuestions = new Set<string>();

  constructor(private readonly parts: ReviewParts) {
    this.key = parts.key;
    this.load();
    this.commit = new CommitFlow({
      repoPath: parts.repoPath,
      isWorkingTree: parts.isWorkingTree,
      wakeAgent: () => {
        this.agent.wake();
        this.save();
        return this.agent.sends;
      },
      onChange: () => this.touch(),
    });
  }

  get contents(): ReviewContents {
    return this.saved;
  }

  // ---- Comments

  /** Adds comments and replies. Gives the ids of the comments they're in, and what it skipped. */
  add(added: NewComment[]): { ids: string[]; warnings: string[] } {
    const { comments, ids, warnings } = addComments(this.saved.comments, added, this.round);
    if (comments !== this.saved.comments) {
      // Each new comment keeps the code it was written about, so its history starts there.
      const isNew = ({ id }: { id: string }) =>
        !this.saved.comments.some((comment) => comment.id === id);
      const snapshot = comments.some(isNew)
        ? this.parts.store?.snapshot(this.key, `t-${Date.now()}`)
        : undefined;
      this.change({
        comments: comments.map((comment) => (isNew(comment) ? { ...comment, snapshot } : comment)),
      });
    }
    return { ids, warnings };
  }

  edit(id: string, messageId: string, body: string): void {
    if (!body) throw new ReviewError('invalid', 'A message needs text');
    this.changeComments(editMessage(this.saved.comments, id, messageId, body));
  }

  /** Removes a comment, or only one message of it. */
  remove(id: string, messageId?: string): void {
    this.changeComments(removeComment(this.saved.comments, id, messageId));
  }

  /** Marks comments as seen, each named by id or by place, like "src/app.ts:L42". Gives their ids. */
  acknowledge(names: string[], author = 'Agent'): string[] {
    const found = names.map((name) => this.saved.comments.find((item) => isNamed(item, name)));
    const missing = names.filter((_, index) => !found[index]);
    if (missing.length > 0) {
      throw new ReviewError('missing', `No thread found for: ${missing.join(', ')}`);
    }
    return this.add(
      found.map((comment) => ({ isReply: true, threadId: comment?.id, author, body: '✓' })),
    ).ids;
  }

  /** Everything the agent has to act on, as text. */
  text(): string {
    return [
      this.commentsText(),
      formatHeldSpots(this.openLooks()),
      this.commit.textFor(this.agent.sends),
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  commentsText(): string {
    const { comments } = this.saved;
    return comments.length > 0 ? formatCommentsOutput(comments) : '';
  }

  // ---- Rounds

  /** Sends what the reviewer wrote, which starts a round. */
  send(): void {
    // New feedback comes first: a commit asked for before it would miss what it changes.
    this.commit.cancel();
    this.agent.wake();
    const n = this.round + 1;
    const round: Round = {
      n,
      send: this.agent.sends,
      sentAt: new Date().toISOString(),
      snapshot: this.parts.store?.snapshot(this.key, n),
      diagrams: this.parts.readDiagrams(),
    };
    this.change({
      comments: this.saved.comments.map((comment) => ({
        ...comment,
        messages: comment.messages.map(({ isEdited: _, ...message }) => ({
          ...message,
          round: message.round ?? n,
        })),
      })),
      rounds: [...this.saved.rounds, round],
      // A look that became a comment goes out with it, so there's nothing left to come back to.
      looks: this.openLooks(),
    });
  }

  /** The agent waits for the reviewer again. If it names a send, it has dealt with that one. */
  agentIsWaiting(send?: number): void {
    this.agent.markIdle();
    if (send === undefined) return;
    const { rounds } = this.saved;
    if (rounds.some((round) => round.send === send && !round.doneAt)) {
      const doneAt = new Date().toISOString();
      this.change({
        rounds: rounds.map((round) => (round.send === send ? { ...round, doneAt } : round)),
      });
    }
    this.commit.settle(send);
  }

  /** The send count and what the agent is doing. */
  submissions(): ReviewSubmissions {
    return this.agent.state(this.untakenLooks().length);
  }

  // ---- Design questions

  /** Asks about a spot, or asks more in a look that's open. It reaches the agent without a round. */
  ask({ id, body, viewing, file, start, end, name }: Question): Look {
    const known = this.saved.looks.find((look) => look.id === id);
    const isSpot = file && Number.isInteger(start) && Number.isInteger(end);
    if (!body || (!known && !isSpot)) {
      throw new ReviewError('invalid', 'A question needs text and a place in the code');
    }
    const message = {
      id: createId(),
      from: 'reviewer' as const,
      body,
      at: new Date().toISOString(),
      ...(viewing && { viewing }),
    };
    const look: Look = known
      ? { ...known, commentId: undefined, messages: [...known.messages, message] }
      : { id: createId().slice(0, 8), file, start, end, name, messages: [message] };
    this.change({ looks: [...this.saved.looks.filter((other) => other !== known), look] });
    return look;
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
    if (text) this.agent.markWorking();
    return text;
  }

  answer(id: string, body: string): void {
    const look = this.look(id);
    if (!body) throw new ReviewError('invalid', 'An answer needs text');
    const message = {
      id: createId(),
      from: 'agent' as const,
      body,
      at: new Date().toISOString(),
    };
    this.changeLook(look, { messages: [...look.messages, message] });
  }

  /** Turns an answer into a comment. The look comes back if that comment is removed before a send. */
  build(id: string, answerId: string, note: string): void {
    const look = this.look(id);
    const { file, start, end } = look;
    const body = buildComment(look, answerId, note);
    const on = { file, side: 'new' as const, start, end };
    const { ids } = this.add([{ isReply: false, on, body, author: REVIEWER_AUTHOR }]);
    this.changeLook(look, { commentId: ids[0] });
  }

  drop(id: string): void {
    this.change({ looks: this.saved.looks.filter((look) => look.id !== id) });
  }

  // ---- What it's saved as

  /**
   * Shows the diff the review resolves to now. After a commit the reviewer approved, the review
   * comes along: against HEAD that commit moves the base, and the base names the review.
   */
  moveTo(key: string): void {
    if (key === this.key) return;
    this.key = key;
    if (this.commit.isCommitting()) this.save();
    else this.load();
    this.touch();
  }

  /** Counts a change the review doesn't hold itself, such as a setting. */
  touch(): void {
    this.version += 1;
  }

  /** The latest round, or 0 before the first. */
  private get round(): number {
    return this.saved.rounds.at(-1)?.n ?? 0;
  }

  private load(): void {
    const { store } = this.parts;
    if (!store) return;
    const { sends, ...contents } = store.read(this.key);
    this.saved = contents;
    this.agent.sends = Math.max(sends, this.agent.sends);
  }

  private save(): void {
    this.parts.store?.write(this.key, { ...this.saved, sends: this.agent.sends });
  }

  private change(changed: Partial<ReviewContents>): void {
    this.saved = { ...this.saved, ...changed };
    this.save();
    this.touch();
  }

  private changeComments(comments: ReviewContents['comments'] | null): void {
    if (!comments) throw new ReviewError('missing', 'No such comment');
    this.change({ comments });
  }

  private look(id: string): Look {
    const look = this.saved.looks.find((other) => other.id === id);
    if (!look) throw new ReviewError('missing', `No design question ${id}`);
    return look;
  }

  private changeLook(look: Look, changed: Partial<Look>): void {
    this.change({
      looks: this.saved.looks.map((other) =>
        other.id === look.id ? { ...look, ...changed } : other,
      ),
    });
  }

  private openLooks(): Look[] {
    const ids = new Set(this.saved.comments.map(({ id }) => id));
    return this.saved.looks.filter((look) => isOpenLook(look, ids));
  }

  private untakenLooks(): Look[] {
    return this.openLooks().filter(
      (look) => isWaiting(look) && !this.takenQuestions.has(look.messages.at(-1)?.id ?? ''),
    );
  }
}
