import type { ReviewContents } from '../../review/model';
import { api } from './api';

export type SavedReview = ReviewContents & { version: number };

export const reviewService = {
  get: (review: string) => api.get<SavedReview>(`${review}/api/review`),
  setHidden: (review: string, globs: string[]) =>
    api.put<SavedReview>(`${review}/api/hidden`, { globs }),
};
