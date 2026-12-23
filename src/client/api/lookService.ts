import type { LookAround } from '../../git/lookAround';
import type { Look, LookSpot } from '../../review/model';
import { api } from './api';
import type { SavedReview } from './reviewService';

export type Question = LookSpot & { id?: string; viewing?: string; body: string };

export type LookView = LookAround & { code: string };

export const lookService = {
  ask: (review: string, question: Question) =>
    api.post<SavedReview & { look: Look }>(`${review}/api/looks`, question),
  build: (review: string, id: string, answerId: string, note?: string) =>
    api.post<SavedReview>(`${review}/api/looks/${id}/build`, { answerId, note }),
  drop: (review: string, id: string) => api.delete<SavedReview>(`${review}/api/looks/${id}`),
  around: (review: string, file: string, line: number, name?: string) =>
    api.get<LookView>(`${review}/api/look-around`, { params: { file, line, name } }),
};
