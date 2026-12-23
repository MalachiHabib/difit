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

export interface FileChange {
  path: string;
  ranges: { start: number; end: number }[];
  added: number;
  removed: number;
}

export type DiffViewMode = 'split' | 'unified';
export type CodeView = 'diff' | 'file';
export type DiffSide = 'old' | 'new';

export type BaseMode = 'direct' | 'merge-base';

export interface DiffSelection {
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
}

export interface DiffResponse {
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
  sharedRepositoryId?: string;
  title?: string;
  description?: string;
  repoName?: string;
  branch?: string;
  hue?: number;
  widgets?: ReviewWidget[];
  view?: CodeView;
}

export interface ReviewWidget {
  type: string;
  title?: string;
  source: string;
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
  viewedAt: string;
  diffContentHash: string;
}

export interface ViewedHashIndexEntry {
  filePath: string;
  diffContentHash: string;
  hashVersion: 1;
  viewedAt: string;
}

export interface ViewedHashIndex {
  version: 1;
  lastModifiedAt: string;
  entries: ViewedHashIndexEntry[];
}

export interface DiffContextStorage {
  version: 2;
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
  createdAt: string;
  lastModifiedAt: string;

  viewedFiles: ViewedFileRecord[];
}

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
