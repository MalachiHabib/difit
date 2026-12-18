import type { DiffCommentMessage } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';

/** Gets the IDs of agent messages added after the reviewer last sent comments. */
export function getNewMessageIds(
  messages: DiffCommentMessage[],
  lastSubmittedAt?: string | null,
): string[] {
  if (!lastSubmittedAt) return [];
  const since = Date.parse(lastSubmittedAt);
  if (!Number.isFinite(since)) return [];

  return messages
    .filter((message) => !isReviewer(message.author) && Date.parse(message.createdAt) > since)
    .map((message) => message.id);
}

/** Whether a message is the reviewer's and was written or edited after the last send. If nothing was sent yet, a reviewer message counts as unsent. */
export function isUnsent(
  message: DiffCommentMessage | undefined,
  lastSubmittedAt?: string | null,
): boolean {
  if (!message || !isReviewer(message.author)) return false;
  if (!lastSubmittedAt) return true;
  return Date.parse(message.updatedAt || message.createdAt) > Date.parse(lastSubmittedAt);
}
