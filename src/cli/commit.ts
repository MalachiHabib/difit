import { Command } from 'commander';

import {
  callReview,
  failCommand,
  jsonOption,
  type JsonOption,
  printResult,
  reviewOption,
} from './reviewClient.js';

export function createCommitCommand(): Command {
  const commit = new Command('commit').description(
    'Propose a commit message to the reviewer on an open review',
  );

  commit
    .command('propose')
    .description('Show a commit message to the reviewer for approval')
    .addOption(reviewOption())
    .requiredOption('--message <message>', 'the proposed commit message')
    .addOption(jsonOption())
    .action(async (opts: { review: string; message: string } & JsonOption) => {
      try {
        await callReview(opts.review, '/api/commit/proposal', 'POST', { message: opts.message });
        printResult(opts, 'Proposed. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error, opts);
      }
    });

  return commit;
}
