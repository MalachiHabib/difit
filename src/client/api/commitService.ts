import type { CommitState } from '../../review/commitRequest';
import { api } from './api';

export type CommitStep = 'request' | 'approve' | 'push';

export const commitService = {
  get: (review: string) => api.get<CommitState>(`${review}/api/commit`),
  take: (review: string, step: CommitStep, message?: string) =>
    api.post<CommitState>(`${review}/api/commit/${step}`, { message }),
};
