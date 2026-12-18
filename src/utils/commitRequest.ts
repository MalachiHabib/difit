/** Where a commit request is: waiting on the agent, waiting on the reviewer, or approved. */
type CommitRequestStatus = 'requested' | 'proposed' | 'approved';

/** A reviewer's request for the agent to commit, and the agent's proposed message. */
export interface CommitRequest {
  status: CommitRequestStatus;
  notes: string;
  message: string;
  send: number;
}

/**
 * Formats the commit request for the agent. If there is nothing for the agent to act on, returns an
 * empty string.
 */
export function formatCommitRequest(request: CommitRequest | null): string {
  if (!request || request.status === 'proposed') return '';

  if (request.status === 'approved') {
    return [
      'Commit',
      '==================================================',
      'The reviewer approved this commit message. Commit with it, and push only if your rules say to:',
      '',
      request.message,
    ].join('\n');
  }

  const lines = [
    'Commit',
    '==================================================',
    'The reviewer asked you to commit. Propose a commit message with',
    '`difit commit propose --port <port> --message <message>`, then wait for approval.',
  ];
  if (request.message) lines.push('', 'Your last proposal:', request.message);
  if (request.notes) lines.push('', 'The reviewer says:', request.notes);
  return lines.join('\n');
}
