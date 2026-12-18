#!/usr/bin/env node

import { Command } from 'commander';
import { simpleGit, type SimpleGit } from 'simple-git';

import pkg from '../../package.json' with { type: 'json' };
import { basename } from 'node:path';

import { branchLabel, startServer } from '../server/server.js';
import { registerSession } from '../server/sessionRegistry.js';
import { type CommentImport, type DiffSelection, type ReviewWidget } from '../types/diff.js';
import { createDiffSelection } from '../utils/diffSelection.js';
import { parseWidgetOptions } from '../utils/widgets.js';
import { DiffMode } from '../types/watch.js';

import {
  shouldReadStdin,
  findUntrackedFiles,
  markFilesIntentToAdd,
  promptUser,
  parseCommentOptions,
  validateDiffArguments,
  getGitRoot,
  readStdin,
} from './utils.js';
import { createCommentCommand } from './comment.js';
import { createCommitCommand } from './commit.js';
import { getPrPatch, getPrCommentImports } from './github.js';
import { loadWidgetFiles } from '../server/widgetFiles.js';
import { createWidgetCommand } from './widget.js';
import { createHubCommand } from './hub.js';
import { createNoiseCommand } from './noise.js';
import { createSkillsCommand } from './skills.js';
import {
  BACKGROUND_CHILD_ENV,
  emitBackgroundHandshake,
  ignoreStdioErrorsForBackgroundDaemon,
  startBackgroundProcess,
} from './background.js';

type SpecialArg = 'working' | 'staged' | '.';

function isSpecialArg(arg: string): arg is SpecialArg {
  return arg === 'working' || arg === 'staged' || arg === '.';
}

function resolveDiffSelection(
  commitish: string,
  compareWith?: string,
  mergeBase?: boolean,
): DiffSelection {
  let baseCommitish: string;

  if (compareWith) {
    baseCommitish = compareWith;
  } else if (commitish === 'working') {
    baseCommitish = 'staged';
  } else if (isSpecialArg(commitish)) {
    baseCommitish = 'HEAD';
  } else {
    baseCommitish = commitish + '^';
  }

  return createDiffSelection(baseCommitish, commitish, mergeBase ? 'merge-base' : undefined);
}

function determineDiffMode(selection: DiffSelection, compareWith?: string): DiffMode {
  const { targetCommitish } = selection;

  // If comparing specific commits/branches (not involving HEAD), no watching needed
  // Exception: allow watching when targetCommitish is '.' even with compareWith
  if (compareWith && targetCommitish !== 'HEAD' && targetCommitish !== '.') {
    return DiffMode.SPECIFIC;
  }

  if (targetCommitish === 'working') {
    return DiffMode.WORKING;
  }

  if (targetCommitish === 'staged') {
    return DiffMode.STAGED;
  }

  if (targetCommitish === '.') {
    return DiffMode.DOT;
  }
  // Default mode: HEAD^ vs HEAD or HEAD vs other commits (watch for HEAD changes)
  return DiffMode.DEFAULT;
}

interface CliOptions {
  port?: number;
  host?: string;
  open: boolean;
  comment: string[];
  widget: string[];
  widgetFile: string[];
  pr?: string;
  clean?: boolean;
  includeUntracked?: boolean;
  keepAlive?: boolean;
  background?: boolean;
  context?: number;
  mergeBase?: boolean;
  title?: string;
  description?: string;
}

const program = new Command();

