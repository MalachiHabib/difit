import type { Round } from '../../review/model';
import type { AlsoChangedFile, ThreadHistory } from '../utils/rounds';
import type { CommentThread } from '../types';
import type { RefObject } from 'react';

import type { Look } from '../../review/model';
import type { WholeChangeProps } from '../components/diff/DesktopWholeChange';
import type { LookPaneProps } from '../components/LookPane';

import type { SyntaxTheme } from './ui';

/** Everything the phone screens need. App owns the data; the screens only show it and report taps. */
export type MobileReviewProps = {
  title: string;
  wholeChange: WholeChangeProps;
  /** Where the whole change scrolls, and how to get to a file in it. */
  scrollRef: RefObject<HTMLElement | null>;
  onOpenFile: (path: string) => void;
  viewedFiles: ReadonlySet<string>;
  /** Marks a file viewed, or not viewed if it was. */
  onToggleViewed: (path: string) => void;
  threads: CommentThread[];
  rounds: Round[];
  histories: Record<string, ThreadHistory>;
  /** The diagrams as they are now. */
  diagramSource: string | undefined;
  alsoChanged: AlsoChangedFile[] | null;
  /** The round on screen, or null. App loads what it also changed. */
  round: number | null;
  onRound: (n: number | null) => void;
  reviewKey: string;
  syntaxTheme?: SyntaxTheme;
  /** Returns the new comment's id. */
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
  /** Design conversations still open. */
  looks: Look[];
  onOpenLook: (look: Look) => void;
  /** The look on screen, or null. */
  look: LookPaneProps | null;
  commitVersion: string;
};
