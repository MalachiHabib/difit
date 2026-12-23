import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { DiffFile } from '../../types/diff';
import { fileTextQuery } from '../api/fileService';
import { useReviewAddress } from '../page/ReviewAddressContext';

/** One side of the file, or nothing when that side has no file to read. */
function useSide(path: string, ref: string | undefined, isThere: boolean) {
  const review = useReviewAddress();
  const canRead = isThere && Boolean(ref) && ref !== 'stdin';
  const { data, isLoading, error } = useQuery({
    ...fileTextQuery(review, path, ref ?? ''),
    enabled: canRead,
  });
  return {
    canRead,
    isLoading,
    text: canRead ? (data ?? null) : null,
    // Text that was read stays, even if reading it again fails.
    error: canRead && data === undefined ? error : null,
  };
}

/** Loads a Markdown file whole on both sides of the diff. If one side fails, keeps the other and says so. */
export function useMarkdownSources(
  file: DiffFile,
  baseCommitish: string | undefined,
  targetCommitish: string | undefined,
) {
  const base = useSide(file.oldPath || file.path, baseCommitish, file.status !== 'added');
  const target = useSide(file.path, targetCommitish, file.status !== 'deleted');
  const isPreviewLoading = base.isLoading || target.isLoading;

  // Both sides show at once, so a preview never flashes with one of them missing.
  const baseText = isPreviewLoading ? null : base.text;
  const targetText = isPreviewLoading ? null : target.text;
  const contents = useMemo(() => ({ base: baseText, target: targetText }), [baseText, targetText]);
  const fullPreviewContent = file.status === 'deleted' ? baseText : targetText;

  const sides = [base, target].filter(({ canRead }) => canRead);
  const failures = isPreviewLoading ? [] : sides.flatMap(({ error }) => error ?? []);
  const haveAllFailed = failures.length > 0 && failures.length === sides.length;
  const failedSide = base.error ? 'Base' : 'Target';

  return {
    contents,
    isPreviewLoading,
    previewError: haveAllFailed
      ? failures.map(({ message }) => `Failed to fetch preview: ${message}`).join('; ')
      : null,
    partialFailureLabel:
      failures.length > 0 && !haveAllFailed
        ? `${failedSide} content unavailable — showing partial preview.`
        : null,
    fullPreviewContent,
    hasFullPreview: fullPreviewContent !== null,
  };
}
