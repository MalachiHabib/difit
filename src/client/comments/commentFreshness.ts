import type { Message } from '../../review/model';
import { isReviewer } from '../../utils/reviewProtocol';

/** Gets the IDs of messages the agent added since the reviewer last sent comments, in round `latest`. */
export const getNewMessageIds = (messages: Message[], latest: number): string[] =>
  latest === 0
    ? []
    : messages
        .filter((message) => !isReviewer(message.author) && message.round === latest)
        .map((message) => message.id);

/** Whether a message is the reviewer's and still has to go out, being new or reworded. */
export const isUnsent = (message: Message | undefined): boolean =>
  message !== undefined &&
  isReviewer(message.author) &&
  (message.round === undefined || message.isEdited === true);
