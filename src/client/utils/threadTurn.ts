import type { CommentThread } from '../../types/diff';

/** Whose move a thread is waiting on. */
export type ThreadTurn = 'you' | 'agent';

/** Says whose turn a thread is: the agent's if the user wrote the last message, otherwise the user's. */
export function threadTurn(thread: CommentThread): ThreadTurn {
  return thread.messages.at(-1)?.author?.trim() === 'User' ? 'agent' : 'you';
}

/** Formats a thread's location as file and line, or file and line range. */
export function threadLocation(thread: CommentThread): string {
  const line = Array.isArray(thread.line) ? `${thread.line[0]}-${thread.line[1]}` : thread.line;
  return `${thread.file}:${line}`;
}
