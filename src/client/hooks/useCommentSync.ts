import { useCallback, useEffect, useRef, useState } from 'react';

import type { DiffCommentThread } from '../../types/diff';

interface UseCommentSyncOptions {
  getCommentApiUrl: (path: string) => string;
  /** Names the review whose comments these are. Null until the diff has loaded. */
  commentsContextKey: string | null;
  threads: DiffCommentThread[];
  replaceThreads: (threads: DiffCommentThread[]) => void;
  /** Whether the review was started with --clean. */
  shouldClear: boolean | undefined;
  clearViewedFiles: () => void;
}

/** Loads the review's comments from the server, the only place they're kept, then sends it each change. */
export function useCommentSync({
  getCommentApiUrl,
  commentsContextKey,
  threads,
  replaceThreads,
  shouldClear,
  clearViewedFiles,
}: UseCommentSyncOptions) {
  const [bootstrappedCommentsKey, setBootstrappedCommentsKey] = useState<string | null>(null);
  const hasBootstrappedComments =
    commentsContextKey !== null && commentsContextKey === bootstrappedCommentsKey;
  const skipNextCommentSyncRef = useRef(false);
  // Last server comment version seen; echoed back as baseVersion so the server can detect concurrent writes.
  const serverCommentVersionRef = useRef<number | null>(null);
  const commentSyncRef = useRef(Promise.resolve());

  useEffect(() => {
    if (commentsContextKey !== bootstrappedCommentsKey) {
      skipNextCommentSyncRef.current = false;
    }
  }, [bootstrappedCommentsKey, commentsContextKey]);

  const fetchServerThreads = useCallback(async (): Promise<DiffCommentThread[]> => {
    const response = await fetch(getCommentApiUrl('/api/comments-json'));
    if (!response.ok) {
      throw new Error(`Failed to fetch comments: ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as {
      version?: number;
      threads?: DiffCommentThread[];
    };
    if (typeof payload.version === 'number') {
      serverCommentVersionRef.current = payload.version;
    }
    return Array.isArray(payload.threads) ? payload.threads : [];
  }, [getCommentApiUrl]);

  const syncThreadsToServer = useCallback(
    async (nextThreads: DiffCommentThread[]) => {
      const response = await fetch(getCommentApiUrl('/api/comments'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threads: nextThreads,
          baseVersion: serverCommentVersionRef.current ?? undefined,
        }),
      });
      if (!response.ok) {
        return;
      }

      const result = (await response.json()) as {
        version?: number;
        merged?: boolean;
        threads?: DiffCommentThread[];
      };
      if (typeof result.version === 'number') {
        serverCommentVersionRef.current = result.version;
      }
      // Server merged in a concurrent change; adopt it so we don't push a stale set back.
      if (result.merged && Array.isArray(result.threads)) {
        skipNextCommentSyncRef.current = true;
        replaceThreads(result.threads);
      }
    },
    [getCommentApiUrl, replaceThreads],
  );

  const handleCommentsChanged = useCallback(async () => {
    try {
      const serverThreads = await fetchServerThreads();
      skipNextCommentSyncRef.current = true;
      replaceThreads(serverThreads);
      if (commentsContextKey) {
        setBootstrappedCommentsKey(commentsContextKey);
      }
    } catch (commentsError) {
      console.error('Failed to refresh comments from server:', commentsError);
    }
  }, [commentsContextKey, fetchServerThreads, replaceThreads]);

  // The server has already cleared the comments for --clean. Viewed files are only kept here.
  const hasCleanedRef = useRef(false);
  useEffect(() => {
    if (!shouldClear || hasCleanedRef.current) return;
    hasCleanedRef.current = true;
    clearViewedFiles();
  }, [shouldClear, clearViewedFiles]);

  // Nothing is sent until this works, or a failed load would replace the server's comments with none.
  useEffect(() => {
    if (!commentsContextKey || bootstrappedCommentsKey === commentsContextKey) return;
    let cancelled = false;
    void fetchServerThreads().then(
      (serverThreads) => {
        if (cancelled) return;
        skipNextCommentSyncRef.current = true;
        replaceThreads(serverThreads);
        setBootstrappedCommentsKey(commentsContextKey);
      },
      (loadError: unknown) => {
        if (!cancelled) console.error('Failed to load comments from the server:', loadError);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [bootstrappedCommentsKey, commentsContextKey, fetchServerThreads, replaceThreads]);

  // Send comments to server whenever they change and before page unload
  useEffect(() => {
    if (!hasBootstrappedComments) {
      return;
    }

    const data = JSON.stringify({
      threads,
      baseVersion: serverCommentVersionRef.current ?? undefined,
    });
    const commentsApiUrl = getCommentApiUrl('/api/comments');

    // Also handle page unload
    const sendCommentsBeforeUnload = () => {
      // Use sendBeacon for reliable delivery during page unload, including empty states.
      navigator.sendBeacon(commentsApiUrl, data);
    };

    window.addEventListener('beforeunload', sendCommentsBeforeUnload);

    if (skipNextCommentSyncRef.current) {
      skipNextCommentSyncRef.current = false;
      return () => {
        window.removeEventListener('beforeunload', sendCommentsBeforeUnload);
      };
    }

    // One at a time, each on the version the last one made: overlapping writes look like someone
    // else's, and get merged, which would bring back a comment just deleted.
    commentSyncRef.current = commentSyncRef.current
      .then(() => syncThreadsToServer(threads))
      .catch((syncError) => {
        console.error('Failed to sync comments:', syncError);
      });

    return () => {
      window.removeEventListener('beforeunload', sendCommentsBeforeUnload);
    };
  }, [getCommentApiUrl, hasBootstrappedComments, syncThreadsToServer, threads]);

  return { syncThreadsToServer, handleCommentsChanged };
}