program
  .name('difit')
  .description('A lightweight Git diff viewer with GitHub-like interface')
  .version(pkg.version, '-v, --version', 'output the version number')
  .enablePositionalOptions()
  .addCommand(createCommentCommand())
  .addCommand(createCommitCommand())
  .addCommand(createWidgetCommand())
  .addCommand(createHubCommand())
  .addCommand(createNoiseCommand())
  .addCommand(createSkillsCommand())
  .argument(
    '[commit-ish]',
    'Git commit, tag, branch, HEAD~n reference, or "working"/"staged"/"."',
    'HEAD',
  )
  .argument(
    '[compare-with]',
    'Optional: Compare with this commit/branch (shows diff between commit-ish and compare-with)',
  )
  .option('--port <port>', 'preferred port (auto-assigned if occupied)', parseInt)
  .option('--host <host>', 'host address to bind', '')
  .option('--no-open', 'do not automatically open browser')
  .option(
    '--comment <json>',
    'inject initial review comments (repeatable, accepts a JSON object or array)',
    (value: string, previous: string[]) => [...previous, value],
    [],
  )
  .option(
    '--widget <json>',
    'attach a diagram to the review overview (repeatable, JSON {type, title?, source} or an array)',
    (value: string, previous: string[]) => [...previous, value],
    [],
  )
  .option(
    '--widget-file <path>',
    'attach diagrams from a file (repeatable, raw Mermaid .mmd/.mermaid, raw LikeC4 .c4/.likec4, a plan page .html, a markdown page .md, or widget JSON)',
    (value: string, previous: string[]) => [...previous, value],
    [],
  )
  .option('--pr <url>', 'GitHub PR URL to review (e.g., https://github.com/owner/repo/pull/123)')
  .option('--clean', 'start with a clean slate by clearing all existing comments')
  .option('--include-untracked', 'automatically include untracked files in diff')
  .option('--keep-alive', 'keep server running even after browser disconnects')
  .option('--background', 'keep the server running in the background and output JSON info')
  .option('--context <lines>', 'number of context lines shown around each change', parseInt)
  .option(
    '--merge-base',
    'resolve the base revision with git merge-base before diffing (Git revision mode only)',
  )
  .option('--title <title>', 'custom browser tab title for this review session')
  .option('--description <text>', 'a short summary of the change, shown in the banner at the top')
  .action(async (commitish: string, compareWith: string | undefined, options: CliOptions) => {
    try {
      const isBackgroundChild = process.env[BACKGROUND_CHILD_ENV] === '1';
      const backgroundMode = options.background || isBackgroundChild;
      let stdinDiff: string | undefined;
      let stdinReviewLabel = 'diff from stdin';
      let manualCommentImports: CommentImport[] = [];
      let commentImports: CommentImport[] = [];
      let widgets: ReviewWidget[] = [];

      if (
        options.context !== undefined &&
        (!Number.isInteger(options.context) || options.context < 0)
      ) {
        console.error('Error: --context must be a non-negative integer');
        process.exit(1);
      }

      if (options.background && !isBackgroundChild) {
        await startBackgroundProcess();
        return;
      }

      try {
        manualCommentImports = parseCommentOptions(options.comment);
        commentImports = manualCommentImports;
      } catch (error) {
        console.error(
          `Error: ${error instanceof Error ? error.message : 'Invalid --comment value'}`,
        );
        process.exit(1);
      }

      try {
        widgets = parseWidgetOptions(options.widget);
        // Read now so a bad file fails the launch; the server reads them again on each load.
        loadWidgetFiles(options.widgetFile);
      } catch (error) {
        console.error(
          `Error: ${error instanceof Error ? error.message : 'Invalid --widget value'}`,
        );
        process.exit(1);
      }

      if (backgroundMode) {
        options.keepAlive = true;
        options.open = false;
      }

      if (options.pr) {
        if (commitish !== 'HEAD' || compareWith) {
          console.error('Error: --pr option cannot be used with positional arguments');
          process.exit(1);
        }

        if (options.mergeBase) {
          console.error('Error: --merge-base option cannot be used with --pr');
          process.exit(1);
        }

        if (options.context !== undefined) {
          console.error('Error: --context option cannot be used with --pr');
          process.exit(1);
        }

        try {
          stdinDiff = getPrPatch(options.pr);
          stdinReviewLabel = options.pr;
        } catch (error) {
          console.error(
            `Error resolving PR: ${error instanceof Error ? error.message : 'Unknown error'}`,
          );
          process.exit(1);
        }

        try {
          const prCommentImports = await getPrCommentImports(options.pr);
          commentImports = [...prCommentImports, ...manualCommentImports];
        } catch (error) {
          console.warn(
            `Warning: Failed to load PR review comments: ${error instanceof Error ? error.message : 'Unknown error'}`,
          );
        }
      } else {
        // Check if we should read from stdin
        const readFromStdin = shouldReadStdin({
          commitish,
          hasPositionalArgs: program.args.length > 0,
          hasPrOption: false,
        });

        if (readFromStdin) {
          if (options.context !== undefined) {
            console.error('Error: --context option cannot be used with stdin diff');
            process.exit(1);
          }
          if (options.mergeBase) {
            console.error('Error: --merge-base option cannot be used with stdin diff');
            process.exit(1);
          }
          // Read unified diff from stdin
          stdinDiff = await readStdin();
          if (!stdinDiff.trim()) {
            console.error('Error: No diff content received from stdin');
            process.exit(1);
          }
        }
      }

      if (stdinDiff) {
        // Start server with stdin diff (including --pr patch)
        const { url, port, hue } = await startServer({
          stdinDiff,
          preferredPort: options.port,
          host: options.host,
          openBrowser: options.open,
          clearComments: options.clean,
          keepAlive: options.keepAlive,
          title: options.title,
          description: options.description,
          ...(commentImports.length > 0 ? { commentImports } : {}),
          ...(widgets.length > 0 ? { widgets } : {}),
          ...(options.widgetFile.length > 0 ? { widgetFiles: options.widgetFile } : {}),
        });
        registerSession({
          pid: process.pid,
          port,
          url,
          title: options.title,
          description: options.description,
          hue,
          startedAt: new Date().toISOString(),
        });

        if (backgroundMode) {
          emitBackgroundHandshake({ port, url, pid: process.pid });
          if (isBackgroundChild) {
            ignoreStdioErrorsForBackgroundDaemon();
          }
          return;
        }

        console.log(`\n🚀 difit server started on ${url}`);
        console.log(`📋 Reviewing: ${stdinReviewLabel}`);
        if (options.keepAlive) {
          console.log('🔒 Keep-alive mode: server will stay running after browser disconnects');
        }
        console.log('\nPress Ctrl+C to stop the server');
        return;
      }

      // Detect git root
      let repoPath: string | undefined;
      try {
        repoPath = getGitRoot();
      } catch {
        // If not in a git repository, fall back to process.cwd()
        repoPath = undefined;
      }

      const selection = resolveDiffSelection(commitish, compareWith, options.mergeBase);

      if (options.mergeBase && isSpecialArg(selection.baseCommitish)) {
        console.error(
          `Error: --merge-base requires a commit-ish base, but resolved base was "${selection.baseCommitish}"`,
        );
        process.exit(1);
      }

      if (selection.targetCommitish === 'working' || selection.targetCommitish === '.') {
        const git = simpleGit(repoPath);
        if (isBackgroundChild && !options.includeUntracked) {
          // Skip interactive prompts in detached background mode.
        } else {
          await handleUntrackedFiles(git, options.includeUntracked);
        }
      }

      const validation = validateDiffArguments(selection.targetCommitish, compareWith);
      if (!validation.valid) {
        console.error(`Error: ${validation.error}`);
        process.exit(1);
      }

      const { url, port, isEmpty, hue } = await startServer({
        selection,
        preferredPort: options.port,
        host: options.host,
        openBrowser: options.open,
        clearComments: options.clean,
        keepAlive: options.keepAlive,
        contextLines: options.context,
        diffMode: determineDiffMode(selection, compareWith),
        repoPath,
        title: options.title,
        description: options.description,
        ...(commentImports.length > 0 ? { commentImports } : {}),
        ...(widgets.length > 0 ? { widgets } : {}),
        ...(options.widgetFile.length > 0 ? { widgetFiles: options.widgetFile } : {}),
      });
      registerSession({
        pid: process.pid,
        port,
        url,
        repoName: basename(repoPath ?? process.cwd()),
        branch: branchLabel(repoPath ?? process.cwd(), selection.targetCommitish),
        title: options.title,
        description: options.description,
        hue,
        startedAt: new Date().toISOString(),
      });

      if (backgroundMode) {
        emitBackgroundHandshake({ port, url, pid: process.pid });
        if (isBackgroundChild) {
          ignoreStdioErrorsForBackgroundDaemon();
        }
        return;
      }

      console.log(`\n🚀 difit server started on ${url}`);
      console.log(`📋 Reviewing: ${selection.targetCommitish}`);

      if (options.keepAlive) {
        console.log('🔒 Keep-alive mode: server will stay running after browser disconnects');
      }

      if (options.clean) {
        console.log('🧹 Starting with a clean slate - all existing comments will be cleared');
      }

      if (isEmpty) {
        console.log(
          '\n! \x1b[33mNo differences found. Browser will not open automatically.\x1b[0m',
        );
        console.log(`   Server is running at ${url} if you want to check manually.\n`);
      } else if (options.open) {
        console.log('🌐 Opening browser...\n');
      } else {
        console.log('💡 Use --open to automatically open browser\n');
      }

      process.on('SIGINT', async () => {
        console.log('\n👋 Shutting down difit server...');

        // Try to fetch comments before shutting down
        try {
          const response = await fetch(`http://localhost:${port}/api/comments-output`);
          if (response.ok) {
            const data = await response.text();
            if (data.trim()) {
              console.log(data);
            }
          }
        } catch {
          // Silently ignore fetch errors during shutdown
        }

        process.exit(0);
      });
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

void program.parseAsync();

async function handleUntrackedFiles(git: SimpleGit, addAutomatically?: boolean): Promise<void> {
  const files = await findUntrackedFiles(git);
  if (files.length === 0) {
    return;
  }

  const shouldAdd = addAutomatically || (await promptUserToIncludeUntracked(files));

  if (shouldAdd) {
    await markFilesIntentToAdd(git, files);
    console.log('✅ Files added with --intent-to-add');
    const filesAsArgs = files.join(' ');
    console.log(`   💡 To undo this, run \`git reset -- ${filesAsArgs}\``);
  } else {
    console.log('i Untracked files will not be shown in diff');
  }
}

async function promptUserToIncludeUntracked(files: string[]): Promise<boolean> {
  console.log(`\n📝 Found ${files.length} untracked file(s):`);
  for (const file of files) {
    console.log(`    - ${file}`);
  }

  return await promptUser(
    '\n❓ Would you like to include these untracked files in the diff review? (Y/n): ',
  );
}
