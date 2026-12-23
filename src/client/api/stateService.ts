import type { PageState } from '../../types/reviews';
import { api } from './api';

export const stateService = {
  get: (page: string, reviewId?: string) =>
    api.get<PageState>('/api/state', { params: { page, review: reviewId } }),
  leave: (page: string) => api.beacon(`/api/pages/${page}/leave`),
};
