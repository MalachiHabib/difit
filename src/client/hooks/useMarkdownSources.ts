import { useEffect, useMemo, useState } from 'react';

import type { DiffFile } from '../../types/diff';
import { useReviewUrl } from '../contexts/ReviewUrlContext';
import { blobPath } from '../utils/blobPath';

const isFetchableRef = (ref?: string) => Boolean(ref && ref !== 'stdin');

type PreviewSource = { path: string; ref: string } | null;

type PreviewSourcePair = {
  base: PreviewSource;
  target: PreviewSource;
};

type PreviewContents = {
  base: string | null;
  target: string | null;
};

/** Loads a Markdown file whole on both sides of the diff. If one side fails, keeps the other and says so. */
export function useMarkdownSources(
  file: DiffFile,
  baseCommitish: string | undefined,
  targetCommitish: string | undefined,
) {
  const reviewUrl = useReviewUrl();
  const [contents, setContents] = useState<PreviewContents>({ base: null, target: null });
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [partialFailureLabel, setPartialFailureLabel] = useState<string | null>(null);
  const [loadedSourcesKey, setLoadedSourcesKey] = useState<string | null>(null);

  const previewSources = useMemo<PreviewSourcePair>(() => {
    const target: PreviewSource =
      file.status === 'deleted'
        ? null
        : targetCommitish
          ? { path: file.path, ref: targetCommitish }
          : null;

    const base: PreviewSource =
      file.status === 'added'
        ? null
        : baseCommitish
          ? { path: file.oldPath || file.path, ref: baseCommitish }
          : null;

    return { base, target };
  }, [baseCommitish, targetCommitish, file.path, file.oldPath, file.status]);

  const previewSourcesKey = useMemo(() => {
    const baseKey = previewSources.base
      ? `${previewSources.base.ref}:${previewSources.base.path}`
      : '';
    const targetKey = previewSources.target
      ? `${previewSources.target.ref}:${previewSources.target.path}`
      : '';
    if (!baseKey && !targetKey) return null;
    return `${baseKey}|${targetKey}`;
  }, [previewSources]);

  useEffect(() => {
    const baseSource =
      previewSources.base && isFetchableRef(previewSources.base.ref) ? previewSources.base : null;
    const targetSource =
      previewSources.target && isFetchableRef(previewSources.target.ref)
        ? previewSources.target
        : null;

    if (!previewSourcesKey || (!baseSource && !targetSource)) {
      setContents({ base: null, target: null });
      setLoadedSourcesKey(null);
      setPreviewError(null);
      setPartialFailureLabel(null);
      setIsPreviewLoading(false);
      return;
    }

    let isCanceled = false;

    const fetchBlob = async (source: PreviewSource): Promise<string | null> => {
      if (!source) return null;
      const response = await fetch(reviewUrl(blobPath(source.path, source.ref)));
      if (!response.ok) {
        throw new Error(`Failed to fetch preview: ${response.statusText}`);
      }
      return response.text();
    };

    const run = async () => {
      if (previewSourcesKey !== loadedSourcesKey) {
        setContents({ base: null, target: null });
      }
      setIsPreviewLoading(true);
      setPreviewError(null);

      const [baseResult, targetResult] = await Promise.allSettled([
        fetchBlob(baseSource),
        fetchBlob(targetSource),
      ]);

      if (isCanceled) return;

      const nextBase = baseResult.status === 'fulfilled' ? baseResult.value : null;
      const nextTarget = targetResult.status === 'fulfilled' ? targetResult.value : null;

      const failures: string[] = [];
      if (baseSource && baseResult.status === 'rejected') {
        failures.push(
          baseResult.reason instanceof Error ? baseResult.reason.message : 'base fetch failed',
        );
      }
      if (targetSource && targetResult.status === 'rejected') {
        failures.push(
          targetResult.reason instanceof Error
            ? targetResult.reason.message
            : 'target fetch failed',
        );
      }

      setContents({ base: nextBase, target: nextTarget });
      setLoadedSourcesKey(previewSourcesKey);

      const baseFailed = baseSource !== null && baseResult.status === 'rejected';
      const targetFailed = targetSource !== null && targetResult.status === 'rejected';
      const allFailed =
        (baseSource ? baseFailed : true) &&
        (targetSource ? targetFailed : true) &&
        failures.length > 0;

      setPreviewError(allFailed ? failures.join('; ') : null);

      if (allFailed) {
        setPartialFailureLabel(null);
      } else if (baseFailed) {
        setPartialFailureLabel('Base content unavailable — showing partial preview.');
      } else if (targetFailed) {
        setPartialFailureLabel('Target content unavailable — showing partial preview.');
      } else {
        setPartialFailureLabel(null);
      }

      setIsPreviewLoading(false);
    };

    const relevantContent = file.status === 'deleted' ? contents.base : contents.target;

    if (previewSourcesKey !== loadedSourcesKey || relevantContent === null) {
      void run();
    } else {
      setIsPreviewLoading(false);
    }

    return () => {
      isCanceled = true;
    };
  }, [
    contents.base,
    contents.target,
    file.status,
    loadedSourcesKey,
    previewSources,
    previewSourcesKey,
    reviewUrl,
  ]);

  const fullPreviewContent = useMemo(
    () => (file.status === 'deleted' ? contents.base : contents.target),
    [contents.base, contents.target, file.status],
  );

  const hasFullPreview = useMemo(
    () => previewSourcesKey === loadedSourcesKey && fullPreviewContent !== null,
    [fullPreviewContent, loadedSourcesKey, previewSourcesKey],
  );

  return {
    contents,
    isPreviewLoading,
    previewError,
    partialFailureLabel,
    fullPreviewContent,
    hasFullPreview,
  };
}
