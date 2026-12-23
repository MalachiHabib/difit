/**
 * What a review is made of. A review has rounds and comments; a comment has messages, and each
 * message names the round it belongs to.
 */

/** Lines of one file, on the old or the new side of the diff. */
export type CommentPlace = { file: string; side: 'old' | 'new'; start: number; end: number };

export type Message = {
  id: string;
  author?: string;
  body: string;
  /** When it was written, as an ISO time. */
  at: string;
  /**
   * The round it went out in, or for an agent's message, the round it came back in: 0 before the
   * first. The reviewer's message has none until they press Send.
   */
  round?: number;
  /** Whether it was reworded after it went out, so it goes out again with the next send. */
  isEdited?: boolean;
};

export type Comment = {
  id: string;
  /** The code it was written about, or the whole review. */
  on: CommentPlace | 'review';
  /** The text of those lines when it was written. */
  code?: string;
  /** A commit holding all the code as it was then. */
  snapshot?: string;
  messages: Message[];
};

/** One press of Send. */
export type Round = {
  /** Which round it is, from 1. */
  n: number;
  /** The send that started it. Asking for a commit or a push is a send too, but not a round. */
  send: number;
  sentAt: string;
  /** When the agent went back to waiting for the next send. */
  doneAt?: string;
  /** A commit holding the code at the send. If the snapshot failed, undefined. */
  snapshot?: string;
  /** The diagram files as they were at the send, so an earlier round shows its own diagrams. */
  diagrams?: { path: string; source: string }[];
};

/** Lines of one file, as the file is now. */
export type LookSpot = { file: string; start: number; end: number };

export type LookMessage = {
  id: string;
  from: 'reviewer' | 'agent';
  body: string;
  at: string;
  /** The code the reviewer had on screen when they asked, when it wasn't the spot itself. */
  viewing?: string;
};

/**
 * A design conversation about one spot. It runs beside the rounds: a question reaches the agent
 * without a send, and nothing there is built until the reviewer turns an answer into a comment.
 */
export type Look = LookSpot & {
  id: string;
  /** The function or class the spot is in, so it can be found again once lines move. */
  name?: string;
  messages: LookMessage[];
  /** The comment an answer became. While that comment exists, the look is settled. */
  commentId?: string;
};

/** Everything that's saved about a review, and all a page needs to show it. */
export type ReviewContents = { comments: Comment[]; rounds: Round[]; looks: Look[] };

/** Why the review turned something away. The server gives each reason its own status. */
export class ReviewError extends Error {
  constructor(
    readonly reason: 'invalid' | 'missing' | 'conflict',
    message: string,
  ) {
    super(message);
  }
}
