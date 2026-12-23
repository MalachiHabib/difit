import type { CommentThread } from '../types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { DiffFile, DiffResponse } from '../../types/diff';
import { wholeFileUnavailableReason } from '../utils/fileView';
import {
  EMPTY_MERGED_CHUNKS_STATE,
  buildMergedChunksState,
  expansionFor,
  getMergedChunksForVersion,
} from '../utils/mergedChunks';
import { useCodeView } from './useCodeView';
import { useExpandedLines, type MergedChunk } from './useExpandedLines';
import { useWholeFiles } from './useWholeFiles';

const EMPTY_MERGED_CHUNKS: MergedChunk[] = [];

interface UseFileChunksOptions {
  diffData: DiffResponse | null;
  diffDataVersion: number;
  renderedFilePaths: Set<string>;
  collapsedFiles: Set<string>;
}

/**
 * The lines each file shows: its diff with whatever was expanded, or the whole file. Navigation,
 * comments and rendering all read them from here, so they agree.
 */
export function useFileChunks({
  diffData,
  diffDataVersion,
  renderedFilePaths,
  collapsedFiles,
}: UseFileChunksOptions) {
  const {
    isLoading: isExpandLoading,
    expandLines,
    expandAllBetweenChunks,
    prefetchFileContent,
    getMergedChunks,
    lastUpdatedAt,
  } = useExpandedLines({
    baseCommitish: diffData?.baseCommitish,
    targetCommitish: diffData?.targetCommitish,
    diffIdentity: diffDataVersion,
  });

  const getMergedChunksRef = useRef(getMergedChunks);
  useEffect(() => {
    getMergedChunksRef.current = getMergedChunks;
  }, [getMergedChunks]);

  // File view: a file shown whole takes the place of its diff chunks, so rendering, keyboard
  // navigation and comments all work on the same lines.
  const codeView = useCodeView(diffData?.view);
  const { viewOf, toggleFile } = codeView;
  const { wholeFiles, loadWholeFile } = useWholeFiles({
    baseCommitish: diffData?.baseCommitish,
    targetCommitish: diffData?.targetCommitish,
    diffIdentity: diffDataVersion,
  });
  const targetCommitishForWholeFiles = diffData?.targetCommitish;
  const wantsWholeFile = useCallback(
    (file: DiffFile) =>
      viewOf(file.path) === 'file' &&
      wholeFileUnavailableReason(file, targetCommitishForWholeFiles) === undefined,
    [viewOf, targetCommitishForWholeFiles],
  );
  const wholeChunksOf = useCallback(
    (file: DiffFile): MergedChunk[] | undefined => {
      if (!wantsWholeFile(file)) return undefined;
      const wholeFile = wholeFiles.get(file.path);
      return wholeFile?.status === 'ready' ? [wholeFile.chunk] : undefined;
    },
    [wantsWholeFile, wholeFiles],
  );

  const [mergedChunksState, setMergedChunksState] = useState(EMPTY_MERGED_CHUNKS_STATE);
  const filesByPath = useMemo(() => {
    const map = new Map<string, DiffFile>();
    diffData?.files.forEach((file) => {
      map.set(file.path, file);
    });
    return map;
  }, [diffData]);

  // Recompute merged chunks for the current fetched diff only.
  useEffect(() => {
    if (!diffData) {
      setMergedChunksState(EMPTY_MERGED_CHUNKS_STATE);
      return;
    }

    setMergedChunksState(
      buildMergedChunksState(
        diffDataVersion,
        renderedFilePaths,
        filesByPath,
        (file) => wholeChunksOf(file) ?? getMergedChunksRef.current(file),
      ),
    );
  }, [diffData, diffDataVersion, filesByPath, renderedFilePaths, lastUpdatedAt, wholeChunksOf]);

  // Read a whole file only once it is rendered and open, as the diff itself renders lazily.
  useEffect(() => {
    renderedFilePaths.forEach((path) => {
      const file = filesByPath.get(path);
      if (file && !collapsedFiles.has(path) && wantsWholeFile(file)) {
        loadWholeFile(file);
      }
    });
  }, [renderedFilePaths, filesByPath, collapsedFiles, wantsWholeFile, loadWholeFile]);

  // Create files with merged chunks for keyboard navigation
  const navigableFiles = useMemo(() => {
    if (!diffData) return [];
    return diffData.files.map((file) => ({
      ...file,
      chunks:
        getMergedChunksForVersion(mergedChunksState, diffDataVersion, file.path) || file.chunks,
    }));
  }, [diffData, diffDataVersion, mergedChunksState]);

  const toggleWholeFile = useCallback(
    (path: string) => {
      const file = filesByPath.get(path);
      if (file && !wholeFileUnavailableReason(file, targetCommitishForWholeFiles)) toggleFile(path);
    },
    [filesByPath, targetCommitishForWholeFiles, toggleFile],
  );

  const chunksOf = useCallback(
    (path: string) =>
      getMergedChunksForVersion(mergedChunksState, diffDataVersion, path) ?? EMPTY_MERGED_CHUNKS,
    [mergedChunksState, diffDataVersion],
  );

  return {
    filesByPath,
    navigableFiles,
    chunksOf,
    codeView,
    wholeFiles,
    toggleWholeFile,
    isExpandLoading,
    expandLines,
    expandAllBetweenChunks,
    prefetchFileContent,
  };
}

interface UseRevealedThreadsOptions {
  threadsByFile: Map<string, CommentThread[]>;
  filesByPath: Map<string, DiffFile>;
  chunksOf: (path: string) => MergedChunk[];
  diffDataVersion: number;
  expandLines: ReturnType<typeof useExpandedLines>['expandLines'];
}

/**
 * A comment written in a round's whole file can be on a line the diff leaves out: open it up, so
 * every comment shows on its code here too.
 */
export function useRevealedThreads({
  threadsByFile,
  filesByPath,
  chunksOf,
  diffDataVersion,
  expandLines,
}: UseRevealedThreadsOptions) {
  const revealedRef = useRef(new Set<string>());
  useEffect(() => {
    for (const [path, fileThreads] of threadsByFile) {
      const file = filesByPath.get(path);
      const chunks = chunksOf(path);
      if (!file || chunks.length === 0) continue;
      for (const thread of fileThreads) {
        if (thread.side === 'old') continue;
        const line = Array.isArray(thread.line) ? thread.line[1] : thread.line;
        const key = `${diffDataVersion}:${path}:${line}`;
        if (revealedRef.current.has(key)) continue;
        const expansion = expansionFor(chunks, line);
        if (!expansion) continue;
        revealedRef.current.add(key);
        void expandLines(file, expansion.chunkIndex, expansion.direction, expansion.count);
      }
    }
  }, [threadsByFile, filesByPath, chunksOf, diffDataVersion, expandLines]);
}
