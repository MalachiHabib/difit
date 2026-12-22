import { execFileSync, spawn } from 'child_process';
import { createHash } from 'crypto';
import { type Server } from 'http';
import { basename, join, dirname, isAbsolute, resolve, sep } from 'path';
import { fileURLToPath } from 'url';

import express, { type Express } from 'express';
import open from 'open';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
import { DiffMode } from '../types/watch.js';
import { formatCommentsOutput, GENERAL_THREAD_PATH } from '../utils/commentFormatting.js';
import {
  type CommitRequest,
  type CommitState,
  formatCommitRequest,
} from '../utils/commitRequest.js';
import {
  mergeCommentImports,
  mergeCommentThreads,
  normalizeCommentImports,
  serializeCommentImports,
} from '../utils/commentImports.js';
import {
  buildEditorSpawnSpec,
  CUSTOM_EDITOR_ID,
  NONE_EDITOR_ID,
  resolveEditorOption,
  EDITOR_OPTIONS,
} from '../utils/editorOptions.js';
import { formatHeldSpots, formatQuestion, isOpenLook, isWaiting } from '../utils/looks.js';
import { createId } from '../utils/createId.js';
import { AGENT_HEADER, type ReviewSubmissions } from '../utils/agentStatus.js';
import { getFileExtension } from '../utils/fileUtils.js';

import { FileWatcherService } from './file-watcher.js';
import { enclosing, lookAround } from './lookAround.js';
import { WidgetFiles } from './widgetFiles.js';
import { GitDiffParser } from './git-diff.js';
import { ReviewStore, type ReviewRound } from './reviewStore.js';
import { headCommit, readRepoState } from './repoState.js';
import { pickSessionHue } from './sessionRegistry.js';
import { parseChanges, patchBetween, snapshotWorkingTree } from './snapshot.js';
import {
  buildThreadHistory,
  hunksHolding,
  parseHunks,
  splitPatchByFile,
  threadRange,
  type Stop,
  type ThreadHistory,
} from './threadHistory.js';
import { parseUserSettingsPatch, readUserConfig, updateUserClientSettings } from './user-config.js';

import {
  type BaseMode,
  type CommentImport,
  type Comment,
  type CommentThread,
  type DiffCommentThread,
  type DiffResponse,
  type CodeView,
  type DiffSelection,
  type GeneratedStatusResponse,
  type RevisionsResponse,
  type ReviewWidget,
} from '@/types/diff.js';
import type { Look } from '../types/look.js';
import {
  createDiffSelection,
  diffSelectionsEqual,
  getDiffSelectionKey,
} from '../utils/diffSelection.js';

interface ServerOptions {
  selection?: DiffSelection;
  stdinDiff?: string;
  preferredPort?: number;
  host?: string;
  openBrowser?: boolean;
  ignoreWhitespace?: boolean;
  clearComments?: boolean;
  commentImports?: CommentImport[];
  keepAlive?: boolean;
  diffMode?: DiffMode;
  repoPath?: string;
  contextLines?: number;
  /** The view every file opens in, over the reviewer's saved choice. */
  view?: CodeView;
  title?: string;
  description?: string;
  widgets?: ReviewWidget[];
  /** Widget files, read again on each diff load so edits show without a relaunch. */
  widgetFiles?: string[];
}

const WORKING_TREE_TARGETS = new Set(['working', 'staged', '.']);

/** Gets the name of the branch under review. If the target is the working tree, returns the checked-out branch, or the target itself when that can't be read. */
export function branchLabel(repoPath: string, target: string | undefined): string | undefined {
  if (!target || !WORKING_TREE_TARGETS.has(target)) return target;
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: repoPath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return target;
  }
}

/** Gets the main worktree's path, so every worktree of a repo shares settings. If git can't say, returns the given path. */
function mainWorktreePath(repoPath: string): string {
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: repoPath, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    return basename(commonDir) === '.git' ? dirname(commonDir) : commonDir;
  } catch {
    return repoPath;
  }
}

// `comment wait` polls every 1.5s by default, so 5s without a poll means no agent is listening.
const AGENT_LISTENING_GRACE_MS = 5000;
// An agent is working after a send while it keeps calling difit, and goes quiet when it stops.
// Any agent works this way, with or without a `comment wait` running.
const AGENT_WORKING_GRACE_MS = 3 * 60_000;

const GENERATED_STATUS_CACHE_TTL_MS = 60_000;
const MAX_DIFF_CACHE_ENTRIES = 8;

function createDiffCacheKey(selection: DiffSelection, ignoreWhitespace: boolean) {
  return `${getDiffSelectionKey(selection)}\u0000${ignoreWhitespace ? '1' : '0'}`;
}

function getCachedDiffResponse(
  cache: Map<string, DiffResponse>,
  key: string,
): DiffResponse | undefined {
  const cached = cache.get(key);
  if (!cached) {
    return undefined;
  }

  // Refresh insertion order to keep the most recently used entry.
  cache.delete(key);
  cache.set(key, cached);
  return cached;
}

function setCachedDiffResponse(cache: Map<string, DiffResponse>, key: string, value: DiffResponse) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);

  while (cache.size > MAX_DIFF_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (typeof oldestKey !== 'string') {
      break;
    }
    cache.delete(oldestKey);
  }
}

interface CommentSessionState {
  threads: DiffCommentThread[];
  version: number;
  rounds: ReviewRound[];
  threadSnapshots: Record<string, string>;
  looks: Look[];
}

function createResolvedCommentSelection(
  responseDiffData: DiffResponse,
  fallbackSelection: DiffSelection,
  stdinDiff: boolean,
): DiffSelection {
  const baseCommitish =
    responseDiffData.baseCommitish ?? (stdinDiff ? 'stdin' : fallbackSelection.baseCommitish);
  const targetCommitish =
    responseDiffData.targetCommitish ?? (stdinDiff ? 'stdin' : fallbackSelection.targetCommitish);
  const baseMode = responseDiffData.requestedBaseMode ?? fallbackSelection.baseMode;

  return createDiffSelection(baseCommitish, targetCommitish, baseMode);
}

function createCommentSessionKey(selection: DiffSelection): string {
  return getDiffSelectionKey(selection);
}

