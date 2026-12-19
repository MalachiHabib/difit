/**
 * Where finishing the review is: waiting on the agent for a message, waiting on the reviewer to
 * approve it, waiting on the agent to commit, committed, or waiting on the agent to push.
 */
type CommitRequestStatus = 'requested' | 'proposed' | 'approved' | 'committed' | 'pushing';

/** A reviewer's request for the agent to commit, and the agent's proposed message. */
export interface CommitRequest {
  status: CommitRequestStatus;
  notes: string;
  message: string;
  /** The send that woke the agent for it. */
  send: number;
}

/** Where the branch under review is in git. */
export interface RepoState {
  branch: string;
  /** Whether anything in the working tree isn't committed yet. */
  isDirty: boolean;
  /** Whether a remote has the latest commit. */
  isPushed: boolean;
  /** Whether there's a branch to push, a remote to push it to, and something it doesn't have. */
  canPush: boolean;
}

export interface CommitState {
  request: CommitRequest | null;
  /** Null when the review isn't of the working tree, so there's nothing to commit or push. */
  repo: RepoState | null;
}

const section = (title: string, lines: string[]) =>
  [title, '==================================================', ...lines].join('\n');

/**
 * Formats the commit request for the agent. If there is nothing for the agent to act on, returns an
 * empty string.
 */
export function formatCommitRequest(request: CommitRequest | null): string {
  if (!request || request.status === 'proposed' || request.status === 'committed') return '';

  if (request.status === 'pushing') {
    return section('Push', [
      'The reviewer said to push. Push the branch the way your rules say to, then wait again.',
    ]);
  }

  if (request.status === 'approved') {
    return section('Commit', [
      "The reviewer approved this commit message. Commit with it, then wait again. Don't push: the",
      'reviewer is asked about that next.',
      '',
      request.message,
    ]);
  }

  const lines = [
    'The reviewer asked you to commit. Propose a commit message with',
    '`difit commit propose --port <port> --message <message>`, then wait for approval.',
  ];
  if (request.message) lines.push('', 'Your last proposal:', request.message);
  if (request.notes) lines.push('', 'The reviewer says:', request.notes);
  return section('Commit', lines);
}
