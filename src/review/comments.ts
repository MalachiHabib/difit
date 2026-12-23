import { createId } from '../utils/createId.js';
import { isReviewer } from '../utils/reviewProtocol.js';

import type { NewComment } from './commentInput.js';
import type { Comment, Message } from './model.js';

/** Stands in for a file path in a comment that's on the whole review. */
export const WHOLE_REVIEW = 'general';

/** Writes a comment's place the way agents name it, like "src/app.ts:L4-L9". */
export function placeOf({ on }: Pick<Comment, 'on'>): string {
  if (on === 'review') return WHOLE_REVIEW;
  return `${on.file}:L${on.start}${on.end === on.start ? '' : `-L${on.end}`}`;
}

/** Whether `name` is a comment's id, or its place as file and last line. */
export function isNamed({ id, on }: Comment, name: string): boolean {
  if (name === id) return true;
  if (on === 'review') return name === WHOLE_REVIEW || name === `${WHOLE_REVIEW}:L1`;
  return name === `${on.file}:L${on.end}`;
}

const isSamePlace = (one: Comment['on'], other: Comment['on'] | undefined): boolean =>
  one === 'review' || other === 'review' || !other
    ? one === other
    : placeOf({ on: one }) === placeOf({ on: other }) && one.side === other.side;

const isSameMessage = (message: Message, { id, author, body, at }: NewComment): boolean =>
  message.id === id ||
  ((message.author ?? '') === (author ?? '') &&
    message.body === body &&
    (at === undefined || message.at === at));

/** Finds what a reply answers. Of several comments on a place, it's the one last spoken on. */
function findTarget(comments: Comment[], { threadId, on }: NewComment): Comment | undefined {
  if (threadId) return comments.find(({ id }) => id === threadId);
  const lastAt = ({ messages }: Comment) => messages.at(-1)?.at ?? '';
  return comments
    .filter((comment) => isSamePlace(comment.on, on))
    .reduce<Comment | undefined>(
      (best, comment) => (best && lastAt(best) >= lastAt(comment) ? best : comment),
      undefined,
    );
}

/**
 * Adds comments and replies. What was already said isn't said again, so a relaunch can bring the
 * same comments. `round` is the latest one, which is where an agent's message belongs.
 */
export function addComments(existing: Comment[], added: NewComment[], round: number) {
  let comments = existing;
  const ids: string[] = [];
  const warnings: string[] = [];
  for (const item of added) {
    const message: Message = {
      id: item.id ?? createId(),
      author: item.author,
      body: item.body,
      at: item.at ?? new Date().toISOString(),
      ...(!isReviewer(item.author) && { round }),
    };
    if (item.isReply) {
      const target = findTarget(comments, item);
      if (!target) {
        const where = item.threadId ?? (item.on ? placeOf({ on: item.on }) : '');
        warnings.push(`Skipped a reply to ${where} because there is no comment there.`);
        continue;
      }
      ids.push(target.id);
      // The reviewer can give the same answer twice, just not twice in a row.
      const said = isReviewer(item.author) ? target.messages.slice(-1) : target.messages;
      if (said.some((other) => isSameMessage(other, item))) continue;
      comments = comments.map((comment) =>
        comment === target ? { ...comment, messages: [...comment.messages, message] } : comment,
      );
    } else if (item.on) {
      const { on, code } = item;
      const same = comments.find(
        ({ id, on: place, messages: [first] }) =>
          id === item.id || (isSamePlace(place, on) && first && isSameMessage(first, item)),
      );
      ids.push(same?.id ?? message.id);
      if (!same) comments = [...comments, { id: message.id, on, code, messages: [message] }];
    }
  }
  return { comments, ids, warnings };
}

/** Rewrites one message. If it isn't there, returns null. */
export function editMessage(
  comments: Comment[],
  id: string,
  messageId: string,
  body: string,
): Comment[] | null {
  const comment = comments.find((other) => other.id === id);
  if (!comment?.messages.some((message) => message.id === messageId)) return null;
  const messages = comment.messages.map((message) =>
    message.id === messageId
      ? { ...message, body, ...(message.round !== undefined && { isEdited: true }) }
      : message,
  );
  return comments.map((other) => (other === comment ? { ...comment, messages } : other));
}

/** Removes a comment, or with `messageId`, one message of it. Without its first message there's no comment left. If it isn't there, returns null. */
export function removeComment(
  comments: Comment[],
  id: string,
  messageId?: string,
): Comment[] | null {
  const comment = comments.find((other) => other.id === id);
  if (!comment) return null;
  if (messageId === undefined || comment.messages[0]?.id === messageId) {
    return comments.filter((other) => other !== comment);
  }
  const messages = comment.messages.filter((message) => message.id !== messageId);
  if (messages.length === comment.messages.length) return null;
  return comments.map((other) => (other === comment ? { ...comment, messages } : other));
}
