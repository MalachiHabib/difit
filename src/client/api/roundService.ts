import type { DiffFile, FileChange } from '../../types/diff';
import type { AlsoChangedFile, ThreadHistory } from '../rounds/rounds';
import { api } from './api';

export const roundService = {
  histories: (review: string) =>
    api.get<Record<string, ThreadHistory>>(`${review}/api/rounds/histories`),
  changes: (review: string, n: number) =>
    api.get<{ files: FileChange[] }>(`${review}/api/rounds/${n}/changes`),
  alsoChanged: (review: string, n: number) =>
    api.get<{ files?: AlsoChangedFile[] }>(`${review}/api/rounds/${n}/also`),
  diff: (review: string, n: number) =>
    api.get<{ files?: DiffFile[] }>(`${review}/api/rounds/${n}/diff`),
};
