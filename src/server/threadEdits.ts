import type { DiffCommentThread, ThreadCommentImport } from '../types/diff.js';
import { createId } from '../utils/createId.js';
import { REVIEWER_AUTHOR } from '../utils/reviewProtocol.js';

/** What the reviewer writes for a new comment. */
export type NewComment = Pick<
  ThreadCommentImport,
  'filePath' | 'position' | 'body' | 'codeSnapshot'
>;

const messageFromReviewer = (body: string, now: string) => ({
  id: createId(),
  body,
  author: REVIEWER_AUTHOR,
  createdAt: now,
  updatedAt: now,
});

/** Makes the thread a new comment starts. */
export function startThread({
  filePath,
  position,
  body,
  codeSnapshot,
}: NewComment): DiffCommentThread {
  const now = new Date().toISOString();
  return {
    id: createId(),
    filePath,
    createdAt: now,
    updatedAt: now,
    position,
    codeSnapshot,
    messages: [messageFromReviewer(body, now)],
  };
}

/** Changes one thread and leaves the rest. If there's no such thread, or `edit` finds nothing to change, returns null. */
function editThread(
  threads: DiffCommentThread[],
  threadId: string,
  edit: (thread: DiffCommentThread, now: string) => DiffCommentThread | null,
): DiffCommentThread[] | null {
  const thread = threads.find(({ id }) => id === threadId);
  const now = new Date().toISOString();
  const edited = thread && edit(thread, now);
  if (!edited) return null;
  return threads.map((other) => (other === thread ? { ...edited, updatedAt: now } : other));
}

/** Adds the reviewer's reply to a thread. If there's no such thread, returns null. */
export const addReply = (threads: DiffCommentThread[], threadId: string, body: string) =>
  editThread(threads, threadId, (thread, now) => ({
    ...thread,
    messages: [...thread.messages, messageFromReviewer(body, now)],
  }));

/** Rewrites one message. If it isn't there, returns null. */
export const editMessage = (
  threads: DiffCommentThread[],
  threadId: string,
  messageId: string,
  body: string,
) =>
  editThread(threads, threadId, (thread, now) =>
    thread.messages.some(({ id }) => id === messageId)
      ? {
          ...thread,
          messages: thread.messages.map((message) =>
            message.id === messageId ? { ...message, body, updatedAt: now } : message,
          ),
        }
      : null,
  );

/** Removes a thread. If it isn't there, returns null. */
export function removeThread(
  threads: DiffCommentThread[],
  threadId: string,
): DiffCommentThread[] | null {
  const left = threads.filter(({ id }) => id !== threadId);
  return left.length < threads.length ? left : null;
}

/** Removes one message, or the whole thread when it's the first one. If it isn't there, returns null. */
export function removeMessage(
  threads: DiffCommentThread[],
  threadId: string,
  messageId: string,
): DiffCommentThread[] | null {
  const thread = threads.find(({ id }) => id === threadId);
  if (thread?.messages[0]?.id === messageId) return removeThread(threads, threadId);
  return editThread(threads, threadId, ({ messages, ...rest }) => {
    const left = messages.filter(({ id }) => id !== messageId);
    return left.length < messages.length ? { ...rest, messages: left } : null;
  });
}
