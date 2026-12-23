import { Command } from 'commander';

import { failCommand, reviewOption, reviewUrl } from './reviewClient.js';
import { fetchFromAgent } from './utils.js';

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
        const response = await fetchFromAgent(reviewUrl(opts.review, '/api/commit/proposal'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: opts.message }),
        });
        if (!response.ok) {
          const { error } = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(error ?? `${response.status} ${response.statusText}`);
        }
        console.log('Proposed. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error);
      }
    });

  return commit;
}
