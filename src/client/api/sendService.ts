import { api } from './api';
import type { SavedReview } from './reviewService';

export const sendService = {
  /** Sends what's written to the agent, which starts a round. */
  send: (review: string) => api.post<SavedReview>(`${review}/api/sends`),
};
