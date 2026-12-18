import type { CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';

/** Formats a thread's location as file and line, or file and line range. If it is a general comment, returns "General". */
export function threadLocation(thread: CommentThread): string {
  if (thread.file === GENERAL_THREAD_PATH) return 'General';
  const line = Array.isArray(thread.line) ? `${thread.line[0]}-${thread.line[1]}` : thread.line;
  return `${thread.file}:${line}`;
}
