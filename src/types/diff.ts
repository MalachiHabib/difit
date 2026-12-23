export interface DiffFile {
  path: string;
  oldPath?: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  chunks: DiffChunk[];
  isGenerated?: boolean;
}

export interface DiffChunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface DiffLine {
  type: 'add' | 'delete' | 'normal';
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

/** The lines a change touched in one file, on the new side. */
export interface FileChange {
  path: string;
  /** Line ranges on the new side, inclusive. A pure deletion marks the line it happened before. */
  ranges: { start: number; end: number }[];
  added: number;
  removed: number;
}

export type DiffViewMode = 'split' | 'unified';
/** What a file shows: its changes, or the whole file as it is now. */
export type CodeView = 'diff' | 'file';
export type DiffSide = 'old' | 'new';

export type BaseMode = 'direct' | 'merge-base';

export interface DiffSelection {
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
}

export interface DiffResponse {
  /** How many times the code had changed when this was read. */
  codeVersion?: number;
  commit: string;
  files: DiffFile[];
  ignoreWhitespace?: boolean;
  isEmpty?: boolean;
  baseCommitish?: string;
  targetCommitish?: string;
  requestedBaseCommitish?: string;
  requestedTargetCommitish?: string;
  requestedBaseMode?: BaseMode;
  clearComments?: boolean;
  repositoryId?: string;
  /** Same for every worktree of a repo, so hidden files carry across worktrees. */
  sharedRepositoryId?: string;
  title?: string;
  /** A short summary of the change, shown in the review banner. */
  description?: string;
  /** The repository folder's name. */
  repoName?: string;
  /** The branch or revision under review. */
  branch?: string;
  /** The review's colour, as a hue from 0 to 359. */
  hue?: number;
  widgets?: ReviewWidget[];
  /** The view the review was launched with (`--view`), over the reviewer's saved choice. */
  view?: CodeView;
}

/** A diagram or other visual shown in the review overview above the files. */
export interface ReviewWidget {
  /** Picks the renderer, for example `mermaid`. */
  type: string;
  title?: string;
  /** The content the renderer draws, for example Mermaid diagram text. */
  source: string;
  /** The file the widget was read from, with its full text. When set, its source lines take comments. */
  file?: { path: string; content: string };
}

export interface GeneratedStatusResponse {
  path: string;
  ref: string;
  isGenerated: boolean;
  source: 'path' | 'content';
}

export type LineNumber = number | [number, number];

export interface LineSelection {
  side: DiffSide;
  lineNumber: number;
}

export interface ViewedFileRecord {
  filePath: string;
  viewedAt: string; // ISO 8601 format
  diffContentHash: string; // SHA-256 hash
}

export interface ViewedHashIndexEntry {
  filePath: string;
  diffContentHash: string;
  hashVersion: 1;
  viewedAt: string; // ISO 8601 format
}

export interface ViewedHashIndex {
  version: 1;
  lastModifiedAt: string; // ISO 8601 format
  entries: ViewedHashIndexEntry[];
}

export interface DiffContextStorage {
  version: 2; // Schema version
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
  createdAt: string; // ISO 8601 format
  lastModifiedAt: string; // ISO 8601 format

  viewedFiles: ViewedFileRecord[];
}

// Expanded lines types for showing more context in diffs
export interface ExpandedLinesState {
  [filePath: string]: FileExpandedState;
}

export interface FileExpandedState {
  oldContent?: string[];
  newContent?: string[];
  expandedRanges: ExpandedRange[];
  oldTotalLines?: number;
  newTotalLines?: number;
}

interface ExpandedRange {
  chunkIndex: number;
  direction: 'up' | 'down';
  count: number;
}

export interface ExpandedLine extends DiffLine {
  isExpanded?: boolean;
}
