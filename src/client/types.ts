import type { DiffSide, LineNumber } from '../types/diff';
import type { Message } from '../review/model';

export type CommentThread = {
  id: string;
  file: string;
  line: LineNumber;
  side?: DiffSide;
  codeContent?: string;
  isOutdated?: boolean;
  isNew?: boolean;
  newMessageIds?: string[];
  isUnsent?: boolean;
  wasAt?: string;
  messages: Message[];
};
