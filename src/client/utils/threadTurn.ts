import type { CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { isReviewer } from '../../utils/reviewProtocol';

/** Whose move a thread is waiting on. */
export type ThreadTurn = 'you' | 'agent';

/** Says whose turn a thread is: the agent's if the user wrote the last message, otherwise the user's. */
export function threadTurn(thread: CommentThread): ThreadTurn {
  return isReviewer(thread.messages.at(-1)?.author) ? 'agent' : 'you';
}

/** Formats a thread's location as file and line, or file and line range. If it is a general comment, returns "General". */
export function threadLocation(thread: CommentThread): string {
  if (thread.file === GENERAL_THREAD_PATH) return 'General';
  const line = Array.isArray(thread.line) ? `${thread.line[0]}-${thread.line[1]}` : thread.line;
  return `${thread.file}:${line}`;
}
