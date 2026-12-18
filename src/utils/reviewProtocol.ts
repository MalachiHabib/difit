/** The author name difit gives the reviewer's messages. Every other author is the agent. */
export const REVIEWER_AUTHOR = 'User';

/** Whether a message is the reviewer's. */
export const isReviewer = (author?: string): boolean => author?.trim() === REVIEWER_AUTHOR;

/** Starts a chat message that asks the agent to hide files: `difit noise hide` the globs it names. */
export const NOISE_REQUEST_PREFIX = 'Hide from the diff:';
