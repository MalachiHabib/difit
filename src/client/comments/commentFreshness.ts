import type { Message } from '../../review/model';
import { isReviewer } from '../../utils/reviewProtocol';

export const getNewMessageIds = (messages: Message[], latest: number): string[] =>
  latest === 0
    ? []
    : messages
        .filter((message) => !isReviewer(message.author) && message.round === latest)
        .map((message) => message.id);

export const isUnsent = (message: Message | undefined): boolean =>
  message !== undefined &&
  isReviewer(message.author) &&
  (message.round === undefined || message.isEdited === true);
