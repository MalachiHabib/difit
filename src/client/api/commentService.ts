import type { DiffSide } from '../../types/diff';
import { REVIEWER_AUTHOR } from '../../utils/reviewProtocol';
import { api } from './api';
import type { SavedReview } from './reviewService';

export type NewComment = {
  filePath: string;
  body: string;
  side: DiffSide;
  line: number | { start: number; end: number };
  codeSnapshot?: { content: string };
};

const author = REVIEWER_AUTHOR;
const commentPath = (review: string, id: string) =>
  `${review}/api/comments/${encodeURIComponent(id)}`;
const messagePath = (review: string, id: string, messageId: string) =>
  `${commentPath(review, id)}/messages/${encodeURIComponent(messageId)}`;

export const commentService = {
  add: (review: string, { side, line, ...comment }: NewComment) =>
    api.post<SavedReview & { ids: string[] }>(`${review}/api/comments`, {
      type: 'thread',
      ...comment,
      position: { side, line },
      author,
    }),
  reply: (review: string, threadId: string, body: string) =>
    api.post<SavedReview>(`${review}/api/comments`, { type: 'reply', threadId, body, author }),
  edit: (review: string, id: string, messageId: string, body: string) =>
    api.patch<SavedReview>(messagePath(review, id, messageId), { body }),
  /** Removes a comment and everything under it. */
  remove: (review: string, id: string) => api.delete<SavedReview>(commentPath(review, id)),
  /** Removes a message, or its whole comment when it's the first one. */
  removeMessage: (review: string, id: string, messageId: string) =>
    api.delete<SavedReview>(messagePath(review, id, messageId)),
};
