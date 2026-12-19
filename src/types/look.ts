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
  threadId?: string;
};

/** A function, class or value near the spot. */
export type LookPlace = { file: string; line: number; name: string };

/** The code around a spot: what it sits in, what uses that, and what that uses. */
export type LookAround = LookSpot & {
  name?: string;
  usedBy: LookPlace[];
  uses: LookPlace[];
};