export async function startServer(
  options: ServerOptions,
): Promise<{ port: number; url: string; isEmpty?: boolean; server?: Server; hue: number }> {
  const app = express();
  const hue = pickSessionHue();
  const repositoryPath = resolve(options.repoPath ?? process.cwd());
  const repositoryId = createHash('sha256').update(repositoryPath).digest('hex');
  const sharedRepositoryId = options.stdinDiff
    ? repositoryId
    : createHash('sha256').update(mainWorktreePath(repositoryPath)).digest('hex');
  const initialCommentImports = options.commentImports || [];
  const initialSelection = options.selection ?? createDiffSelection('', '');
  const commentImportId =
    initialCommentImports.length > 0
      ? createHash('sha256').update(serializeCommentImports(initialCommentImports)).digest('hex')
      : undefined;
  const parser = new GitDiffParser(repositoryPath);
  const fileWatcher = new FileWatcherService();
  const widgetFiles = new WidgetFiles(options.widgetFiles ?? []);
  // A diff piped in on stdin has no repository to keep the review in.
  const reviewStore = options.stdinDiff ? undefined : new ReviewStore(repositoryPath);

  function currentWidgets(): ReviewWidget[] | undefined {
    const widgets = [...(options.widgets ?? []), ...widgetFiles.read()];
    return widgets.length > 0 ? widgets : undefined;
  }
  const generatedStatusCache = new Map<
    string,
    { value: GeneratedStatusResponse; expiresAt: number }
  >();
  const diffDataCache = new Map<string, DiffResponse>();
  const initialIgnoreWhitespace = options.ignoreWhitespace || false;
  const parseBaseMode = (value: unknown): BaseMode | undefined => {
    if (value === 'merge-base') {
      return 'merge-base';
    }

    return undefined;
  };

  app.use(express.json());
  app.use(express.text()); // For sendBeacon text/plain requests

  app.use((_req, res, next) => {
    res.header('Access-Control-Allow-Origin', 'http://localhost:*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    next();
  });

  // Counts how many times the reviewer pressed "Send to agent", so an agent can wait for the next one,
  // and tracks whether the agent is still working on the latest send.
  let reviewSubmissions = 0;
  let lastSubmittedAt: string | null = null;
  // An agent is working from a send, or a call it makes, until it reports idle or goes quiet for
  // the grace. So an agent that never runs `comment wait` still stops showing as working.
  let agentIdle = true;
  let lastAgentActivityAt = 0;
  let workingSince: string | null = null;
  // When the agent last called difit at all, so the review can say how long ago it was seen.
  let lastAgentSeenAt = 0;
  // `comment wait` polls with ?agent=1, so a recent poll means an agent is listening.
  let lastAgentPollAt = 0;
  // The name the agent gave on its last call, so the page and hub can say which agent it is.
  let lastAgentName: string | null = null;

  const isAgentWorking = () =>
    !agentIdle && Date.now() - lastAgentActivityAt < AGENT_WORKING_GRACE_MS;

  const markWorking = () => {
    if (!isAgentWorking()) workingSince = new Date().toISOString();
    agentIdle = false;
    lastAgentActivityAt = Date.now();
  };

  const isAgentListening = () => Date.now() - lastAgentPollAt < AGENT_LISTENING_GRACE_MS;

  // A send only sets the agent working if one is listening, since otherwise nothing picks it up.
  const wakeAgent = () => {
    reviewSubmissions += 1;
    if (isAgentListening()) markWorking();
  };

  const noteSend = () => {
    // New feedback comes first: a commit asked for before it would miss what it changes.
    setCommitRequest(null);
    wakeAgent();
    lastSubmittedAt = new Date().toISOString();
    recordRound(reviewSubmissions, lastSubmittedAt);
  };

  // The reviewer's request to commit, then push. Each step they take wakes the agent waiting on
  // the review, but it isn't feedback, so it doesn't start a round.
  let commitRequest: CommitRequest | null = null;
  // The commit the branch was on at approval, so difit can tell whether the agent committed.
  let headAtApproval: string | undefined;

  const setCommitRequest = (next: CommitRequest | null) => {
    if (next === commitRequest) return;
    commitRequest = next;
    fileWatcher.broadcast({ type: 'commitChanged', timestamp: new Date().toISOString() });
  };

  const askAgentToFinish = (
    request: Pick<CommitRequest, 'status'> & Partial<Omit<CommitRequest, 'send'>>,
  ) => {
    wakeAgent();
    saveCommentSession(currentCommentSelection, getOrCreateCommentSession(currentCommentSelection));
    setCommitRequest({ notes: '', message: '', ...request, send: reviewSubmissions });
  };

  /**
   * Moves the request on once the agent has dealt with send `after`. Whether it committed comes
   * from git, so a commit that failed goes back to the reviewer.
   */
  const settleCommitRequest = (after: number) => {
    if (!commitRequest || after < commitRequest.send) return;
    if (commitRequest.status === 'requested') setCommitRequest(null);
    if (commitRequest?.status === 'approved') {
      const isCommitted = headCommit(repositoryPath) !== headAtApproval;
      setCommitRequest({ ...commitRequest, status: isCommitted ? 'committed' : 'proposed' });
    }
    if (commitRequest?.status === 'pushing') {
      setCommitRequest({ ...commitRequest, status: 'committed' });
    }
  };

  const commitState = (): CommitState => ({
    request: commitRequest,
    repo:
      !options.stdinDiff && WORKING_TREE_TARGETS.has(currentSelection.targetCommitish)
        ? readRepoState(repositoryPath)
        : null,
  });

  const noteAgent = (name: string | null) => {
    lastAgentSeenAt = Date.now();
    if (name) lastAgentName = name;
  };

  // Every CLI call an agent makes carries its name, so a comment or a commit proposal also shows
  // the agent is at work, and no call for a while means it has stopped. A call made while its
  // `comment wait` is listening doesn't count, since the agent is waiting on the reviewer.
  app.use((req, _res, next) => {
    const name = req.get(AGENT_HEADER);
    if (name !== undefined) {
      noteAgent(name.trim().slice(0, 32) || null);
      if (!isAgentListening()) markWorking();
    }
    next();
  });

  const reviewSubmissionsState = (): ReviewSubmissions => {
    const working = isAgentWorking();
    return {
      count: reviewSubmissions,
      working,
      workingSince: working ? workingSince : null,
      lastSubmittedAt,
      agentListening: isAgentListening(),
      agentName: lastAgentName,
      agentLastSeen: lastAgentSeenAt ? new Date(lastAgentSeenAt).toISOString() : null,
      questions: untakenLooks().length,
    };
  };

  app.get('/api/review-submissions', (req, res) => {
    if (req.query.agent === '1') {
      lastAgentPollAt = Date.now();
      const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 32) : '';
      noteAgent(name || null);
    }
    res.json(reviewSubmissionsState());
  });

  app.post('/api/review-submissions', (_req, res) => {
    noteSend();
    res.json(reviewSubmissionsState());
  });

  app.post('/api/review-submissions/idle', (req, res) => {
    agentIdle = true;
    workingSince = null;
    // An agent that waits for the send after n has dealt with round n.
    const after = (req.body as { after?: unknown } | undefined)?.after;
    if (typeof after === 'number') {
      finishRound(after);
      settleCommitRequest(after);
    }
    res.json(reviewSubmissionsState());
  });

  // Skip validation if using stdin diff
  if (!options.stdinDiff) {
    const isValidCommit = await parser.validateCommit(initialSelection.targetCommitish);
    if (!isValidCommit) {
      throw new Error(`Invalid or non-existent commit: ${initialSelection.targetCommitish}`);
    }
  }

  // Generate initial diff data for isEmpty check
  let initialDiffData: DiffResponse;
  if (options.stdinDiff) {
    // Parse stdin diff directly
    initialDiffData = parser.parseStdinDiff(options.stdinDiff);
  } else {
    initialDiffData = await parser.parseDiff(
      initialSelection,
      initialIgnoreWhitespace,
      options.contextLines,
    );
    setCachedDiffResponse(
      diffDataCache,
      createDiffCacheKey(initialSelection, initialIgnoreWhitespace),
      initialDiffData,
    );
  }

  // Function to invalidate cache when file changes are detected
  const invalidateCache = () => {
    diffDataCache.clear();
    generatedStatusCache.clear();
    parser.clearResolvedCommitCache();
  };

  // Track current revisions for cache invalidation
  let currentSelection = initialSelection;
  let currentCommentSelection = createResolvedCommentSelection(
    initialDiffData,
    initialSelection,
    Boolean(options.stdinDiff),
  );

  function parseRepositoryRelativePath(filepath: unknown):
    | { ok: true; path: string }
    | {
        ok: false;
        error: 'Invalid file path' | 'File path outside repository';
      } {
    if (typeof filepath !== 'string' || filepath.length === 0) {
      return { ok: false, error: 'Invalid file path' };
    }

    const normalizedFilepath = filepath.replace(/\\/g, '/');
    const hasParentTraversal = normalizedFilepath.split('/').some((segment) => segment === '..');
    if (isAbsolute(filepath) || normalizedFilepath.startsWith('/') || hasParentTraversal) {
      return { ok: false, error: 'File path outside repository' };
    }

    const resolvedPath = resolve(repositoryPath, normalizedFilepath);
    if (resolvedPath !== repositoryPath && !resolvedPath.startsWith(`${repositoryPath}${sep}`)) {
      return { ok: false, error: 'File path outside repository' };
    }

    return { ok: true, path: normalizedFilepath };
  }

  interface EditorRequest {
    readonly id: string | undefined;
    readonly command: string | undefined;
    readonly argsTemplate: string | undefined;
  }

  function parseEditorRequest(value: unknown): EditorRequest {
    if (!value || typeof value !== 'object') {
      return { id: undefined, command: undefined, argsTemplate: undefined };
    }
    const candidate = value as {
      id?: unknown;
      command?: unknown;
      argsTemplate?: unknown;
    };
    return {
      id: typeof candidate.id === 'string' ? candidate.id : undefined,
      command: typeof candidate.command === 'string' ? candidate.command : undefined,
      argsTemplate: typeof candidate.argsTemplate === 'string' ? candidate.argsTemplate : undefined,
    };
  }

  const commentSessions = new Map<string, CommentSessionState>();
  {
    // A relaunch picks up the review where it left off, unless --clean asks for a fresh one.
    const key = createCommentSessionKey(currentCommentSelection);
    if (options.clearComments) reviewStore?.clear(key);
    const stored = reviewStore?.read(key) ?? { threads: [], rounds: [], threadSnapshots: {} };
    const threads = mergeCommentImports(stored.threads, initialCommentImports).threads;
    commentSessions.set(key, {
      threads,
      version: threads.length > 0 ? 1 : 0,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: stored.looks ?? [],
    });
    noteThreadSnapshots(key, commentSessions.get(key));
    reviewStore?.write(key, {
      threads,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: stored.looks,
    });
    const lastRound = stored.rounds.at(-1);
    if (lastRound) {
      reviewSubmissions = lastRound.send ?? lastRound.n;
      lastSubmittedAt = lastRound.sentAt;
    }
    reviewSubmissions = Math.max(reviewSubmissions, stored.sends ?? 0);
  }

  // Against HEAD, the commit the reviewer approved moves the base, and the base names the review.
  // It's still the same review, so its rounds come along.
  function keepReviewAfterCommit(from: DiffSelection, to: DiffSelection) {
    const isCommit = commitRequest?.status === 'approved' || commitRequest?.status === 'committed';
    if (!isCommit || diffSelectionsEqual(from, to)) return;
    const session = getOrCreateCommentSession(from);
    commentSessions.set(createCommentSessionKey(to), session);
    saveCommentSession(to, session);
  }

  function saveCommentSession(selection: DiffSelection, session: CommentSessionState) {
    reviewStore?.write(createCommentSessionKey(selection), {
      threads: session.threads,
      rounds: session.rounds,
      threadSnapshots: session.threadSnapshots,
      sends: reviewSubmissions,
      looks: session.looks,
    });
  }

  // Each new thread records the code it was written against, so its history starts there.
  function noteThreadSnapshots(key: string, session: CommentSessionState | undefined) {
    if (!session || !reviewStore) return;
    const fresh = session.threads.filter((thread) => !session.threadSnapshots[thread.id]);
    if (fresh.length === 0) return;
    const commit = reviewStore.snapshot(key, `t-${Date.now()}`);
    if (!commit) return;
    for (const thread of fresh) session.threadSnapshots[thread.id] = commit;
  }

  // Each send records the working tree, so the review can show what changed since.
  function recordRound(send: number, sentAt: string) {
    const session = getOrCreateCommentSession(currentCommentSelection);
    const n = (session.rounds.at(-1)?.n ?? 0) + 1;
    const key = createCommentSessionKey(currentCommentSelection);
    const snapshot = reviewStore?.snapshot(key, n);
    const diagrams = (currentWidgets() ?? [])
      .filter((widget) => widget.type === 'likec4' && widget.file)
      .map((widget) => ({ path: widget.file?.path ?? '', source: widget.source }));
    session.rounds = [...session.rounds, { n, send, sentAt, snapshot, diagrams }];
    // A look that became a comment goes out with it, so there's nothing left to come back to.
    session.looks = openLooks(session);
    saveCommentSession(currentCommentSelection, session);
    fileWatcher.broadcast({
      type: 'commentsChanged',
      version: session.version,
      timestamp: sentAt,
    });
  }

  /** Marks the round a send started as done by the agent, so the page can open it. */
  function finishRound(send: number) {
    const session = getOrCreateCommentSession(currentCommentSelection);
    const round = session.rounds.find((candidate) => (candidate.send ?? candidate.n) === send);
    if (!round || round.doneAt) return;
    round.doneAt = new Date().toISOString();
    saveCommentSession(currentCommentSelection, session);
    fileWatcher.broadcast({
      type: 'commentsChanged',
      version: session.version,
      timestamp: round.doneAt,
    });
  }

  // Questions an agent has been handed. Kept in memory, so after a relaunch they go out again.
  const takenQuestions = new Set<string>();

  function openLooks(session: CommentSessionState): Look[] {
    const threadIds = new Set(session.threads.map((thread) => thread.id));
    return session.looks.filter((look) => isOpenLook(look, threadIds));
  }

  function untakenLooks(): Look[] {
    return openLooks(getOrCreateCommentSession(currentCommentSelection)).filter(
      (look) => isWaiting(look) && !takenQuestions.has(look.messages.at(-1)?.id ?? ''),
    );
  }

  function saveLooks(session: CommentSessionState, looks: Look[]) {
    session.looks = looks;
    const selection = currentCommentSelection;
    if (session === getOrCreateCommentSession(selection)) saveCommentSession(selection, session);
    fileWatcher.broadcast({ type: 'looksChanged', timestamp: new Date().toISOString() });
  }

  function getCommentSelectionFromQuery(query: Record<string, unknown>): DiffSelection {
    const hasBase = typeof query.base === 'string';
    const hasTarget = typeof query.target === 'string';
    const hasBaseMode = typeof query.baseMode === 'string';

    if (!hasBase && !hasTarget && !hasBaseMode) {
      return currentCommentSelection;
    }

    return createDiffSelection(
      hasBase ? (query.base as string) : currentCommentSelection.baseCommitish,
      hasTarget ? (query.target as string) : currentCommentSelection.targetCommitish,
      hasBaseMode
        ? parseBaseMode(query.baseMode)
        : hasBase || hasTarget
          ? undefined
          : currentCommentSelection.baseMode,
    );
  }

  function getOrCreateCommentSession(selection: DiffSelection): CommentSessionState {
    const key = createCommentSessionKey(selection);
    const existing = commentSessions.get(key);
    if (existing) {
      return existing;
    }

    const stored = reviewStore?.read(key) ?? { threads: [], rounds: [], threadSnapshots: {} };
    const nextSession: CommentSessionState = {
      threads: stored.threads,
      version: 0,
      rounds: stored.rounds,
      threadSnapshots: stored.threadSnapshots,
      looks: ('looks' in stored && stored.looks) || [],
    };
    commentSessions.set(key, nextSession);
    return nextSession;
  }

  app.get('/api/diff', async (req, res) => {
    const ignoreWhitespace = req.query.ignoreWhitespace === 'true';
    const hasBase = typeof req.query.base === 'string';
    const hasTarget = typeof req.query.target === 'string';
    const hasBaseMode = typeof req.query.baseMode === 'string';
    const requestedSelection = createDiffSelection(
      hasBase ? (req.query.base as string) : currentSelection.baseCommitish,
      hasTarget ? (req.query.target as string) : currentSelection.targetCommitish,
      hasBaseMode
        ? parseBaseMode(req.query.baseMode)
        : hasBase || hasTarget
          ? undefined
          : currentSelection.baseMode,
    );
    // Launch-time comments and widgets describe the launched diff, so other revisions skip them.
    const isLaunchSelection =
      Boolean(options.stdinDiff) || diffSelectionsEqual(requestedSelection, initialSelection);
    const shouldIncludeCommentImports = initialCommentImports.length > 0 && isLaunchSelection;

    let responseDiffData = initialDiffData;
    if (!options.stdinDiff) {
      const cacheKey = createDiffCacheKey(requestedSelection, ignoreWhitespace);
      const cached = getCachedDiffResponse(diffDataCache, cacheKey);
      if (cached) {
        responseDiffData = cached;
      } else {
        try {
          responseDiffData = await parser.parseDiff(
            requestedSelection,
            ignoreWhitespace,
            options.contextLines,
          );
        } catch (error) {
          console.error('Error fetching diff:', error);
          res.status(500).json({
            error: error instanceof Error ? error.message : 'Failed to fetch diff',
          });
          return;
        }
        setCachedDiffResponse(diffDataCache, cacheKey, responseDiffData);
        generatedStatusCache.clear();
      }
    }

    const previous = currentCommentSelection;
    const isSameReview = diffSelectionsEqual(currentSelection, requestedSelection);
    currentSelection = requestedSelection;

    currentCommentSelection = createResolvedCommentSelection(
      responseDiffData,
      requestedSelection,
      Boolean(options.stdinDiff),
    );
    if (isSameReview) keepReviewAfterCommit(previous, currentCommentSelection);

    const baseCommitish =
      responseDiffData.baseCommitish ?? (options.stdinDiff ? 'stdin' : undefined);
    const targetCommitish =
      responseDiffData.targetCommitish ?? (options.stdinDiff ? 'stdin' : undefined);
    const requestedBaseCommitish =
      responseDiffData.requestedBaseCommitish ??
      (requestedSelection.baseCommitish || (options.stdinDiff ? 'stdin' : undefined));
    const requestedTargetCommitish =
      responseDiffData.requestedTargetCommitish ??
      (requestedSelection.targetCommitish || (options.stdinDiff ? 'stdin' : undefined));
    const requestedBaseMode = responseDiffData.requestedBaseMode ?? requestedSelection.baseMode;

    res.json({
      ...responseDiffData,
      ignoreWhitespace,
      openInEditorAvailable: !options.stdinDiff,
      baseCommitish,
      targetCommitish,
      requestedBaseCommitish,
      requestedTargetCommitish,
      requestedBaseMode,
      clearComments: options.clearComments,
      repositoryId,
      sharedRepositoryId,
      title: options.title,
      description: options.description,
      view: options.view,
      repoName: options.stdinDiff ? undefined : basename(repositoryPath),
      branch: options.stdinDiff ? undefined : branchLabel(repositoryPath, requestedTargetCommitish),
      hue,
      commentImports: shouldIncludeCommentImports ? initialCommentImports : undefined,
      commentImportId: shouldIncludeCommentImports ? commentImportId : undefined,
      widgets: isLaunchSelection ? currentWidgets() : undefined,
    });
  });

  app.get(/^\/api\/generated-status\/(.*)$/, async (req, res) => {
    if (options.stdinDiff) {
      res.status(400).json({ error: 'Generated status is not available for stdin diff' });
      return;
    }

    try {
      const filepathResult = parseRepositoryRelativePath(req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const normalizedFilepath = filepathResult.path;

      const ref = (req.query.ref as string) || currentSelection.targetCommitish || 'HEAD';
      const cacheKey = `${ref}:${normalizedFilepath}`;
      const now = Date.now();
      const cached = generatedStatusCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        res.json(cached.value);
        return;
      }

      const status = await parser.getGeneratedStatus(normalizedFilepath, ref);
      const response: GeneratedStatusResponse = {
        path: normalizedFilepath,
        ref,
        ...status,
      };
      generatedStatusCache.set(cacheKey, {
        value: response,
        expiresAt: now + GENERATED_STATUS_CACHE_TTL_MS,
      });

      res.json(response);
    } catch (error) {
      console.error('Error fetching generated status:', error);
      res.status(500).json({ error: 'Failed to get generated status' });
    }
  });

  // Get available revisions for revision selector
  app.get('/api/revisions', async (_req, res) => {
    if (options.stdinDiff) {
      res.status(400).json({ error: 'Revision selection not available for stdin diff' });
      return;
    }

    try {
      const { branches, commits, originDefaultBranch, resolvedBase, resolvedTarget } =
        await parser.getRevisionOptions(
          currentSelection.baseCommitish,
          currentSelection.targetCommitish,
        );

      const response: RevisionsResponse = {
        specialOptions: [
          { value: '.', label: 'All Uncommitted Changes' },
          { value: 'staged', label: 'Staging Area' },
          { value: 'working', label: 'Working Directory' },
        ],
        branches,
        commits,
        originDefaultBranch,
        resolvedBase,
        resolvedTarget,
      };

      res.json(response);
    } catch (error) {
      console.error('Error fetching revisions:', error);
      res.status(500).json({ error: 'Failed to fetch revisions' });
    }
  });

  app.get(/^\/api\/line-count\/(.*)$/, async (req, res) => {
    try {
      if (options.stdinDiff) {
        res.status(404).json({ error: 'Line count not available for stdin diff' });
        return;
      }

      const filepathResult = parseRepositoryRelativePath(req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const filepath = filepathResult.path;
      const oldRef = req.query.oldRef as string | undefined;
      const oldPathResult = req.query.oldPath
        ? parseRepositoryRelativePath(req.query.oldPath)
        : { ok: true as const, path: filepath };
      if (!oldPathResult.ok) {
        res.status(400).json({ error: oldPathResult.error });
        return;
      }
      const newRef = req.query.newRef as string | undefined;
      const oldPath = oldPathResult.path;

      const result: { oldLineCount?: number; newLineCount?: number } = {};

      if (oldRef) {
        try {
          result.oldLineCount = await parser.getLineCount(oldPath, oldRef);
        } catch {
          result.oldLineCount = 0;
        }
      }
      if (newRef) {
        try {
          result.newLineCount = await parser.getLineCount(filepath, newRef);
        } catch {
          result.newLineCount = 0;
        }
      }

      res.json(result);
    } catch (error) {
      console.error('Error fetching line count:', error);
      res.status(500).json({ error: 'Failed to get line count' });
    }
  });

  app.get(/^\/api\/blob\/(.*)$/, async (req, res) => {
    try {
      // If using stdin diff, blob content is not available
      if (options.stdinDiff) {
        res.status(404).json({ error: 'Blob content not available for stdin diff' });
        return;
      }

      const filepathResult = parseRepositoryRelativePath(req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const filepath = filepathResult.path;
      const ref = (req.query.ref as string) || 'HEAD';

      const blob = await parser.getBlobContent(filepath, ref);

      // Determine content type based on file extension
      const ext = getFileExtension(filepath);
      const contentTypes: { [key: string]: string } = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        gif: 'image/gif',
        bmp: 'image/bmp',
        svg: 'image/svg+xml',
        webp: 'image/webp',
        ico: 'image/x-icon',
        tiff: 'image/tiff',
        tif: 'image/tiff',
        avif: 'image/avif',
        heic: 'image/heic',
        heif: 'image/heif',
      };

      const contentType = contentTypes[ext || ''] || 'application/octet-stream';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(blob);
    } catch (error) {
      console.error('Error fetching blob:', error);
      res.status(404).json({ error: 'File not found' });
    }
  });

  function normalizeLineValue(line: unknown): DiffCommentThread['position']['line'] {
    if (Array.isArray(line) && line.length === 2) {
      const start = line[0] as unknown;
      const end = line[1] as unknown;
      if (
        typeof start === 'number' &&
        typeof end === 'number' &&
        Number.isInteger(start) &&
        Number.isInteger(end) &&
        start > 0 &&
        end > 0 &&
        start <= end
      ) {
        return { start, end };
      }
    }

    if (typeof line === 'number' && Number.isInteger(line) && line > 0) {
      return line;
    }

    return 1;
  }

  function normalizeComment(comment: Comment): DiffCommentThread {
    const now = new Date().toISOString();
    const timestamp = typeof comment.timestamp === 'string' ? comment.timestamp : now;
    const threadId =
      typeof comment.id === 'string' && comment.id.length > 0
        ? comment.id
        : createHash('sha256').update(JSON.stringify(comment)).digest('hex').slice(0, 12);
    const filePath =
      typeof comment.file === 'string' && comment.file.length > 0 ? comment.file : '<unknown file>';

    return {
      id: threadId,
      filePath,
      createdAt: timestamp,
      updatedAt: timestamp,
      position: {
        side: comment.side ?? 'new',
        line: normalizeLineValue(comment.line),
      },
      codeSnapshot:
        typeof comment.codeContent === 'string'
          ? {
              content: comment.codeContent,
            }
          : undefined,
      messages: [
        {
          id: threadId,
          body: comment.body,
          author: comment.author,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    };
  }

  function toCommentThread(thread: DiffCommentThread): CommentThread {
    return {
      id: thread.id,
      file: thread.filePath,
      line:
        typeof thread.position.line === 'number'
          ? thread.position.line
          : ([thread.position.line.start, thread.position.line.end] as [number, number]),
      side: thread.position.side,
      createdAt: thread.createdAt,
      updatedAt: thread.updatedAt,
      codeContent: thread.codeSnapshot?.content,
      messages: thread.messages,
      category: thread.category,
      tags: thread.tags,
    };
  }

  function normalizeThreadPayload(thread: CommentThread | DiffCommentThread): DiffCommentThread {
    if ('filePath' in thread && 'position' in thread) {
      return thread;
    }

    const threadId =
      typeof thread.id === 'string' && thread.id.length > 0
        ? thread.id
        : createHash('sha256').update(JSON.stringify(thread)).digest('hex').slice(0, 12);
    const now = new Date().toISOString();
    const messages =
      Array.isArray(thread.messages) && thread.messages.length > 0
        ? thread.messages.map((message, index) => ({
            id:
              typeof message.id === 'string' && message.id.length > 0
                ? message.id
                : `${threadId}:${index}`,
            body: message.body,
            author: message.author,
            createdAt: message.createdAt || thread.createdAt || now,
            updatedAt: message.updatedAt || message.createdAt || thread.updatedAt || now,
          }))
        : [
            {
              id: threadId,
              body: '',
              createdAt: thread.createdAt || now,
              updatedAt: thread.updatedAt || thread.createdAt || now,
            },
          ];
    const firstMessage = messages[0];
    const lastMessage = messages[messages.length - 1];

    return {
      id: threadId,
      filePath:
        typeof thread.file === 'string' && thread.file.length > 0 ? thread.file : '<unknown file>',
      createdAt: thread.createdAt || firstMessage?.createdAt || now,
      updatedAt: thread.updatedAt || lastMessage?.updatedAt || thread.createdAt || now,
      position: {
        side: thread.side ?? 'new',
        line: normalizeLineValue(thread.line),
      },
      codeSnapshot:
        typeof thread.codeContent === 'string'
          ? {
              content: thread.codeContent,
            }
          : undefined,
      messages,
      category: thread.category,
      tags: thread.tags,
    };
  }

  function parseCommentsPayload(body: unknown): DiffCommentThread[] {
    const payload =
      typeof body === 'string'
        ? (JSON.parse(body) as {
            comments?: Comment[];
            threads?: Array<CommentThread | DiffCommentThread>;
          })
        : (body as {
            comments?: Comment[];
            threads?: Array<CommentThread | DiffCommentThread>;
          });

    if (Array.isArray(payload.threads)) {
      return payload.threads.map(normalizeThreadPayload);
    }

    if (Array.isArray(payload.comments)) {
      return payload.comments.map(normalizeComment);
    }

    return [];
  }

  // Version the client based its push on (omitted by older clients).
  function parseBaseVersion(payload: unknown): number | undefined {
    if (!payload || typeof payload !== 'object') return undefined;
    const value = (payload as { baseVersion?: unknown }).baseVersion;
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
  }

  function parseCommentImportsPayload(body: unknown): CommentImport[] {
    if (typeof body === 'string') {
      return normalizeCommentImports(JSON.parse(body));
    }

    return normalizeCommentImports(body);
  }

  function updateCommentSession(
    selection: DiffSelection,
    nextThreads: DiffCommentThread[],
  ): boolean {
    const session = getOrCreateCommentSession(selection);
    const previous = JSON.stringify(session.threads);
    const next = JSON.stringify(nextThreads);
    session.threads = nextThreads;

    if (previous === next) {
      return false;
    }
    noteThreadSnapshots(createCommentSessionKey(selection), session);

    session.version += 1;
    saveCommentSession(selection, session);
    fileWatcher.broadcast({
      type: 'commentsChanged',
      version: session.version,
      timestamp: new Date().toISOString(),
    });
    return true;
  }

  app.post('/api/comments', (req, res) => {
    try {
      const selection = getCommentSelectionFromQuery(req.query as Record<string, unknown>);
      const body: unknown =
        typeof req.body === 'string' ? (JSON.parse(req.body) as unknown) : req.body;
      const nextThreads = parseCommentsPayload(body);
      const baseVersion = parseBaseVersion(body);
      const session = getOrCreateCommentSession(selection);

      // Stale baseVersion means another writer (e.g. an agent) changed comments since the
      // client's last read, so merge rather than overwrite. A matching/absent version replaces.
      const isStale = typeof baseVersion === 'number' && baseVersion !== session.version;
      const resolvedThreads = isStale
        ? mergeCommentThreads(session.threads, nextThreads).threads
        : nextThreads;

      updateCommentSession(selection, resolvedThreads);

      res.json({
        success: true,
        merged: isStale,
        version: session.version,
        threads: session.threads,
      });
    } catch (error) {
      console.error('Error parsing comments:', error);
      res.status(400).json({ error: 'Invalid comment data' });
    }
  });

  app.post('/api/comment-imports', (req, res) => {
    try {
      const selection = getCommentSelectionFromQuery(req.query as Record<string, unknown>);
      const session = getOrCreateCommentSession(selection);
      const commentImports = parseCommentImportsPayload(req.body);
      const importId = createHash('sha256')
        .update(serializeCommentImports(commentImports))
        .digest('hex');
      const merged = mergeCommentImports(session.threads, commentImports);
      const changed = updateCommentSession(selection, merged.threads);

      res.json({
        success: true,
        changed,
        count: commentImports.length,
        importId,
        warnings: merged.warnings,
      });
    } catch (error) {
      console.error('Error parsing comment imports:', error);
      res.status(400).json({ error: 'Invalid comment import data' });
    }
  });

  app.delete('/api/comments/:threadId', (req, res) => {
    const selection = getCommentSelectionFromQuery(req.query as Record<string, unknown>);
    const session = getOrCreateCommentSession(selection);
    const threadId = req.params.threadId;
    const nextThreads = session.threads.filter((thread) => thread.id !== threadId);

    if (nextThreads.length === session.threads.length) {
      res.status(404).json({ error: `Thread not found: ${threadId}` });
      return;
    }

    updateCommentSession(selection, nextThreads);

    res.json({
      success: true,
      threadId,
      version: session.version,
    });
  });

  app.get('/api/rounds', (req, res) => {
    const session = getOrCreateCommentSession(
      getCommentSelectionFromQuery(req.query as Record<string, unknown>),
    );
    res.json({ rounds: session.rounds });
  });

  // For each comment, where its lines are now and what changed near them, round by round. Worked
  // out from saved copies of the code, never from what the agent says.
  const patchCache = new Map<string, string>();
  const cachedPatch = (from: string, to: string, paths: string[], context: number, now: string) => {
    const key = `${from}:${to}:${context}:${paths.join('\0')}`;
    const cached = patchCache.get(key);
    if (cached !== undefined) return cached;
    const patch = patchBetween(repositoryPath, from, to, paths, context);
    if (to !== now) patchCache.set(key, patch);
    return patch;
  };

  // Turns patch text for one file into the chunks the diff viewer draws.
  const chunksOf = (patch: string) =>
    patch ? (parser.parseStdinDiff(patch).files[0]?.chunks ?? []) : [];

  function computeHistories(session: CommentSessionState, now: string) {
    const histories: Record<string, ThreadHistory> = {};
    for (const thread of session.threads) {
      const written = session.threadSnapshots[thread.id];
      const range = threadRange(thread);
      if (!written || !range || thread.filePath === GENERAL_THREAD_PATH) continue;
      const stops: Stop[] = [
        { round: 0, commit: written },
        ...session.rounds
          .filter((round) => round.snapshot && round.sentAt >= thread.createdAt)
          .map((round) => ({ round: round.n, commit: round.snapshot ?? '' })),
        { round: -1, commit: now },
      ];
      histories[thread.id] = buildThreadHistory(range.start, range.end, stops, (from, to) =>
        cachedPatch(from, to, [thread.filePath], 0, now),
      );
    }
    return histories;
  }

  // For each comment: where its lines are now and what changed near them, round by round, with
  // each change as chunks the diff viewer can draw. Worked out from saved copies of the code,
  // never from what the agent says.
  app.get('/api/threads/history', (req, res) => {
    const session = getOrCreateCommentSession(
      getCommentSelectionFromQuery(req.query as Record<string, unknown>),
    );
    const now = reviewStore?.snapshotNow();
    if (!now) {
      res.json({ threads: {} });
      return;
    }
    const histories = computeHistories(session, now);
    const threads = Object.fromEntries(
      Object.entries(histories).map(([id, history]) => {
        const path = session.threads.find((thread) => thread.id === id)?.filePath ?? '';
        return [
          id,
          {
            ...history,
            segments: history.segments.map((segment) => ({
              ...segment,
              chunks: chunksOf(
                hunksHolding(
                  cachedPatch(segment.from, segment.to, [path], 3, now),
                  parseHunks(segment.patch),
                  path,
                ),
              ),
            })),
          },
        ];
      }),
    );
    res.json({ threads });
  });

  // What a round changed that no comment explains: the hunks of its own diff that sit near none
  // of the comments that took part in it. Often the most telling part of a round.
  app.get('/api/rounds/:n/also', (req, res) => {
    const session = getOrCreateCommentSession(
      getCommentSelectionFromQuery(req.query as Record<string, unknown>),
    );
    const n = Number(req.params.n);
    const round = session.rounds.find((r) => r.n === n);
    const now = reviewStore?.snapshotNow();
    const to = session.rounds.find((r) => r.n === n + 1)?.snapshot ?? now;
    if (!round?.snapshot || !to || !now) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    const explained = new Set<string>();
    for (const [id, history] of Object.entries(computeHistories(session, now))) {
      const path = session.threads.find((thread) => thread.id === id)?.filePath ?? '';
      for (const segment of history.segments.filter((s) => s.round === n)) {
        for (const hunk of parseHunks(segment.patch)) explained.add(`${path}:${hunk.oldStart}`);
      }
    }
    const files = [...splitPatchByFile(cachedPatch(round.snapshot, to, [], 0, now))].flatMap(
      ([path, patch]) => {
        const unexplained = parseHunks(patch).filter(
          (hunk) => !explained.has(`${path}:${hunk.oldStart}`),
        );
        if (unexplained.length === 0) return [];
        const chunks = chunksOf(
          hunksHolding(cachedPatch(round.snapshot ?? '', to, [path], 3, now), unexplained, path),
        );
        // The changes alone, so the client can cut the chunks down to them.
        const changes = unexplained.map((hunk) => hunk.text).join('\n');
        return chunks.length > 0 ? [{ path, chunks, patch: changes }] : [];
      },
    );
    res.json({ round: n, files });
  });

  // What changed in the working tree since a send: the files, the new-side lines, and the patch.
  app.get('/api/rounds/:n/changes', (req, res) => {
    const session = getOrCreateCommentSession(
      getCommentSelectionFromQuery(req.query as Record<string, unknown>),
    );
    const round = session.rounds.find((r) => r.n === Number(req.params.n));
    if (!round?.snapshot) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    // Up to a later send when ?to= names one, otherwise up to the working tree now.
    const later = session.rounds.find((r) => r.n === Number(req.query.to));
    const now = later?.snapshot ?? (reviewStore ? snapshotWorkingTree(repositoryPath) : undefined);
    if (!now) {
      res.status(500).json({ error: 'Could not read the working tree' });
      return;
    }
    const paths = typeof req.query.path === 'string' ? [req.query.path] : [];
    const patch = patchBetween(repositoryPath, round.snapshot, now, paths);
    res.json({ round, files: parseChanges(patch), patch });
  });

  // A round's own diff: what changed between its send and the next one (or now), parsed like
  // the review's diff so the client can show it in the same viewer.
  app.get('/api/rounds/:n/diff', (req, res) => {
    const session = getOrCreateCommentSession(
      getCommentSelectionFromQuery(req.query as Record<string, unknown>),
    );
    const round = session.rounds.find((r) => r.n === Number(req.params.n));
    const next = session.rounds.find((r) => r.n === Number(req.params.n) + 1);
    const to = next?.snapshot ?? reviewStore?.snapshotNow();
    if (!round?.snapshot || !to) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    const patch = patchBetween(repositoryPath, round.snapshot, to);
    res.json({ round: round.n, files: patch ? parser.parseStdinDiff(patch).files : [] });
  });

  app.get('/api/comments-json', (req, res) => {
    const selection = getCommentSelectionFromQuery(req.query as Record<string, unknown>);
    const session = getOrCreateCommentSession(selection);
    res.json({
      version: session.version,
      threads: session.threads,
    });
  });

  app.get('/api/comments-output', (req, res) => {
    const selection = getCommentSelectionFromQuery(req.query as Record<string, unknown>);
    const session = getOrCreateCommentSession(selection);
    res.type('text/plain');

    const comments =
      session.threads.length > 0 ? formatCommentsOutput(session.threads.map(toCommentThread)) : '';
    const commit =
      commitRequest?.send === reviewSubmissions ? formatCommitRequest(commitRequest) : '';
    const held = formatHeldSpots(openLooks(session));
    res.send([comments, held, commit].filter(Boolean).join('\n\n'));
  });

  const readText = (body: unknown, key: string): string | null => {
    const value: unknown =
      body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : null;
    return typeof value === 'string' ? value.trim() : null;
  };

  // The code under review as text: the working tree, or the commit being reviewed.
  const reviewedRef = () => {
    const target = currentSelection.targetCommitish;
    return WORKING_TREE_TARGETS.has(target) ? undefined : target;
  };
  const readReviewed = async (file: string) =>
    (await parser.getBlobContent(file, reviewedRef() ?? 'working')).toString('utf8');

  app.get('/api/look-around', async (req, res) => {
    const { file, line, name } = req.query;
    const path = parseRepositoryRelativePath(file);
    if (options.stdinDiff || !path.ok) {
      res.status(400).json({ error: path.ok ? 'There is no code to look at' : path.error });
      return;
    }
    try {
      const around = await lookAround({
        repoPath: repositoryPath,
        ref: reviewedRef(),
        read: readReviewed,
        file: path.path,
        line: Number(line) || 1,
        name: typeof name === 'string' ? name : undefined,
      });
      res.json({
        ...around,
        code: (await readReviewed(path.path))
          .split('\n')
          .slice(around.start - 1, around.end)
          .join('\n'),
      });
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  app.get('/api/looks', (req, res) => {
    res.json({ looks: getOrCreateCommentSession(getCommentSelectionFromQuery(req.query)).looks });
  });

  // The reviewer asks about a spot. It reaches a waiting agent without starting a round.
  app.post('/api/looks', async (req, res) => {
    const question = readText(req.body, 'body');
    const file = readText(req.body, 'file');
    const { id, start, end, viewing } = (req.body ?? {}) as Partial<Look> & {
      viewing?: unknown;
    };
    const session = getOrCreateCommentSession(getCommentSelectionFromQuery(req.query));
    const known = session.looks.find((look) => look.id === id);
    const isSpot = file !== null && Number.isInteger(start) && Number.isInteger(end);
    if (!question || (!known && !isSpot)) {
      res.status(400).json({ error: 'A question needs text and a place in the code' });
      return;
    }
    const message = {
      id: createId(),
      from: 'reviewer' as const,
      body: question,
      at: new Date().toISOString(),
      ...(typeof viewing === 'string' && viewing && { viewing }),
    };
    const spotPath = parseRepositoryRelativePath(file);
    const name =
      known || !spotPath.ok
        ? undefined
        : await readReviewed(spotPath.path).then(
            (text) => enclosing(text.split('\n'), Number(start))?.name,
            () => undefined,
          );
    const look: Look = known
      ? { ...known, threadId: undefined, messages: [...known.messages, message] }
      : {
          id: createId().slice(0, 8),
          file: file ?? '',
          start: Number(start),
          end: Number(end),
          ...(name && { name }),
          messages: [message],
        };
    saveLooks(session, [...session.looks.filter((other) => other.id !== look.id), look]);
    res.json({ look });
  });

  // Hands the open questions to the agent, once each.
  app.post('/api/looks/take', (_req, res) => {
    const looks = untakenLooks();
    const text = looks
      .map((look) => {
        const isFirst = !look.messages.some((message) => takenQuestions.has(message.id));
        return formatQuestion(look, isFirst);
      })
      .join('\n\n');
    for (const look of looks) for (const message of look.messages) takenQuestions.add(message.id);
    if (looks.length > 0) markWorking();
    res.json({ text });
  });

  app.post('/api/looks/:id/answer', (req, res) => {
    const body = readText(req.body, 'body');
    const session = getOrCreateCommentSession(currentCommentSelection);
    const look = session.looks.find((candidate) => candidate.id === req.params.id);
    if (!look || !body) {
      const error = look ? 'An answer needs text' : `No design question ${req.params.id}`;
      res.status(look ? 400 : 404).json({ error });
      return;
    }
    const answer = { id: createId(), from: 'agent' as const, body, at: new Date().toISOString() };
    const next = { ...look, messages: [...look.messages, answer] };
    saveLooks(
      session,
      session.looks.map((other) => (other.id === look.id ? next : other)),
    );
    res.json({ success: true });
  });

  // An answer became a comment. The look comes back if that comment is removed before a send.
  app.post('/api/looks/:id/settle', (req, res) => {
    const threadId = readText(req.body, 'threadId');
    const session = getOrCreateCommentSession(getCommentSelectionFromQuery(req.query));
    if (!threadId) {
      res.status(400).json({ error: 'Name the comment it became' });
      return;
    }
    saveLooks(
      session,
      session.looks.map((look) => (look.id === req.params.id ? { ...look, threadId } : look)),
    );
    res.json({ success: true });
  });

  app.delete('/api/looks/:id', (req, res) => {
    const session = getOrCreateCommentSession(getCommentSelectionFromQuery(req.query));
    saveLooks(
      session,
      session.looks.filter((look) => look.id !== req.params.id),
    );
    res.json({ success: true });
  });

  app.get('/api/commit', (_req, res) => {
    res.json(commitState());
  });

  app.post('/api/commit/request', (req, res) => {
    const notes = readText(req.body, 'notes') ?? '';
    const lastMessage = commitRequest?.status === 'proposed' ? commitRequest.message : '';
    askAgentToFinish({ status: 'requested', notes, message: lastMessage });
    res.json(commitState());
  });

  app.post('/api/commit/proposal', (req, res) => {
    const message = readText(req.body, 'message');
    if (!message) {
      res.status(400).json({ error: 'A commit message is required' });
      return;
    }
    if (commitRequest?.status !== 'requested') {
      res.status(409).json({ error: 'The reviewer has not asked for a commit' });
      return;
    }
    setCommitRequest({ ...commitRequest, status: 'proposed', message });
    res.json({ request: commitRequest });
  });

  app.post('/api/commit/approve', (req, res) => {
    const message = readText(req.body, 'message');
    if (!message) {
      res.status(400).json({ error: 'A commit message is required' });
      return;
    }
    if (commitRequest?.status !== 'proposed') {
      res.status(409).json({ error: 'There is no proposal to approve' });
      return;
    }
    headAtApproval = headCommit(repositoryPath);
    askAgentToFinish({ status: 'approved', message });
    res.json(commitState());
  });

  // The reviewer's yes to a push. Nothing else asks the agent to push.
  app.post('/api/commit/push', (_req, res) => {
    const isBusy = commitRequest !== null && commitRequest.status !== 'committed';
    if (isBusy || !commitState().repo?.canPush) {
      res.status(409).json({ error: 'There is nothing to push' });
      return;
    }
    askAgentToFinish({ status: 'pushing' });
    res.json(commitState());
  });

  app.get('/api/user-settings', async (_req, res) => {
    const config = await readUserConfig();
    res.json(config);
  });

  app.put('/api/user-settings', async (req, res) => {
    let patch: Record<string, unknown> | null;
    try {
      const body: unknown = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      patch = parseUserSettingsPatch(body);
    } catch {
      patch = null;
    }

    if (!patch) {
      res.status(400).json({ error: 'Invalid user settings payload' });
      return;
    }

    try {
      const config = await updateUserClientSettings(patch);
      res.json(config);
    } catch (error) {
      console.error('Error saving user settings:', error);
      res.status(500).json({ error: 'Failed to save user settings' });
    }
  });

  // Adds file globs to this repo's hidden files, and tells open pages to read the noise settings again.
  // Adds widget files to this review, so a diagram or a summary page doesn't need a relaunch.
  app.post('/api/widget-files', (req, res) => {
    const paths: unknown = (req.body as { paths?: unknown } | undefined)?.paths;
    if (
      !Array.isArray(paths) ||
      paths.length === 0 ||
      !paths.every((path): path is string => typeof path === 'string' && isAbsolute(path))
    ) {
      res.status(400).json({ error: 'Expected a non-empty list of absolute file paths' });
      return;
    }
    try {
      widgetFiles.attach(paths);
      res.json({ attached: paths });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid file' });
    }
  });

  app.post('/api/noise/hidden-paths', async (req, res) => {
    const raw: unknown = (req.body as { patterns?: unknown } | undefined)?.patterns;
    const patterns = Array.isArray(raw)
      ? raw.flatMap((pattern) =>
          typeof pattern === 'string' && pattern.trim() ? [pattern.trim()] : [],
        )
      : [];
    if (!Array.isArray(raw) || patterns.length === 0 || patterns.length !== raw.length) {
      res.status(400).json({ error: 'Expected a non-empty list of glob patterns' });
      return;
    }

    try {
      const config = await readUserConfig();
      const noise = (config.client.noise ?? {}) as {
        hiddenPaths?: Record<string, string[]>;
      };
      const hiddenPaths = noise.hiddenPaths ?? {};
      const current = hiddenPaths[sharedRepositoryId] ?? [];
      const next = [...new Set([...current, ...patterns])];
      await updateUserClientSettings({
        noise: { ...noise, hiddenPaths: { ...hiddenPaths, [sharedRepositoryId]: next } },
      });
      fileWatcher.broadcast({ type: 'noiseChanged', timestamp: new Date().toISOString() });
      res.json({ patterns: next });
    } catch (error) {
      console.error('Error saving noise settings:', error);
      res.status(500).json({ error: 'Failed to save noise settings' });
    }
  });

  app.post('/api/open-in-editor', async (req, res) => {
    if (options.stdinDiff) {
      res.status(400).json({ error: 'Open in editor is not available for stdin diff' });
      return;
    }

    const { filePath, line, editor } = (req.body ?? {}) as {
      filePath?: unknown;
      line?: unknown;
      editor?: unknown;
    };

    if (typeof filePath !== 'string') {
      res.status(400).json({ error: 'Invalid request payload' });
      return;
    }

    const filepathResult = parseRepositoryRelativePath(filePath);
    if (!filepathResult.ok) {
      res.status(400).json({ error: filepathResult.error });
      return;
    }
    const resolvedPath = resolve(repositoryPath, filepathResult.path);

    const editorRequest = parseEditorRequest(editor);
    const editorId =
      editorRequest.id ?? process.env.DIFIT_EDITOR ?? process.env.EDITOR ?? undefined;

    if (editorId?.toLowerCase() === NONE_EDITOR_ID) {
      res.status(400).json({ error: 'Open in editor is disabled' });
      return;
    }

    // The browser always sends command + argsTemplate in the body, so we use
    // those directly. We only fall back to the preset table when neither is
    // provided (for example, when DIFIT_EDITOR is set and there's no body).
    let command: string;
    let argsTemplate: string;
    if (editorRequest.command !== undefined || editorRequest.argsTemplate !== undefined) {
      command = (editorRequest.command ?? '').trim();
      argsTemplate = (editorRequest.argsTemplate ?? '').trim();
    } else if (editorId && !EDITOR_OPTIONS.some((option) => option.id === editorId.toLowerCase())) {
      // `$EDITOR` holds a command, like `nvim` or `code -w`, rather than a preset id.
      const [first = '', ...rest] = editorId.trim().split(/\s+/);
      command = first;
      argsTemplate = [...rest, '%file'].join(' ');
    } else {
      const preset = resolveEditorOption(editorId);
      command = preset.command;
      argsTemplate = preset.argsTemplate;
    }

    if (!command || !argsTemplate) {
      const isCustom = editorId?.toLowerCase() === CUSTOM_EDITOR_ID;
      res.status(400).json({
        error: isCustom
          ? 'Custom editor is not configured. Set a command and arguments in Settings > System.'
          : 'Open in editor is not configured',
      });
      return;
    }

    const lineNumber = (() => {
      const parsed = Number.parseInt(String(line ?? ''), 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    })();

    const spawnSpec = buildEditorSpawnSpec({
      command,
      argsTemplate,
      filePath: resolvedPath,
      lineNumber,
    });

    if (!spawnSpec) {
      res.status(500).json({ error: 'Invalid editor configuration' });
      return;
    }

    const launched = await new Promise<boolean>((resolvePromise) => {
      const child = spawn(spawnSpec.command, [...spawnSpec.args], {
        stdio: 'ignore',
        detached: true,
      });
      child.once('error', (error) => {
        const code = (error as NodeJS.ErrnoException).code;
        if (code && code !== 'ENOENT') {
          console.error('Failed to launch editor CLI:', error);
        }
        resolvePromise(false);
      });
      child.once('spawn', () => {
        child.unref();
        resolvePromise(true);
      });
    });

    if (!launched) {
      res.status(500).json({
        error: `Failed to launch editor: command "${spawnSpec.command}" is not available on PATH`,
      });
      return;
    }

    res.json({ success: true });
  });

  // Function to output comments when server shuts down
  function outputFinalComments() {
    const session = getOrCreateCommentSession(currentCommentSelection);
    if (session.threads.length > 0) {
      console.log(formatCommentsOutput(session.threads.map(toCommentThread)));
    }
  }

  // SSE endpoint for file watching
  app.get('/api/watch', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    fileWatcher.addClient(res);

    req.on('close', () => {
      fileWatcher.removeClient(res);
    });
  });

  // SSE endpoint to detect when tab is closed
  app.get('/api/heartbeat', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send initial heartbeat
    res.write('data: connected\n\n');

    // Send heartbeat every 5 seconds
    const heartbeatInterval = setInterval(() => {
      res.write('data: heartbeat\n\n');
    }, 5000);

    // When client disconnects (tab closed, navigation, etc.)
    req.on('close', () => {
      clearInterval(heartbeatInterval);
      if (options.keepAlive) {
        console.log('Client disconnected, but server is staying alive (--keep-alive)');
        console.log('Press Ctrl+C to stop the server');
      } else {
        // Add a small delay to ensure any pending sendBeacon requests are processed
        setTimeout(async () => {
          console.log('Client disconnected, shutting down server...');

          // Stop file watcher
          await fileWatcher.stop();
          stopWatchingWidgets();

          outputFinalComments();
          process.exit(0);
        }, 100);
      }
    });
  });

  // Always runs in production mode when distributed as a CLI tool
  const isProduction =
    process.env.NODE_ENV === 'production' || process.env.NODE_ENV !== 'development';

  if (isProduction) {
    // Find client files relative to the CLI executable location
    const distPath = join(__dirname, '..', 'client');
    app.use(express.static(distPath));
  } else {
    app.get('/', (_req, res) => {
      res.send(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>difit - Dev Mode</title>
          </head>
          <body>
            <div id="root"></div>
            <script>
              console.log('difit development mode');
              console.log('Diff data available at /api/diff');
            </script>
          </body>
        </html>
      `);
    });
  }

  const { port, url, server } = await startServerWithFallback(
    app,
    options.preferredPort || 4966,
    options.host || 'localhost',
  );

  // Security warning for non-localhost binding
  if (options.host && options.host !== '127.0.0.1' && options.host !== 'localhost') {
    console.warn('\n⚠️  WARNING: Server is accessible from external network!');
    console.warn(`   Binding to: ${options.host}:${port}`);
    console.warn('   Make sure this is intended and your network is secure.\n');
  }

  const stopWatchingWidgets = widgetFiles.watch(() => {
    fileWatcher.broadcast({
      type: 'reload',
      diffMode: options.diffMode ?? DiffMode.SPECIFIC,
      changeType: 'file',
      timestamp: new Date().toISOString(),
      message: 'The widget files changed',
    });
  });

  // Start file watcher
  if (options.diffMode) {
    try {
      await fileWatcher.start(options.diffMode, repositoryPath, 300, invalidateCache);
    } catch (error) {
      console.warn('⚠️  File watcher failed to start:', error);
      console.warn('   Continuing without file watching...');
    }
  }

  // Check if diff is empty and skip browser opening
  if (initialDiffData.isEmpty) {
    // Don't open browser if no differences found
  } else if (options.openBrowser) {
    try {
      await open(url);
    } catch {
      console.warn('Failed to open browser automatically');
    }
  }

  return { port, url, isEmpty: initialDiffData.isEmpty || false, server, hue };
}

async function startServerWithFallback(
  app: Express,
  preferredPort: number,
  host: string,
): Promise<{ port: number; url: string; server: Server }> {
  return new Promise((resolve, reject) => {
    // express's listen() method uses listen() method in node:net Server instance internally
    // https://expressjs.com/en/5x/api.html#app.listen
    // so, an error will be an instance of NodeJS.ErrnoException
    const server = app.listen(preferredPort, host, (err: NodeJS.ErrnoException | undefined) => {
      const displayHost = host === '0.0.0.0' ? 'localhost' : host;
      const url = `http://${displayHost}:${preferredPort}`;
      if (!err) {
        resolve({ port: preferredPort, url, server });
        return;
      }

      // Handling errors when failed to launch a server
      switch (err.code) {
        // Try another port until it succeeds
        case 'EADDRINUSE': {
          console.log(`Port ${preferredPort} is busy, trying ${preferredPort + 1}...`);
          return startServerWithFallback(app, preferredPort + 1, host)
            .then(({ port, url, server }) => {
              resolve({ port, url, server });
            })
            .catch(reject);
        }
        // Unexpected error
        default: {
          reject(new Error(`Failed to launch a server: ${err.message}`));
        }
      }
    });
  });
}
