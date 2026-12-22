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
  type: 'add' | 'delete' | 'normal' | 'hunk' | 'remove' | 'context' | 'header';
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export type DiffViewMode = 'split' | 'unified';
/** What a file shows: its changes, or the whole file as it is now. */
export type CodeView = 'diff' | 'file';
export type DiffSide = 'old' | 'new';
export type DiffLineRange = number | { start: number; end: number };

export interface DiffCommentPosition {
  side: DiffSide;
  line: DiffLineRange;
}

export interface DiffCommentCodeSnapshot {
  content: string;
  language?: string;
}

export type BaseMode = 'direct' | 'merge-base';

export interface DiffSelection {
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
}

export interface DiffResponse {
  commit: string;
  files: DiffFile[];
  ignoreWhitespace?: boolean;
  isEmpty?: boolean;
  openInEditorAvailable?: boolean;
  baseCommitish?: string;
  targetCommitish?: string;
  requestedBaseCommitish?: string;
  requestedTargetCommitish?: string;
  requestedBaseMode?: BaseMode;
  clearComments?: boolean;
  repositoryId?: string;
  /** Same for every worktree of a repo, so hidden files carry across worktrees. */
  sharedRepositoryId?: string;
  commentImports?: CommentImport[];
  commentImportId?: string;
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

export interface Comment {
  id: string;
  file: string;
  line: LineNumber;
  body: string;
  timestamp: string;
  author?: string;
  codeContent?: string; // The actual code content for this line
  side?: DiffSide; // Which side the comment is on
}

export interface LineSelection {
  side: DiffSide;
  lineNumber: number;
}

export interface LegacyDiffComment {
  id: string;
  filePath: string;
  body: string;
  author?: string;
  createdAt: string; // ISO 8601 format
  updatedAt: string; // ISO 8601 format

  position: DiffCommentPosition;

  codeSnapshot?: DiffCommentCodeSnapshot;
}

export interface DiffCommentMessage {
  id: string;
  body: string;
  author?: string;
  createdAt: string;
  updatedAt: string;
}

// New data structures for enhanced comment and viewed state management
export interface DiffCommentThread {
  id: string;
  filePath: string;
  createdAt: string; // ISO 8601 format
  updatedAt: string; // ISO 8601 format

  position: DiffCommentPosition;

  codeSnapshot?: DiffCommentCodeSnapshot;

  messages: DiffCommentMessage[];

  category?: CommentCategory;
  tags?: string[];
}

/** What a thread is about: something done well, a problem, or a general note. */
export type CommentCategory = 'good' | 'problem' | 'general';

interface CommentImportBase {
  id?: string;
  filePath: string;
  position: DiffCommentPosition;
  body: string;
  author?: string;
  createdAt?: string;
  updatedAt?: string;
  codeSnapshot?: DiffCommentCodeSnapshot;
}

export interface ThreadCommentImport extends CommentImportBase {
  type: 'thread';
  category?: CommentCategory;
  tags?: string[];
}

export interface ReplyCommentImport extends CommentImportBase {
  type: 'reply';
  /** The thread to reply to, for when several threads share a position, such as general comments. */
  threadId?: string;
}

export type CommentImport = ThreadCommentImport | ReplyCommentImport;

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

export interface LegacyDiffContextStorage {
  version: 1; // Schema version
  baseCommitish: string;
  targetCommitish: string;
  createdAt: string; // ISO 8601 format
  lastModifiedAt: string; // ISO 8601 format

  comments: LegacyDiffComment[];
  viewedFiles: ViewedFileRecord[];
}

export interface DiffContextStorage {
  version: 2; // Schema version
  baseCommitish: string;
  targetCommitish: string;
  baseMode?: BaseMode;
  createdAt: string; // ISO 8601 format
  lastModifiedAt: string; // ISO 8601 format

  threads: DiffCommentThread[];
  viewedFiles: ViewedFileRecord[];
  appliedCommentImportIds: string[];
}

export interface CommentThread {
  id: string;
  file: string;
  line: LineNumber;
  side?: DiffSide;
  createdAt: string;
  updatedAt: string;
  codeContent?: string;
  isOutdated?: boolean;
  /** True when the agent added a message since the reviewer last sent comments. */
  isNew?: boolean;
  /** The IDs of messages the agent added since the reviewer last sent comments. */
  newMessageIds?: string[];
  /** True when the reviewer's last message hasn't been sent to the agent yet. */
  isUnsent?: boolean;
  /** Where the comment was, when a round has removed its lines. */
  wasAt?: string;
  messages: DiffCommentMessage[];
  category?: CommentCategory;
  tags?: string[];
}

// Revision selector types
interface RevisionOption {
  value: string;
  label: string;
}

interface BranchInfo {
  name: string;
  current: boolean;
}

interface CommitInfo {
  hash: string;
  shortHash: string;
  message: string;
}

export interface RevisionsResponse {
  specialOptions: RevisionOption[];
  branches: BranchInfo[];
  commits: CommitInfo[];
  originDefaultBranch?: string;
  resolvedBase?: string;
  resolvedTarget?: string;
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
