import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Look, LookSpot, ReviewContents } from '../../review/model';
import type { DiffSide } from '../../types/diff';
import { REVIEWER_AUTHOR } from '../../utils/reviewProtocol';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

type NewComment = {
  filePath: string;
  body: string;
  side: DiffSide;
  line: number | { start: number; end: number };
  codeSnapshot?: { content: string };
};

type Question = LookSpot & { id?: string; viewing?: string; body: string };

/** What the server answers with: the whole review, and how many times it has changed. */
type Saved = ReviewContents & { version: number };

const author = REVIEWER_AUTHOR;

/**
 * The review's comments, rounds and design questions, and everything the page can do to them. The
 * server keeps them and the page only shows them: each action is one call, and what it answers with
 * is what shows. If a call fails, the action throws and nothing on the page changes. Loads again
 * when `version` is newer than what shows.
 */
export function useReview(version: number | undefined) {
  const reviewUrl = useReviewUrl();
  const [contents, setContents] = useState<ReviewContents>({ comments: [], rounds: [], looks: [] });
  // Answers can come back out of order, so an older one never replaces a newer one.
  const shownVersion = useRef(-1);

  const call = useCallback(
    async <T extends Saved>(path: string, method = 'GET', body?: unknown): Promise<T> => {
      const response = await fetch(reviewUrl(path), {
        method,
        ...(body !== undefined && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const saved = (await response.json()) as T;
      if (saved.version > shownVersion.current) {
        shownVersion.current = saved.version;
        setContents(saved);
      }
      return saved;
    },
    [reviewUrl],
  );

  useEffect(() => {
    if (version === undefined || version <= shownVersion.current) return;
    call('/api/review').catch((error: unknown) =>
      console.error('Failed to load the review:', error),
    );
  }, [call, version]);

  const actions = useMemo(() => {
    const commentPath = (id: string, messageId?: string) =>
      `/api/comments/${encodeURIComponent(id)}${
        messageId === undefined ? '' : `/messages/${encodeURIComponent(messageId)}`
      }`;
    const act = async (path: string, method: string, body?: unknown) => {
      await call(path, method, body);
    };
    return {
      /** Adds a comment and gives its id. */
      addThread: async ({ side, line, ...comment }: NewComment): Promise<string> => {
        const { ids } = await call<Saved & { ids: string[] }>('/api/comments', 'POST', {
          type: 'thread',
          ...comment,
          position: { side, line },
          author,
        });
        return ids[0] ?? '';
      },
      replyToThread: (threadId: string, body: string) =>
        act('/api/comments', 'POST', { type: 'reply', threadId, body, author }),
      updateMessage: (threadId: string, messageId: string, body: string) =>
        act(commentPath(threadId, messageId), 'PATCH', { body }),
      /** Removes a message, or its whole thread when it's the first one. */
      removeMessage: (threadId: string, messageId: string) =>
        act(commentPath(threadId, messageId), 'DELETE'),
      removeThread: (threadId: string) => act(commentPath(threadId), 'DELETE'),
      /** Sends what's written to the agent, which starts a round. */
      send: () => act('/api/sends', 'POST'),
      /** Asks about a spot, or asks more in a look that's already open. */
      ask: async (question: Question) =>
        (await call<Saved & { look: Look }>('/api/looks', 'POST', question)).look,
      /** Turns an answer into a comment. */
      buildLook: (id: string, answerId: string, note?: string) =>
        act(`/api/looks/${id}/build`, 'POST', { answerId, note }),
      dropLook: (id: string) => act(`/api/looks/${id}`, 'DELETE'),
    };
  }, [call]);

  return { ...contents, ...actions };
}
