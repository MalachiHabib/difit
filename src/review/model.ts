export type CommentPlace = { file: string; side: 'old' | 'new'; start: number; end: number };

export type Message = {
  id: string;
  author?: string;
  body: string;
  at: string;
  round?: number;
  isEdited?: boolean;
};

export type Comment = {
  id: string;
  on: CommentPlace | 'review';
  code?: string;
  snapshot?: string;
  messages: Message[];
};

export type Round = {
  n: number;
  send: number;
  sentAt: string;
  doneAt?: string;
  snapshot?: string;
  diagrams?: { path: string; source: string }[];
};

export type LookSpot = { file: string; start: number; end: number };

export type LookMessage = {
  id: string;
  from: 'reviewer' | 'agent';
  body: string;
  at: string;
  viewing?: string;
};

export type Look = LookSpot & {
  id: string;
  name?: string;
  messages: LookMessage[];
  commentId?: string;
};

export type ReviewContents = {
  comments: Comment[];
  rounds: Round[];
  looks: Look[];
  hidden: string[];
};

export class ReviewError extends Error {
  constructor(
    readonly reason: 'invalid' | 'missing' | 'conflict',
    message: string,
  ) {
    super(message);
  }
}
