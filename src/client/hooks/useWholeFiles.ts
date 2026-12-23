import { useCallback, useEffect, useRef, useState } from 'react';

import type { DiffFile } from '../../types/diff';
import { type WholeFile, wholeFileFromText } from '../utils/fileView';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

interface UseWholeFilesOptions {
  targetCommitish?: string;
  baseCommitish?: string;
  /** Changes on every diff load, so a reload reads files again. */
  diffIdentity?: string | number;
}

interface UseWholeFilesResult {
  wholeFiles: ReadonlyMap<string, WholeFile>;
  /** Reads the file from the target revision, once per diff load. */
  loadWholeFile: (file: DiffFile) => void;
}

async function fetchTargetText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to read the file: ${response.statusText}`);
  }
  return response.text();
}

/**
 * Whole files for the File view, read the same way Full Preview reads them: from the target
 * revision, or from disk for the working tree. A file is read only when it is shown, and a reload
 * keeps the old text on screen until the new text arrives.
 */
export function useWholeFiles({
  baseCommitish,
  targetCommitish,
  diffIdentity,
}: UseWholeFilesOptions): UseWholeFilesResult {
  const [wholeFiles, setWholeFiles] = useState<ReadonlyMap<string, WholeFile>>(new Map());
  // Which path was read for which diff load, so each is read once per load.
  const requestedRef = useRef(new Map<string, string | number | undefined>());
  const revisionRef = useRef(0);
  const reviewUrl = useReviewUrl();

  useEffect(() => {
    revisionRef.current += 1;
    requestedRef.current.clear();
    setWholeFiles(new Map());
  }, [baseCommitish, targetCommitish]);

  const loadWholeFile = useCallback(
    (file: DiffFile) => {
      if (!targetCommitish) return;
      const requested = requestedRef.current;
      if (requested.has(file.path) && requested.get(file.path) === diffIdentity) return;
      requested.set(file.path, diffIdentity);
      const revision = revisionRef.current;

      setWholeFiles((current) =>
        current.has(file.path) ? current : new Map(current).set(file.path, { status: 'loading' }),
      );

      void fetchTargetText(
        reviewUrl(
          `/api/blob/${encodeURIComponent(file.path)}?ref=${encodeURIComponent(targetCommitish)}`,
        ),
      )
        .then(wholeFileFromText)
        .catch(
          (error: unknown): WholeFile => ({
            status: 'unavailable',
            reason: error instanceof Error ? error.message : 'The file could not be read.',
          }),
        )
        .then((wholeFile) => {
          if (revisionRef.current !== revision) return;
          setWholeFiles((current) => new Map(current).set(file.path, wholeFile));
        });
    },
    [targetCommitish, diffIdentity, reviewUrl],
  );

  return { wholeFiles, loadWholeFile };
}
