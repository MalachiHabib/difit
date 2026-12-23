import { useCallback, useState } from 'react';

import { type DiffCommentThread, type DiffSide } from '../../types/diff';
import { createId } from '../../utils/createId';
import { getLanguageFromPath } from '../utils/languageDetection';
import { REVIEWER_AUTHOR } from '../../utils/reviewProtocol';

interface AddThreadParams {
  filePath: string;
  body: string;
  side: DiffSide;
  line: number | { start: number; end: number };
  codeSnapshot?: DiffCommentThread['codeSnapshot'];
}

interface ReplyToThreadParams {
  threadId: string;
  body: string;
}

interface UseDiffCommentsReturn {
  threads: DiffCommentThread[];
  replaceThreads: (threads: DiffCommentThread[]) => void;
  addThread: (params: AddThreadParams) => DiffCommentThread;
  replyToThread: (params: ReplyToThreadParams) => void;
  removeThread: (threadId: string) => void;
  removeMessage: (threadId: string, messageId: string) => void;
  updateMessage: (threadId: string, messageId: string, newBody: string) => void;
}

/** The comments on the page, and what the reviewer can do to them. `useCommentSync` saves them. */
export function useDiffComments(): UseDiffCommentsReturn {
  const [threads, setThreads] = useState<DiffCommentThread[]>([]);

  const addThread = useCallback(
    (params: AddThreadParams): DiffCommentThread => {
      const now = new Date().toISOString();
      const threadId = createId();
      const newThread: DiffCommentThread = {
        id: threadId,
        filePath: params.filePath,
        createdAt: now,
        updatedAt: now,
        position: {
          side: params.side,
          line: params.line,
        },
        codeSnapshot: params.codeSnapshot || {
          content: '',
          language: getLanguageFromPath(params.filePath),
        },
        messages: [
          {
            id: threadId,
            body: params.body,
            author: REVIEWER_AUTHOR,
            createdAt: now,
            updatedAt: now,
          },
        ],
      };

      const newThreads = [...threads, newThread];
      setThreads(newThreads);
      return newThread;
    },
    [threads],
  );

  const replyToThread = useCallback(
    ({ threadId, body }: ReplyToThreadParams) => {
      const now = new Date().toISOString();
      const newThreads = threads.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              updatedAt: now,
              messages: [
                ...thread.messages,
                {
                  id: createId(),
                  body,
                  author: REVIEWER_AUTHOR,
                  createdAt: now,
                  updatedAt: now,
                },
              ],
            }
          : thread,
      );
      setThreads(newThreads);
    },
    [threads],
  );

  const removeThread = useCallback(
    (threadId: string) => {
      const newThreads = threads.filter((thread) => thread.id !== threadId);
      setThreads(newThreads);
    },
    [threads],
  );

  const removeMessage = useCallback(
    (threadId: string, messageId: string) => {
      const thread = threads.find((item) => item.id === threadId);
      if (!thread) return;

      const targetIndex = thread.messages.findIndex((message) => message.id === messageId);
      if (targetIndex < 0) {
        return;
      }

      if (targetIndex === 0) {
        removeThread(threadId);
        return;
      }

      const now = new Date().toISOString();
      const newThreads = threads.map((item) =>
        item.id === threadId
          ? {
              ...item,
              updatedAt: now,
              messages: item.messages.filter((message) => message.id !== messageId),
            }
          : item,
      );
      setThreads(newThreads);
    },
    [removeThread, threads],
  );

  const updateMessage = useCallback(
    (threadId: string, messageId: string, newBody: string) => {
      const now = new Date().toISOString();
      const newThreads = threads.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              updatedAt: now,
              messages: thread.messages.map((message) =>
                message.id === messageId ? { ...message, body: newBody, updatedAt: now } : message,
              ),
            }
          : thread,
      );
      setThreads(newThreads);
    },
    [threads],
  );

  return {
    threads,
    replaceThreads: setThreads,
    addThread,
    replyToThread,
    removeThread,
    removeMessage,
    updateMessage,
  };
}
