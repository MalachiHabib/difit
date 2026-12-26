import type { AgentState, ReviewSubmissions } from '../review/agentStatus.js';

import type { CodeView, DiffSelection, ReviewWidget } from './diff.js';
import type { DiffMode } from './watch.js';

export type ReviewOptions = {
  selection?: DiffSelection;
  stdinDiff?: string;
  repoPath?: string;
  diffMode?: DiffMode;
  clearComments?: boolean;
  comments?: unknown[];
  contextLines?: number;
  view?: CodeView;
  title?: string;
  description?: string;
  widgets?: ReviewWidget[];
  widgetFiles?: string[];
  endsWithPage?: boolean;
};

export type ReviewSummary = {
  id: string;
  startedAt: string;
  repoName?: string;
  branch?: string;
  title?: string;
  description?: string;
  hue: number;
  threads: number;
  agent: AgentState;
  workingSince?: string;
};

export type OpenedReview = { id: string; isEmpty: boolean; warnings: string[] };

export type ReviewState = {
  code: number;
  talk: number;
  agent: ReviewSubmissions;
};

export type PageState = {
  reviews: ReviewSummary[];
  appearance?: unknown;
  review?: ReviewState;
};
