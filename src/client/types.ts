import type { DiffSide, LineNumber } from '../types/diff';
import type { Message } from '../review/model';

/** A comment as the page shows it: on the lines its code is on now. */
export type CommentThread = {
  id: string;
  /** The file it's on, or `general` when it's on the whole review. */
  file: string;
  line: LineNumber;
  side?: DiffSide;
  codeContent?: string;
  isOutdated?: boolean;
  /** True when the agent added a message since the reviewer last sent comments. */
  isNew?: boolean;
  /** The IDs of messages the agent added since the reviewer last sent comments. */
  newMessageIds?: string[];
  /** True when the reviewer's last message hasn't been sent to the agent yet. */
  isUnsent?: boolean;
  /** Where the comment was, when a round has removed its lines. */
  wasAt?: string;
  messages: Message[];
};
