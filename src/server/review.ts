import { createHash } from 'node:crypto';
import { basename, resolve } from 'node:path';

import express, { type Router } from 'express';

import type { ReviewWidget } from '../types/diff.js';
import type { ReviewOptions, ReviewSummary } from '../types/reviews.js';
import { AGENT_HEADER, getAgentState, type ReviewSubmissions } from '../utils/agentStatus.js';

import { AgentPresence } from './agentPresence.js';
import { CommentSessions, commentsText } from './commentSessions.js';
import { CommitFlow } from './commitFlow.js';
import { type EventClient, FileWatcherService } from './file-watcher.js';
import { mainWorktreePath, tryGit } from './git.js';
import { isWorkingTreeTarget, ReviewedDiff } from './reviewedDiff.js';
import { ReviewStore } from './reviewStore.js';
import { commentRoutes } from './routes/comments.js';
import { commitRoutes } from './routes/commit.js';
import { diffRoutes } from './routes/diff.js';
import { fileRoutes } from './routes/files.js';
import { lookRoutes } from './routes/looks.js';
import { roundRoutes } from './routes/rounds.js';
import { settingsRoutes } from './routes/settings.js';
import { submissionRoutes } from './routes/submissions.js';
import { WidgetFiles } from './widgetFiles.js';

/** One open review: its API, and what the server needs to list it and end it. */
export type Review = {
  /** The review's API, under `/api`. */
  router: Router;
  isEmpty: boolean;
  summary: () => Omit<ReviewSummary, 'id' | 'startedAt'>;
  /** Sends a page this review's live events until it disconnects. */
  connect: (page: EventClient) => void;
  disconnect: (page: EventClient) => void;
  /** The comments as text, for the terminal the review was started from. */
  commentsText: () => string;
  /** Stops watching files. */
  close: () => Promise<void>;
};

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Gets the name of the branch under review. If the target is the working tree, returns the checked-out branch, or the target itself when that can't be read. */
function branchLabel(repoPath: string, target: string): string {
  if (!isWorkingTreeTarget(target)) return target;
  return tryGit(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? target;
}

/** Opens a review of one diff. It keeps everything it knows to itself, so one server can hold many. */
export async function createReview(options: ReviewOptions, hue: number): Promise<Review> {
  const repoPath = resolve(options.repoPath ?? process.cwd());
  const diff = await ReviewedDiff.open(options, repoPath);
  const { isStdin, selection } = diff;
  const repositoryId = hashOf(repoPath);
  const sharedRepositoryId = isStdin ? repositoryId : hashOf(mainWorktreePath(repoPath));
  const repoName = isStdin ? undefined : basename(repoPath);
  const readBranch = () => (isStdin ? undefined : branchLabel(repoPath, selection.targetCommitish));

  const fileWatcher = new FileWatcherService();
  const widgetFiles = new WidgetFiles(options.widgetFiles ?? []);
  const readWidgets = (): ReviewWidget[] => [...(options.widgets ?? []), ...widgetFiles.read()];

  const store = isStdin ? undefined : new ReviewStore(repoPath);
  const agent = new AgentPresence();
  const sessions = new CommentSessions({
    store,
    current: diff.resolvedSelection(diff.initial),
    sends: () => agent.sends,
    broadcast: (event) => fileWatcher.broadcast(event),
  });
  const restored = sessions.restore(options.commentImports ?? [], options.clearComments ?? false);
  agent.sends = restored.sends;
  agent.lastSubmittedAt = restored.lastSubmittedAt;

  const commit = new CommitFlow({
    repoPath,
    isWorkingTree: !isStdin && isWorkingTreeTarget(selection.targetCommitish),
    wakeAgent: () => {
      agent.wake();
      sessions.save();
      return agent.sends;
    },
    onChange: () =>
      fileWatcher.broadcast({ type: 'commitChanged', timestamp: new Date().toISOString() }),
  });

  const readSubmissions = (): ReviewSubmissions => agent.state(sessions.untakenLooks().length);

  const startRound = () => {
    // New feedback comes first: a commit asked for before it would miss what it changes.
    commit.cancel();
    agent.wake();
    const sentAt = new Date().toISOString();
    agent.lastSubmittedAt = sentAt;
    const diagrams = readWidgets()
      .filter((widget) => widget.type === 'likec4' && widget.file)
      .map((widget) => ({ path: widget.file?.path ?? '', source: widget.source }));
    sessions.recordRound(agent.sends, sentAt, diagrams);
  };

  const router = express.Router();
  router.use(express.json());
  router.use(express.text()); // For sendBeacon text/plain requests

  // Every CLI call an agent makes carries its name, so a comment or a commit proposal also shows
  // the agent is at work, and no call for a while means it has stopped. This has to come before
  // the routes, so it sees each call first.
  router.use((req, _res, next) => {
    const name = req.get(AGENT_HEADER);
    if (name !== undefined) agent.noteCall(name);
    next();
  });

  router.use(submissionRoutes({ agent, sessions, commit, readSubmissions, startRound }));
  router.use(
    diffRoutes({
      diff,
      onLoad: (loaded) => sessions.moveTo(diff.resolvedSelection(loaded), commit.isCommitting()),
      describe: () => {
        const widgets = readWidgets();
        return {
          clearComments: options.clearComments,
          repositoryId,
          sharedRepositoryId,
          title: options.title,
          description: options.description,
          view: options.view,
          repoName,
          branch: readBranch(),
          hue,
          widgets: widgets.length > 0 ? widgets : undefined,
        };
      },
    }),
  );
  router.use(fileRoutes({ diff, repoPath }));
  router.use(commentRoutes({ sessions, readCommitText: () => commit.textFor(agent.sends) }));
  router.use(roundRoutes({ sessions, store, repoPath, parser: diff.parser }));
  router.use(lookRoutes({ sessions, diff, repoPath, onTaken: () => agent.markWorking() }));
  router.use(commitRoutes(commit));
  router.use(
    settingsRoutes({
      widgetFiles,
      sharedRepositoryId,
      onNoiseChanged: () =>
        fileWatcher.broadcast({ type: 'noiseChanged', timestamp: new Date().toISOString() }),
    }),
  );

  const stopWatchingWidgets = widgetFiles.watch(() =>
    fileWatcher.broadcast({ type: 'reload', timestamp: new Date().toISOString() }),
  );

  if (options.diffMode) {
    try {
      await fileWatcher.start(options.diffMode, repoPath, 300, () => diff.invalidate());
    } catch (error) {
      console.warn('⚠️  File watcher failed to start:', error);
      console.warn('   Continuing without file watching...');
    }
  }

  const branch = readBranch();

  return {
    router,
    isEmpty: diff.initial.isEmpty ?? false,
    summary: () => {
      const submissions = readSubmissions();
      return {
        repoName,
        branch,
        title: options.title,
        description: options.description,
        hue,
        threads: sessions.get().threads.length,
        agent: getAgentState(submissions),
        workingSince: submissions.workingSince ?? undefined,
      };
    },
    connect: (page) => fileWatcher.addClient(page),
    disconnect: (page) => fileWatcher.removeClient(page),
    commentsText: () => commentsText(sessions.get()),
    close: async () => {
      stopWatchingWidgets();
      await fileWatcher.stop();
    },
  };
}
