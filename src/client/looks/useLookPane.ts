import { useCallback, useMemo, useState } from 'react';

import type { DiffFile } from '../../types/diff';
import type { LookSpot } from '../../review/model';
import { getAgentState, type ReviewSubmissions } from '../../review/agentStatus';
import { isOpenLook } from '../../review/looks';
import type { LookPaneProps } from './LookPane';
import type { useReview } from '../useReview';

interface UseLookPaneOptions {
  review: ReturnType<typeof useReview>;
  report: (action: Promise<unknown>) => void;
}

export function useLookPane({ review, report }: UseLookPaneOptions) {
  const { comments, looks, ask, buildLook, dropLook } = review;
  const [lookAt, setLookAt] = useState<(LookSpot & { id?: string }) | null>(null);
  const [aroundText, setAroundText] = useState<string | null>(null);
  const [opened, setOpened] = useState(0);
  const showLook = useCallback((at: LookSpot & { id?: string }) => {
    setLookAt(at);
    setAroundText(null);
    setOpened((count) => count + 1);
  }, []);
  const openLooks = useMemo(() => {
    const commentIds = new Set(comments.map(({ id }) => id));
    return looks.filter((look) => isOpenLook(look, commentIds));
  }, [looks, comments]);
  const openLook = useCallback(
    (spot: LookSpot, question?: string) => {
      const known = openLooks.find(
        (look) => look.file === spot.file && look.start <= spot.end && look.end >= spot.start,
      );
      const target = known ?? spot;
      showLook(target);
      if (!question) return;
      const asking = ask({ ...spot, id: known?.id, body: question });
      report(asking.then((look) => setLookAt((at) => (at === target ? look : at))));
    },
    [ask, openLooks, report, showLook],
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
      initialText: aroundText ?? undefined,
      onAsk: async (body, viewing) => {
        const { file, start, end } = lookAt;
        try {
          const id = activeLook?.id;
          const look = await ask({ file, start, end, id, body, viewing });
          setLookAt((now) => (now === lookAt ? look : now));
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

  return {
    lookAt,
    isLookingAround: lookAt !== null && aroundText !== null,
    lookAround: setAroundText,
    opened,
    showLook,
    openLooks,
    openLook,
    lookPaneProps,
  };
}
