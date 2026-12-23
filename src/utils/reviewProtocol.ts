export const REVIEWER_AUTHOR = 'User';

export const isReviewer = (author?: string): boolean => author?.trim() === REVIEWER_AUTHOR;

export const NOISE_REQUEST_PREFIX = 'Hide from the diff:';
