import { useCallback, useMemo, useState } from 'react';

import type { DiffCommentThread, DiffFile } from '../../types/diff';
import type { LookSpot } from '../../types/look';
import { getAgentState, type ReviewSubmissions } from '../../utils/agentStatus';
import { buildComment, isOpenLook } from '../../utils/looks';
import type { LookPaneProps } from '../components/LookPane';
import type { useComments } from './useComments';
import { useLooks } from './useLooks';

interface UseLookPaneOptions {
  getCommentApiUrl: (path: string) => string;
  lookChanges: number;
  threads: DiffCommentThread[];
  addThread: ReturnType<typeof useComments>['addThread'];
  /** Says so on the page if saving fails. */
  report: (action: Promise<unknown>) => void;
}

/** The spot the reviewer is looking closer at, and its conversation once there is one. */
export function useLookPane({
  getCommentApiUrl,
  lookChanges,
  threads,
  addThread,
  report,
}: UseLookPaneOptions) {
  const [lookAt, setLookAt] = useState<(LookSpot & { id?: string }) | null>(null);
  const { looks, ask: askLook, settle, drop } = useLooks(getCommentApiUrl, lookChanges);
  const openLooks = useMemo(() => {
    const threadIds = new Set(threads.map((thread) => thread.id));
    return looks.filter((look) => isOpenLook(look, threadIds));
  }, [looks, threads]);
  const openLook = useCallback(
    (spot: LookSpot, question?: string) => {
      // Looking again at the same code goes back to its conversation.
      const known = openLooks.find(
        (look) => look.file === spot.file && look.start <= spot.end && look.end >= spot.start,
      );
      setLookAt(known ?? spot);
      if (!question) return;
      void askLook({ ...spot, id: known?.id, body: question }).then((look) => {
        if (look) setLookAt((at) => (at ? look : at));
      });
    },
    [askLook, openLooks],
  );
  const activeLook = lookAt?.id ? openLooks.find((look) => look.id === lookAt.id) : undefined;

  const lookPaneProps = (view: {
    submissions: ReviewSubmissions | null;
    filesByPath: Map<string, DiffFile>;
    version: number;
    syntaxTheme: LookPaneProps['syntaxTheme'];
  }): LookPaneProps | null =>
    lookAt && {
      spot: lookAt,
      look: activeLook,
      agent: view.submissions ? getAgentState(view.submissions) : 'away',
      changedFiles: new Set(view.filesByPath.keys()),
      version: view.version,
      syntaxTheme: view.syntaxTheme,
      onAsk: async (body, viewing) => {
        const { file, start, end } = lookAt;
        const look = await askLook({
          file,
          start,
          end,
          id: activeLook?.id,
          body,
          viewing,
        });
        if (look) setLookAt((now) => (now ? look : now));
        return look !== null;
      },
      onBuild: (answerId, note) => {
        if (!activeLook) return;
        const { id, file, start, end } = activeLook;
        const build = async () => {
          const threadId = await addThread({
            filePath: file,
            body: buildComment(activeLook, answerId, note),
            side: 'new',
            line: start === end ? start : { start, end },
          });
          setLookAt(null);
          await settle(id, threadId);
        };
        report(build());
      },
      onDrop: () => {
        if (activeLook) void drop(activeLook.id);
        setLookAt(null);
      },
      onClose: () => setLookAt(null),
    };

  return { lookAt, setLookAt, openLooks, openLook, lookPaneProps };
}
