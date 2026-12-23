import { WHOLE_REVIEW } from '../../review/comments';
import type { CommentThread } from '../types';
import { isReviewer } from '../../utils/reviewProtocol';

/** Whether the agent wrote the comment that started a thread. */
export function isAgentStarted(thread: CommentThread): boolean {
  const root = thread.messages[0];
  return root !== undefined && !isReviewer(root.author);
}

/** The threads the agent started about the whole change. They have no line to sit on. */
export function agentNotes(threads: CommentThread[]): CommentThread[] {
  return threads.filter((thread) => thread.file === WHOLE_REVIEW && isAgentStarted(thread));
}

/** Formats a thread's location as file and line, or file and line range. If it is a general comment, returns "General". */
export function threadLocation(thread: CommentThread): string {
  if (thread.file === WHOLE_REVIEW) return 'General';
  const line = Array.isArray(thread.line) ? `${thread.line[0]}-${thread.line[1]}` : thread.line;
  return `${thread.file}:${line}`;
}
