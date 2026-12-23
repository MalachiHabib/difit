import { api } from './api';
import type { SavedReview } from './reviewService';

export const sendService = {
  send: (review: string) => api.post<SavedReview>(`${review}/api/sends`),
};
