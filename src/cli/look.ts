import { Command } from 'commander';

import { failCommand, callReview, reviewOption } from './reviewClient.js';
import { detectStdinSource, readStdin } from './utils.js';

/** Creates the `look` command, which an agent uses to answer the reviewer's design questions. */
export function createLookCommand(): Command {
  const look = new Command('look').description(
    'Answer design questions the reviewer asks while looking closer at code',
  );

  look
    .command('answer')
    .description('Answer a design question from `reins comment wait`, in markdown')
    .argument('<id>', 'the question id')
    .argument('[body]', 'the answer (default: stdin)')
    .addOption(reviewOption())
    .action(async (id: string, body: string | undefined, opts: { review: string }) => {
      try {
        const text = body ?? (detectStdinSource() === 'tty' ? '' : await readStdin());
        await callReview(opts.review, `/api/looks/${encodeURIComponent(id)}/answer`, 'POST', {
          body: text,
        });
        console.log('Answered. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error);
      }
    });

  return look;
}
