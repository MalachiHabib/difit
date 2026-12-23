import { createHash } from 'node:crypto';
import { basename, resolve } from 'node:path';

import express, { type Router } from 'express';

import { FileWatcherService } from '../git/file-watcher.js';
import { mainWorktreePath, tryGit } from '../git/git.js';
import { isWorkingTreeTarget, ReviewedDiff } from '../git/reviewedDiff.js';
import { AGENT_HEADER, getAgentState } from '../review/agentStatus.js';
import { parseComments } from '../review/commentInput.js';
import { Review } from '../review/review.js';
import { ReviewStore } from '../review/reviewStore.js';
import { RoundChanges } from '../review/roundChanges.js';
import { WidgetFiles } from '../review/widgetFiles.js';
import type { ReviewWidget } from '../types/diff.js';
import type { ReviewOptions, ReviewState, ReviewSummary } from '../types/reviews.js';
import { getDiffSelectionKey } from '../utils/diffSelection.js';

import { diffRoutes } from './routes/diff.js';
import { fileRoutes } from './routes/files.js';
import { reviewRoutes } from './routes/review.js';
import { settingsRoutes } from './routes/settings.js';

/** One open review: its API, and what the server needs to list it and end it. */
export type ServedReview = {
  /** The review's API, under `/api`. */
  router: Router;
  isEmpty: boolean;
  summary: () => Omit<ReviewSummary, 'id' | 'startedAt'>;
  state: () => ReviewState;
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
export async function openReview(options: ReviewOptions, hue: number): Promise<ServedReview> {
  const repoPath = resolve(options.repoPath ?? process.cwd());
  const diff = await ReviewedDiff.open(options, repoPath);
  const { isStdin, selection } = diff;
  const repositoryId = hashOf(repoPath);
  const sharedRepositoryId = isStdin ? repositoryId : hashOf(mainWorktreePath(repoPath));
  const repoName = isStdin ? undefined : basename(repoPath);
  const readBranch = () => (isStdin ? undefined : branchLabel(repoPath, selection.targetCommitish));

  const fileWatcher = new FileWatcherService();
  let codeVersion = 0;
  const onCodeChange = () => {
    codeVersion += 1;
  };
  const widgetFiles = new WidgetFiles(options.widgetFiles ?? []);
  const readWidgets = (): ReviewWidget[] => [...(options.widgets ?? []), ...widgetFiles.read()];

  const comments = parseComments(options.comments ?? []);
  const store = isStdin ? undefined : new ReviewStore(repoPath);
  const key = getDiffSelectionKey(diff.resolvedSelection(diff.initial));
  if (options.clearComments) store?.clear(key);
  const review = new Review({
    store,
    key,
    repoPath,
    isWorkingTree: !isStdin && isWorkingTreeTarget(selection.targetCommitish),
    readDiagrams: () =>
      readWidgets()
        .filter((widget) => widget.type === 'likec4' && widget.file)
        .map((widget) => ({ path: widget.file?.path ?? '', source: widget.source })),
  });
  review.add(comments);
  const changes = new RoundChanges({
    read: () => review.contents,
    store,
    repoPath,
    parser: diff.parser,
  });

  const router = express.Router();
  router.use(express.json());

  // Every CLI call an agent makes carries its name, so a comment or a commit proposal also shows
  // the agent is at work, and no call for a while means it has stopped. This has to come before
  // the routes, so it sees each call first.
  router.use((req, _res, next) => {
    const name = req.get(AGENT_HEADER);
    // Asking whether anything was sent is waiting, not work.
    if (name !== undefined && req.query.agent === undefined) review.agent.noteCall(name);
    next();
  });

  router.use(
    diffRoutes({
      diff,
      codeVersion: () => codeVersion,
      onLoad: (loaded) => review.moveTo(getDiffSelectionKey(diff.resolvedSelection(loaded))),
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
  router.use(reviewRoutes({ review, changes, diff }));
  router.use(
    settingsRoutes({
      widgetFiles,
      sharedRepositoryId,
      onNoiseChanged: () => review.touch(),
    }),
  );

  const stopWatchingWidgets = widgetFiles.watch(onCodeChange);

  if (options.diffMode) {
    try {
      await fileWatcher.start(options.diffMode, repoPath, () => {
        diff.invalidate();
        onCodeChange();
      });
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
      const submissions = review.submissions();
      return {
        repoName,
        branch,
        title: options.title,
        description: options.description,
        hue,
        threads: review.contents.comments.length,
        agent: getAgentState(submissions),
        workingSince: submissions.workingSince ?? undefined,
      };
    },
    state: () => ({ code: codeVersion, talk: review.version, agent: review.submissions() }),
    commentsText: () => review.commentsText(),
    close: async () => {
      stopWatchingWidgets();
      await fileWatcher.stop();
    },
  };
}
