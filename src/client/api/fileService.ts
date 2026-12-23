import { queryOptions } from '@tanstack/react-query';

import { api } from './api';

export type LineCount = { oldLineCount?: number; newLineCount?: number };

/** The address of a file as it was at a ref, or as it is now for the ref `working`. */
const url = (review: string, file: string, ref: string) =>
  `${review}/api/blob/${encodeURIComponent(file)}?ref=${encodeURIComponent(ref)}`;

export const fileService = {
  url,
  text: (review: string, file: string, ref: string) => api.getText(url(review, file, ref)),
  blob: (address: string) => api.getBlob(address),
  isGenerated: async (review: string, file: string, ref: string) => {
    const path = `${review}/api/generated-status/${encodeURIComponent(file)}`;
    const answer = await api.get<{ isGenerated?: unknown }>(path, { params: { ref } });
    return answer.isGenerated === true;
  },
  lineCount: (
    review: string,
    file: string,
    refs: { oldRef?: string; newRef?: string; oldPath?: string },
  ) => api.get<LineCount>(`${review}/api/line-count/${encodeURIComponent(file)}`, { params: refs }),
};

/**
 * A file's text at a ref. Every use shares one call while it runs, but nothing is kept after: a ref
 * like `working` or a branch name moves.
 */
export const fileTextQuery = (review: string, file: string, ref: string, version?: unknown) =>
  queryOptions({
    queryKey: ['file', review, file, ref, version],
    queryFn: () => fileService.text(review, file, ref),
    staleTime: 0,
    gcTime: 0,
  });
