#!/usr/bin/env node

import { Command } from 'commander';
import { simpleGit, type SimpleGit } from 'simple-git';

import pkg from '../../package.json' with { type: 'json' };
import { resolve } from 'node:path';

import open from 'open';

import type { CodeView, CommentImport, ReviewWidget } from '../types/diff.js';
import type { ReviewOptions } from '../types/reviews.js';
import { parseCodeView } from '../utils/codeView.js';
import { validateDiffArguments } from '../utils/commitish.js';
import { parseWidgetOptions } from '../utils/widgets.js';

import {
  shouldReadStdin,
  findUntrackedFiles,
  markFilesIntentToAdd,
  promptUser,
  parseCommentOptions,
  getGitRoot,
  readStdin,
} from './utils.js';
import { createCommentCommand } from './comment.js';
import { createCommitCommand } from './commit.js';
import { createLookCommand } from './look.js';
import { loadWidgetFiles } from '../server/widgetFiles.js';
import { createWidgetCommand } from './widget.js';
import { createCleanCommand } from './clean.js';
import { createHubCommand } from './hub.js';
import { createNoiseCommand } from './noise.js';
import { attachTerminal, closeReview, openReview, reviewUrl } from './reviewClient.js';
import { determineDiffMode, isSpecialArg, resolveDiffSelection } from './selection.js';
import { createStopCommand } from './stop.js';

interface CliOptions {
  open: boolean;
  comment: string[];
  widget: string[];
  widgetFile: string[];
  clean?: boolean;
  includeUntracked?: boolean;
  keepAlive?: boolean;
  background?: boolean;
  context?: number;
  mergeBase?: boolean;
  title?: string;
  description?: string;
  view?: string;
}

const program = new Command();

program
  .name('reins')
  .description(pkg.description)
  .version(pkg.version, '-v, --version', 'output the version number')
  .enablePositionalOptions()
  .addCommand(createCommentCommand())
  .addCommand(createCommitCommand())
  .addCommand(createLookCommand())
  .addCommand(createWidgetCommand())
  .addCommand(createHubCommand())
  .addCommand(createNoiseCommand())
  .addCommand(createStopCommand())
  .addCommand(createCleanCommand())
  .argument(
    '[commit-ish]',
    'Git commit, tag, branch, HEAD~n reference, or "working"/"staged"/"."',
    'HEAD',
  )
  .argument(
    '[compare-with]',
    'Optional: Compare with this commit/branch (shows diff between commit-ish and compare-with)',
  )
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
  .option('--clean', 'start with a clean slate by clearing all existing comments')
  .option('--include-untracked', 'automatically include untracked files in diff')
  .option('--keep-alive', 'keep the review open after you close its page')
  .option('--background', 'open the review, print its id and link as JSON, and return')
  .option('--context <lines>', 'number of context lines shown around each change', parseInt)
  .option(
    '--merge-base',
    'resolve the base revision with git merge-base before diffing (Git revision mode only)',
  )
  .option(
    '--view <view>',
    'open every file as "diff" (its changes) or "file" (the whole file, comments on any line)',
  )
  .option('--title <title>', 'custom browser tab title for this review session')
  .option('--description <text>', 'a short summary of the change, shown in the banner at the top')
  .action(async (commitish: string, compareWith: string | undefined, options: CliOptions) => {
    try {
      let stdinDiff: string | undefined;
      let commentImports: CommentImport[] = [];
      let widgets: ReviewWidget[] = [];

      if (
        options.context !== undefined &&
        (!Number.isInteger(options.context) || options.context < 0)
      ) {
        console.error('Error: --context must be a non-negative integer');
        process.exit(1);
      }

      let view: CodeView | undefined;
      if (options.view !== undefined) {
        try {
          view = parseCodeView(options.view);
        } catch (error) {
          console.error(
            `Error: ${error instanceof Error ? error.message : 'Invalid --view value'}`,
          );
          process.exit(1);
        }
      }

      try {
        commentImports = parseCommentOptions(options.comment);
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

      // Check if we should read from stdin
      const readFromStdin = shouldReadStdin({
        commitish,
        hasPositionalArgs: program.args.length > 0,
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
        if (view === 'file') {
          console.error('Error: --view file cannot be used with stdin diff (there are no files)');
          process.exit(1);
        }
        // Read unified diff from stdin
        stdinDiff = await readStdin();
        if (!stdinDiff.trim()) {
          console.error('Error: No diff content received from stdin');
          process.exit(1);
        }
      }

      const shared: ReviewOptions = {
        clearComments: options.clean,
        title: options.title,
        description: options.description,
        commentImports,
        widgets,
        widgetFiles: options.widgetFile.map((file) => resolve(file)),
        endsWithPage: !options.keepAlive && !options.background,
      };

      if (stdinDiff) {
        await launch({ ...shared, stdinDiff }, 'diff from stdin', options);
        return;
      }

      // Detect git root
      let repoPath = process.cwd();
      try {
        repoPath = getGitRoot();
      } catch {
        // Not in a git repository, so the review fails with git's own reason.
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
        // Nobody is there to answer a prompt in the background.
        if (!options.background || options.includeUntracked) {
          await handleUntrackedFiles(git, options.includeUntracked);
        }
      }

      const validation = validateDiffArguments(selection.targetCommitish, compareWith);
      if (!validation.valid) {
        console.error(`Error: ${validation.error}`);
        process.exit(1);
      }

      await launch(
        {
          ...shared,
          selection,
          contextLines: options.context,
          diffMode: determineDiffMode(selection, compareWith),
          repoPath,
          view,
        },
        selection.targetCommitish,
        options,
      );
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

void program.parseAsync();

/** Opens the review, then stays until it ends, unless it runs in the background. */
async function launch(review: ReviewOptions, label: string, options: CliOptions): Promise<void> {
  const { id, isEmpty } = await openReview(review);
  const url = reviewUrl(id);

  if (options.background) {
    console.log(JSON.stringify({ review: id, url }));
    return;
  }

  console.log(`\n🚀 Review open on ${url}`);
  console.log(`📋 Reviewing: ${label}`);
  if (options.keepAlive) console.log('🔒 It stays open after you close its page');
  if (options.clean) console.log('🧹 Starting with a clean slate: its saved comments are cleared');

  if (isEmpty) {
    console.log('\n! \x1b[33mNo differences found, so the browser stays closed.\x1b[0m');
  } else if (options.open) {
    await open(url).catch(() => console.warn('Failed to open the browser'));
  }
  console.log('\nPress Ctrl+C to close the review');

  // Closing it here still prints the comments.
  process.once('SIGINT', () => void closeReview(id).catch(() => process.exit(1)));
  const comments = await attachTerminal(id);
  if (comments.trim()) console.log(comments);
}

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
