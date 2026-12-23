import { WHOLE_REVIEW } from '../../review/comments';
import type { CommentThread } from '../types';
import { isReviewer } from '../../utils/reviewProtocol';

export function isAgentStarted(thread: CommentThread): boolean {
  const root = thread.messages[0];
  return root !== undefined && !isReviewer(root.author);
}

export function agentNotes(threads: CommentThread[]): CommentThread[] {
  return threads.filter((thread) => thread.file === WHOLE_REVIEW && isAgentStarted(thread));
}

export function threadLocation(thread: CommentThread): string {
  if (thread.file === WHOLE_REVIEW) return 'General';
  const line = Array.isArray(thread.line) ? `${thread.line[0]}-${thread.line[1]}` : thread.line;
  return `${thread.file}:${line}`;
}
