import { Command } from 'commander';

import {
  callReview,
  failCommand,
  jsonOption,
  type JsonOption,
  printResult,
  reviewOption,
} from './reviewClient.js';
import { detectStdinSource, readStdin } from './utils.js';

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
    .addOption(jsonOption())
    .action(async (id: string, body: string | undefined, opts: { review: string } & JsonOption) => {
      try {
        const text = body ?? (detectStdinSource() === 'tty' ? '' : await readStdin());
        await callReview(opts.review, `/api/looks/${encodeURIComponent(id)}/answer`, 'POST', {
          body: text,
        });
        printResult(opts, 'Answered. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error, opts);
      }
    });

  return look;
}
