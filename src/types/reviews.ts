import type { AgentState } from '../utils/agentStatus.js';

import type { CodeView, CommentImport, DiffSelection, ReviewWidget } from './diff.js';
import type { DiffMode } from './watch.js';

/** What a review shows and how it starts. The CLI sends it to the server, so it must survive JSON. */
export type ReviewOptions = {
  selection?: DiffSelection;
  stdinDiff?: string;
  repoPath?: string;
  diffMode?: DiffMode;
  ignoreWhitespace?: boolean;
  clearComments?: boolean;
  commentImports?: CommentImport[];
  contextLines?: number;
  /** The view every file opens in, over the reviewer's saved choice. */
  view?: CodeView;
  title?: string;
  description?: string;
  widgets?: ReviewWidget[];
  /** Widget files as absolute paths, read again on each diff load so edits show by themselves. */
  widgetFiles?: string[];
  /** Closes the review once the reviewer has opened it and closed the page. */
  endsWithPage?: boolean;
};

/** A review the server has open, as the list shows it. */
export type ReviewSummary = {
  id: string;
  startedAt: string;
  repoName?: string;
  branch?: string;
  title?: string;
  description?: string;
  /** The review's colour, as a hue from 0 to 359. */
  hue: number;
  /** How many comment threads it has. */
  threads: number;
  agent: AgentState;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string;
};

/** What the server answers when it opens a review. */
export type OpenedReview = { id: string; isEmpty: boolean };
