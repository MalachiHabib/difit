import type { ReviewSummary } from './reviews.js';

export enum DiffMode {
  DEFAULT = 'default', // HEAD^ vs HEAD
  WORKING = 'working', // staged vs working
  STAGED = 'staged', // HEAD vs staged
  DOT = 'dot', // HEAD vs working (all changes)
  SPECIFIC = 'specific', // commit vs commit (no watching)
}

type WatchChangeType = 'file' | 'commit' | 'staging';

interface ConnectedWatchEvent {
  type: 'connected';
  diffMode: DiffMode;
  changeType: WatchChangeType;
  timestamp: string;
  message?: string;
}

interface ReloadWatchEvent {
  type: 'reload';
  diffMode: DiffMode;
  changeType: WatchChangeType;
  timestamp: string;
  message?: string;
}

interface ErrorWatchEvent {
  type: 'error';
  diffMode: DiffMode;
  changeType: WatchChangeType;
  timestamp: string;
  message?: string;
}

interface CommentsChangedWatchEvent {
  type: 'commentsChanged';
  version: number;
  timestamp: string;
}

interface NoiseChangedWatchEvent {
  type: 'noiseChanged';
  timestamp: string;
}

/** The commit request moved on: a message was proposed, or the agent committed or pushed. */
interface CommitChangedWatchEvent {
  type: 'commitChanged';
  timestamp: string;
}

/** A design conversation changed: a question, an answer, or one was dropped. */
interface LooksChangedWatchEvent {
  type: 'looksChanged';
  timestamp: string;
}

/** The reviewer changed the theme, font or another appearance setting, in any tab. */
interface AppearanceChangedEvent {
  type: 'appearanceChanged';
  appearance: unknown;
}

/** The open reviews, sent when a page connects and each time one of them changes. */
interface ReviewsChangedEvent {
  type: 'reviewsChanged';
  reviews: ReviewSummary[];
}

/** Events about the whole server rather than one review. */
export type ServerEvent = AppearanceChangedEvent | ReviewsChangedEvent;

export type WatchEvent =
  | ConnectedWatchEvent
  | ReloadWatchEvent
  | ErrorWatchEvent
  | CommentsChangedWatchEvent
  | NoiseChangedWatchEvent
  | CommitChangedWatchEvent
  | LooksChangedWatchEvent;
