import { headCommit, readRepoState } from '../git/repoState.js';

import {
  type CommitAsk,
  commitAsk,
  type CommitRequest,
  type CommitState,
  formatCommitRequest,
} from './commitRequest.js';
import { ReviewError } from './model.js';

type CommitFlowOptions = {
  repoPath: string;
  isWorkingTree: boolean;
  wakeAgent: () => number;
  onChange: () => void;
};

export class CommitFlow {
  request: CommitRequest | null = null;
  private headAtApproval: string | undefined;

  constructor(private readonly options: CommitFlowOptions) {}

  state(): CommitState {
    const { isWorkingTree, repoPath } = this.options;
    return { request: this.request, repo: isWorkingTree ? readRepoState(repoPath) : null };
  }

  isCommitting(): boolean {
    return this.request?.status === 'approved' || this.request?.status === 'committed';
  }

  textFor(send: number): string {
    return this.request?.send === send ? formatCommitRequest(this.request) : '';
  }

  askFor(send: number): CommitAsk | null {
    return this.request?.send === send ? commitAsk(this.request) : null;
  }

  askForMessage(notes: string): void {
    const message = this.request?.status === 'proposed' ? this.request.message : '';
    this.askAgent({ status: 'requested', notes, message });
  }

  propose(message: string): void {
    needsMessage(message);
    if (this.request?.status !== 'requested') {
      throw new ReviewError('conflict', 'The reviewer has not asked for a commit');
    }
    this.set({ ...this.request, status: 'proposed', message });
  }

  approve(message: string): void {
    needsMessage(message);
    if (this.request?.status !== 'proposed') {
      throw new ReviewError('conflict', 'There is no proposal to approve');
    }
    this.headAtApproval = headCommit(this.options.repoPath);
    this.askAgent({ status: 'approved', message });
  }

  askForPush(): void {
    const isBusy = this.request !== null && this.request.status !== 'committed';
    if (isBusy || !this.state().repo?.canPush) {
      throw new ReviewError('conflict', 'There is nothing to push');
    }
    this.askAgent({ status: 'pushing' });
  }

  cancel(): void {
    this.set(null);
  }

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

function needsMessage(message: string): void {
  if (!message) throw new ReviewError('invalid', 'A commit message is required');
}
