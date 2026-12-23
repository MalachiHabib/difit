import type { DiffResponse } from '../../types/diff';
import { api } from './api';

export const diffService = {
  get: (review: string, ignoreWhitespace: boolean, signal?: AbortSignal) =>
    api.get<DiffResponse>(`${review}/api/diff`, { params: { ignoreWhitespace }, signal }),
};
