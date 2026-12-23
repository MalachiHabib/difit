import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { DiffCommentThread, DiffSide } from '../../types/diff';

type NewComment = {
  filePath: string;
  body: string;
  side: DiffSide;
  line: number | { start: number; end: number };
  codeSnapshot?: DiffCommentThread['codeSnapshot'];
};

/** What the server answers with: every comment, and how many times they've changed. */
type SavedComments = { version: number; threads: DiffCommentThread[] };

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return (await response.json()) as T;
}

/**
 * The review's comments. The server keeps them and the page only shows them: each action is one
 * call, and what it answers with is what shows. If a call fails, the action throws and nothing
 * on the page changes. Loads nothing until `isReady`.
 */
export function useComments(apiUrl: (path: string) => string, isReady: boolean) {
  const [threads, setThreads] = useState<DiffCommentThread[]>([]);
  // Answers can come back out of order, so an older one never replaces a newer one.
  const shown = useRef({ apiUrl, version: -1 });
  if (shown.current.apiUrl !== apiUrl) shown.current = { apiUrl, version: -1 };

  const show = useCallback(
    (saved: SavedComments) => {
      if (shown.current.apiUrl !== apiUrl || saved.version < shown.current.version) return;
      shown.current.version = saved.version;
      setThreads(saved.threads);
    },
    [apiUrl],
  );

  const reload = useCallback(async () => {
    try {
      show(await request<SavedComments>(apiUrl('/api/comments-json')));
    } catch (error) {
      console.error('Failed to load the comments:', error);
    }
  }, [apiUrl, show]);

  useEffect(() => {
    if (isReady) void reload();
  }, [isReady, reload]);

  const actions = useMemo(() => {
    const threadPath = (threadId: string) => `/api/comments/${encodeURIComponent(threadId)}`;
    const messagePath = (threadId: string, messageId: string) =>
      `${threadPath(threadId)}/messages/${encodeURIComponent(messageId)}`;
    const act = async (path: string, method: string, body?: unknown) =>
      show(await request<SavedComments>(apiUrl(path), method, body));

    return {
      /** Adds a comment and gives its id. */
      addThread: async ({ side, line, ...comment }: NewComment): Promise<string> => {
        const saved = await request<SavedComments & { id: string }>(
          apiUrl('/api/comments'),
          'POST',
          { ...comment, position: { side, line } },
        );
        show(saved);
        return saved.id;
      },
      replyToThread: (threadId: string, body: string) =>
        act(`${threadPath(threadId)}/messages`, 'POST', { body }),
      updateMessage: (threadId: string, messageId: string, body: string) =>
        act(messagePath(threadId, messageId), 'PATCH', { body }),
      /** Removes a message, or its whole thread when it's the first one. */
      removeMessage: (threadId: string, messageId: string) =>
        act(messagePath(threadId, messageId), 'DELETE'),
      removeThread: (threadId: string) => act(threadPath(threadId), 'DELETE'),
    };
  }, [apiUrl, show]);

  return { threads, reload, ...actions };
}
