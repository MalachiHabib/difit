import type { AgentState, ReviewSubmissions } from '../review/agentStatus.js';

import type { CodeView, DiffSelection, ReviewWidget } from './diff.js';
import type { DiffMode } from './watch.js';

/** What a review shows and how it starts. The CLI sends it to the server, so it must survive JSON. */
export type ReviewOptions = {
  selection?: DiffSelection;
  stdinDiff?: string;
  repoPath?: string;
  diffMode?: DiffMode;
  clearComments?: boolean;
  /** Comments to start with, as JSON the server has yet to check. */
  comments?: unknown[];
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

/** What an open review's page needs to notice a change. It loads again what a number says is new. */
export type ReviewState = {
  /** Goes up when the code or a widget file changes. */
  code: number;
  /** Goes up when anything else does: comments, rounds, design questions, the commit, noise. */
  talk: number;
  agent: ReviewSubmissions;
};

/** The one thing a page asks for every few seconds. */
export type PageState = {
  reviews: ReviewSummary[];
  /** The last theme, font or other appearance setting saved, in any tab, since the server started. */
  appearance?: unknown;
  /** The review the page is on, if it's open. */
  review?: ReviewState;
};
