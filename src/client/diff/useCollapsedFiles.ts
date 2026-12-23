import { useCallback, useEffect, useRef, useState } from 'react';

import type { DiffFile, DiffResponse } from '../../types/diff';

interface UseCollapsedFilesOptions {
  diffData: DiffResponse | null;
  resolvedSelectionKey: string | null;
  viewedFiles: Set<string>;
  hasLoadedInitialViewedFiles: boolean;
  toggleFileViewed: (path: string, file: DiffFile) => Promise<void>;
  setFilesViewed: (files: DiffFile[], viewed: boolean) => Promise<void>;
  isFileScrolledPastContainerTop: (path: string) => boolean;
  scrollFileIntoDiffContainer: (path: string) => void;
}

export function useCollapsedFiles({
  diffData,
  resolvedSelectionKey,
  viewedFiles,
  hasLoadedInitialViewedFiles,
  toggleFileViewed,
  setFilesViewed,
  isFileScrolledPastContainerTop,
  scrollFileIntoDiffContainer,
}: UseCollapsedFilesOptions) {
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set());
  const collapsedInitializedRef = useRef(false);

  useEffect(() => {
    collapsedInitializedRef.current = false;
  }, [diffData?.repositoryId, resolvedSelectionKey, diffData?.commit]);

  useEffect(() => {
    if (!collapsedInitializedRef.current && hasLoadedInitialViewedFiles) {
      setCollapsedFiles(new Set(viewedFiles));
      collapsedInitializedRef.current = true;
    }
  }, [viewedFiles, hasLoadedInitialViewedFiles]);

  const toggleFileReviewed = useCallback(
    async (filePath: string) => {
      if (!diffData) return;

      const file = diffData.files.find((f) => f.path === filePath);
      if (!file) return;

      const wasViewed = viewedFiles.has(filePath);
      const shouldScrollToHeader = !wasViewed && isFileScrolledPastContainerTop(filePath);
      await toggleFileViewed(filePath, file);

      setCollapsedFiles((prev) => {
        const newSet = new Set(prev);
        if (!wasViewed) {
          newSet.add(filePath);
        } else {
          newSet.delete(filePath);
        }
        return newSet;
      });

      if (shouldScrollToHeader) {
        setTimeout(() => {
          scrollFileIntoDiffContainer(filePath);
        }, 100);
      }
    },
    [
      diffData,
      isFileScrolledPastContainerTop,
      scrollFileIntoDiffContainer,
      toggleFileViewed,
      viewedFiles,
    ],
  );

  const toggleFolderReviewed = useCallback(
    async (folderPath: string, reviewed: boolean) => {
      if (!diffData) return;

      const folderFiles = diffData.files.filter((file) => file.path.startsWith(`${folderPath}/`));
      if (folderFiles.length === 0) return;

      await setFilesViewed(folderFiles, reviewed);

      setCollapsedFiles((prev) => {
        const newSet = new Set(prev);
        folderFiles.forEach((file) => {
          if (reviewed) {
            newSet.add(file.path);
          } else {
            newSet.delete(file.path);
          }
        });
        return newSet;
      });
    },
    [diffData, setFilesViewed],
  );

  const toggleFileCollapsed = useCallback((filePath: string) => {
    setCollapsedFiles((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(filePath)) {
        newSet.delete(filePath);
      } else {
        newSet.add(filePath);
      }
      return newSet;
    });
  }, []);

  const toggleAllFilesCollapsed = useCallback(
    (shouldCollapse: boolean) => {
      if (!diffData) return;

      if (shouldCollapse) {
        setCollapsedFiles(new Set(diffData.files.map((f) => f.path)));
      } else {
        setCollapsedFiles(new Set());
      }
    },
    [diffData],
  );

  return {
    collapsedFiles,
    toggleFileReviewed,
    toggleFolderReviewed,
    toggleFileCollapsed,
    toggleAllFilesCollapsed,
  };
}
