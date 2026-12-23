import { useCallback, useMemo, useState } from 'react';

import type { DiffFile } from '../../types/diff';
import type { LookSpot } from '../../review/model';
import { getAgentState, type ReviewSubmissions } from '../../review/agentStatus';
import { isOpenLook } from '../../review/looks';
import type { LookPaneProps } from '../components/LookPane';
import type { useReview } from './useReview';

interface UseLookPaneOptions {
  review: ReturnType<typeof useReview>;
  /** Says so on the page if saving fails. */
  report: (action: Promise<unknown>) => void;
}

/** The spot the reviewer is looking closer at, and its conversation once there is one. */
export function useLookPane({ review, report }: UseLookPaneOptions) {
  const { comments, looks, ask, buildLook, dropLook } = review;
  const [lookAt, setLookAt] = useState<(LookSpot & { id?: string }) | null>(null);
  const openLooks = useMemo(() => {
    const commentIds = new Set(comments.map(({ id }) => id));
    return looks.filter((look) => isOpenLook(look, commentIds));
  }, [looks, comments]);
  const openLook = useCallback(
    (spot: LookSpot, question?: string) => {
      // Looking again at the same code goes back to its conversation.
      const known = openLooks.find(
        (look) => look.file === spot.file && look.start <= spot.end && look.end >= spot.start,
      );
      setLookAt(known ?? spot);
      if (!question) return;
      const asking = ask({ ...spot, id: known?.id, body: question });
      report(asking.then((look) => setLookAt((at) => (at ? look : at))));
    },
    [ask, openLooks, report],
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
        try {
          const id = activeLook?.id;
          const look = await ask({ file, start, end, id, body, viewing });
          setLookAt((now) => (now ? look : now));
          return true;
        } catch {
          return false;
        }
      },
      onBuild: (answerId, note) => {
        if (!activeLook) return;
        report(buildLook(activeLook.id, answerId, note).then(() => setLookAt(null)));
      },
      onDrop: () => {
        if (activeLook) report(dropLook(activeLook.id));
        setLookAt(null);
      },
      onClose: () => setLookAt(null),
    };

  return { lookAt, setLookAt, openLooks, openLook, lookPaneProps };
}
