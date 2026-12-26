import { createId } from '../utils/createId.js';
import { REVIEWER_AUTHOR } from '../utils/reviewProtocol.js';

import { AgentPresence } from './agentPresence.js';
import type { Handoff, ReviewSubmissions, TakenQuestions } from './agentStatus.js';
import type { NewComment } from './commentInput.js';
import { addComments, editMessage, isNamed, removeComment } from './comments.js';
import { formatCommentsOutput } from './commentText.js';
import { CommitFlow } from './commitFlow.js';
import { buildComment, formatHeldSpots, formatQuestion, isOpenLook, isWaiting } from './looks.js';
import { type Look, type LookSpot, type ReviewContents, ReviewError, type Round } from './model.js';
import { findPlaceWarnings, type ReviewedFiles } from './placeWarnings.js';
import type { ReviewStore } from './reviewStore.js';

type ReviewParts = {
  store: ReviewStore | undefined;
  key: string;
  repoPath: string;
  isWorkingTree: boolean;
  readDiagrams: () => Round['diagrams'];
  files: ReviewedFiles;
};

type Question = LookSpot & { id?: string; body: string; viewing?: string; name?: string };

export class Review {
  readonly agent = new AgentPresence();
  readonly commit: CommitFlow;
  version = 0;
  private saved: ReviewContents = { comments: [], rounds: [], looks: [], hidden: [] };
  private key: string;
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

  add(added: NewComment[]): { ids: string[]; warnings: string[] } {
    const { comments, ids, warnings } = addComments(this.saved.comments, added, this.round);
    if (comments !== this.saved.comments) {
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

  async addAndCheck(added: NewComment[]): Promise<{ ids: string[]; warnings: string[] }> {
    const { ids, warnings } = this.add(added);
    const misplaced = await findPlaceWarnings(added, this.parts.files).catch(() => []);
    return { ids, warnings: [...misplaced, ...warnings] };
  }

  edit(id: string, messageId: string, body: string): void {
    if (!body) throw new ReviewError('invalid', 'A message needs text');
    this.changeComments(editMessage(this.saved.comments, id, messageId, body));
  }

  remove(id: string, messageId?: string): void {
    this.changeComments(removeComment(this.saved.comments, id, messageId));
  }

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

  text(): string {
    return [
      this.commentsText(),
      formatHeldSpots(this.openLooks()),
      this.commit.textFor(this.agent.sends),
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  handoff(): Handoff {
    return {
      threads: this.saved.comments,
      held: this.openLooks().map(({ id, file, start, end }) => ({ id, file, start, end })),
      commit: this.commit.askFor(this.agent.sends),
    };
  }

  commentsText(): string {
    const { comments } = this.saved;
    return comments.length > 0 ? formatCommentsOutput(comments) : '';
  }

  send(): void {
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
      looks: this.openLooks(),
    });
  }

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

  submissions(): ReviewSubmissions {
    return this.agent.state(this.untakenLooks().length);
  }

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

  takeQuestions(): TakenQuestions {
    const questions = this.untakenLooks();
    const text = questions
      .map((look) => {
        const isFirst = !look.messages.some((message) => this.takenQuestions.has(message.id));
        return formatQuestion(look, isFirst);
      })
      .join('\n\n');
    for (const look of questions) {
      for (const message of look.messages) this.takenQuestions.add(message.id);
    }
    if (text) this.agent.markWorking();
    return { text, questions };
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

  moveTo(key: string): void {
    if (key === this.key) return;
    this.key = key;
    if (this.commit.isCommitting()) this.save();
    else this.load();
    this.touch();
  }

  hide(globs: string[]): void {
    if (globs.length === 0) throw new ReviewError('invalid', 'Expected at least one glob');
    this.setHidden([...this.saved.hidden, ...globs]);
  }

  setHidden(globs: string[]): void {
    this.change({ hidden: [...new Set(globs)] });
  }

  touch(): void {
    this.version += 1;
  }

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
