import type { ReviewContents } from '../../review/model';
import { api } from './api';

/** What the server answers with: the whole review, and how many times it has changed. */
export type SavedReview = ReviewContents & { version: number };

/** The review's comments, rounds and design questions. `review` is the open review's address, like `/r/abc`. */
export const reviewService = {
  get: (review: string) => api.get<SavedReview>(`${review}/api/review`),
};
