import { Command } from 'commander';

import { failCommand, callReview, reviewOption } from './reviewClient.js';

/** Creates the `commit` command, which an agent uses to propose a commit message to the reviewer. */
export function createCommitCommand(): Command {
  const commit = new Command('commit').description(
    'Propose a commit message to the reviewer on an open review',
  );

  commit
    .command('propose')
    .description('Show a commit message to the reviewer for approval')
    .addOption(reviewOption())
    .requiredOption('--message <message>', 'the proposed commit message')
    .action(async (opts: { review: string; message: string }) => {
      try {
        await callReview(opts.review, '/api/commit/proposal', 'POST', { message: opts.message });
        console.log('Proposed. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error);
      }
    });

  return commit;
}
