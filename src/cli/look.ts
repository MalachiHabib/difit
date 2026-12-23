import { Command } from 'commander';

import { failCommand, reviewOption, reviewUrl } from './reviewClient.js';
import { detectStdinSource, fetchFromAgent, readStdin } from './utils.js';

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
        const response = await fetchFromAgent(
          reviewUrl(opts.review, `/api/looks/${encodeURIComponent(id)}/answer`),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: text }),
          },
        );
        if (!response.ok) {
          const { error } = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(error ?? `${response.status} ${response.statusText}`);
        }
        console.log('Answered. Wait for the reviewer with `reins comment wait`.');
      } catch (error) {
        failCommand(error);
      }
    });

  return look;
}
