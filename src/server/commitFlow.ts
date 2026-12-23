import {
  type CommitRequest,
  type CommitState,
  formatCommitRequest,
} from '../utils/commitRequest.js';

import { headCommit, readRepoState } from './repoState.js';

type CommitFlowOptions = {
  repoPath: string;
  /** Whether the review is of the working tree. If not, there's nothing to commit or push. */
  isWorkingTree: boolean;
  /** Wakes the agent waiting on the review, and returns the number of the send that did. */
  wakeAgent: () => number;
  onChange: () => void;
};

/**
 * The reviewer's request to commit, then push. Each step they take wakes the agent waiting on the
 * review, but it isn't feedback, so it doesn't start a round.
 */
export class CommitFlow {
  request: CommitRequest | null = null;
  // The commit the branch was on at approval, so reins can tell whether the agent committed.
  private headAtApproval: string | undefined;

  constructor(private readonly options: CommitFlowOptions) {}

  state(): CommitState {
    const { isWorkingTree, repoPath } = this.options;
    return { request: this.request, repo: isWorkingTree ? readRepoState(repoPath) : null };
  }

  /** Whether the reviewer approved a commit, so the base may move under the review. */
  isCommitting(): boolean {
    return this.request?.status === 'approved' || this.request?.status === 'committed';
  }

  /** What the agent has to do about send `send`, as text, or an empty string. */
  textFor(send: number): string {
    return this.request?.send === send ? formatCommitRequest(this.request) : '';
  }

  askForMessage(notes: string): void {
    const message = this.request?.status === 'proposed' ? this.request.message : '';
    this.askAgent({ status: 'requested', notes, message });
  }

  propose(request: CommitRequest, message: string): void {
    this.set({ ...request, status: 'proposed', message });
  }

  approve(message: string): void {
    this.headAtApproval = headCommit(this.options.repoPath);
    this.askAgent({ status: 'approved', message });
  }

  askForPush(): void {
    this.askAgent({ status: 'pushing' });
  }

  cancel(): void {
    this.set(null);
  }

  /**
   * Moves the request on once the agent has dealt with send `after`. Whether it committed comes
   * from git, so a commit that failed goes back to the reviewer.
   */
  settle(after: number): void {
    const { request } = this;
    if (!request || after < request.send) return;
    if (request.status === 'requested') this.set(null);
    if (request.status === 'approved') {
      const isCommitted = headCommit(this.options.repoPath) !== this.headAtApproval;
      this.set({ ...request, status: isCommitted ? 'committed' : 'proposed' });
    }
    if (request.status === 'pushing') this.set({ ...request, status: 'committed' });
  }

  private askAgent(
    request: Pick<CommitRequest, 'status'> & Partial<Omit<CommitRequest, 'send'>>,
  ): void {
    const send = this.options.wakeAgent();
    this.set({ notes: '', message: '', ...request, send });
  }

  private set(next: CommitRequest | null): void {
    if (next === this.request) return;
    this.request = next;
    this.options.onChange();
  }
}
