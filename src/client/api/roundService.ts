import type { DiffFile, FileChange } from '../../types/diff';
import type { AlsoChangedFile, ThreadHistory } from '../rounds/rounds';
import { api } from './api';

export const roundService = {
  /** Where each comment's lines are now and what changed near them, round by round. */
  histories: (review: string) =>
    api.get<Record<string, ThreadHistory>>(`${review}/api/rounds/histories`),
  /** What changed in the working tree after a send. */
  changes: (review: string, n: number) =>
    api.get<{ files: FileChange[] }>(`${review}/api/rounds/${n}/changes`),
  /** What a round changed that none of its comments explains. */
  alsoChanged: (review: string, n: number) =>
    api.get<{ files?: AlsoChangedFile[] }>(`${review}/api/rounds/${n}/also`),
  diff: (review: string, n: number) =>
    api.get<{ files?: DiffFile[] }>(`${review}/api/rounds/${n}/diff`),
};
