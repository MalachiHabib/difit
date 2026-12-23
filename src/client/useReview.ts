import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { commentService, type NewComment } from './api/commentService';
import { lookService, type Question } from './api/lookService';
import { reviewService, type SavedReview } from './api/reviewService';
import { sendService } from './api/sendService';
import { useReviewAddress } from './page/ReviewAddressContext';

const NOTHING_YET: SavedReview = { version: -1, comments: [], rounds: [], looks: [], hidden: [] };
const REVIEW_KEY = ['review'];

const keepNewest = (shown: unknown, next: unknown) =>
  shown && (next as SavedReview).version <= (shown as SavedReview).version ? shown : next;

function useAction<Args extends unknown[], Answer extends SavedReview>(
  action: (review: string, ...args: Args) => Promise<Answer>,
) {
  const review = useReviewAddress();
  const cache = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationFn: (args: Args) => action(review, ...args),
    onSuccess: (saved) => cache.setQueryData<SavedReview>(REVIEW_KEY, saved),
  });
  return mutateAsync;
}

export function useReview(version: number | undefined) {
  const review = useReviewAddress();
  const { data: saved = NOTHING_YET, refetch } = useQuery({
    queryKey: REVIEW_KEY,
    queryFn: () => reviewService.get(review),
    enabled: version !== undefined,
    structuralSharing: keepNewest,
  });
  const isOutOfDate = saved !== NOTHING_YET && version !== undefined && version > saved.version;
  useEffect(() => {
    if (isOutOfDate) void refetch();
  }, [isOutOfDate, version, refetch]);

  const add = useAction(commentService.add);
  const reply = useAction(commentService.reply);
  const edit = useAction(commentService.edit);
  const remove = useAction(commentService.remove);
  const removeMessage = useAction(commentService.removeMessage);
  const send = useAction(sendService.send);
  const ask = useAction(lookService.ask);
  const build = useAction(lookService.build);
  const drop = useAction(lookService.drop);
  const hide = useAction(reviewService.setHidden);

  const actions = useMemo(
    () => ({
      addThread: async (comment: NewComment) => (await add([comment])).ids[0] ?? '',
      replyToThread: async (threadId: string, body: string) => {
        await reply([threadId, body]);
      },
      updateMessage: async (threadId: string, messageId: string, body: string) => {
        await edit([threadId, messageId, body]);
      },
      removeMessage: async (threadId: string, messageId: string) => {
        await removeMessage([threadId, messageId]);
      },
      removeThread: async (threadId: string) => {
        await remove([threadId]);
      },
      send: async () => {
        await send([]);
      },
      ask: async (question: Question) => (await ask([question])).look,
      buildLook: async (id: string, answerId: string, note?: string) => {
        await build([id, answerId, note]);
      },
      dropLook: async (id: string) => {
        await drop([id]);
      },
      setHidden: async (globs: string[]) => {
        await hide([globs]);
      },
    }),
    [add, reply, edit, removeMessage, remove, send, ask, build, drop, hide],
  );

  return { ...saved, ...actions };
}
