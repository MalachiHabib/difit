import type { Round, Look } from '../../review/model';
import type { AlsoChangedFile, ThreadHistory } from '../rounds/rounds';
import type { CommentThread } from '../types';
import type { RefObject } from 'react';

import type { WholeChangeProps } from '../diff/DesktopWholeChange';
import type { LookPaneProps } from '../looks/LookPane';

import type { SyntaxTheme } from './ui';

export type MobileReviewProps = {
  title: string;
  wholeChange: WholeChangeProps;
  scrollRef: RefObject<HTMLElement | null>;
  onOpenFile: (path: string) => void;
  viewedFiles: ReadonlySet<string>;
  onToggleViewed: (path: string) => void;
  threads: CommentThread[];
  rounds: Round[];
  histories: Record<string, ThreadHistory>;
  diagramSource: string | undefined;
  alsoChanged: AlsoChangedFile[] | null;
  round: number | null;
  onRound: (n: number | null) => void;
  reviewKey: string;
  syntaxTheme?: SyntaxTheme;
  onLineComment: (
    file: string,
    line: number,
    body: string,
    code: string,
    side: 'old' | 'new',
  ) => Promise<string>;
  onWholeComment: (body: string) => Promise<void>;
  onReply: (threadId: string, body: string) => Promise<void>;
  onRemoveMessage: (threadId: string, messageId: string) => void;
  onSend: () => Promise<void>;
  looks: Look[];
  onOpenLook: (look: Look) => void;
  look: LookPaneProps | null;
  commitVersion: string;
};
