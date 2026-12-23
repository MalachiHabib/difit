import { Command } from 'commander';

import { failCommand, reviewOption, reviewUrl } from './reviewClient.js';
import { fetchFromAgent } from './utils.js';

export function createNoiseCommand(): Command {
  const noise = new Command('noise').description('Change what a running reins review hides');

  noise
    .command('hide')
    .description("Hide files matching globs in the review's repo")
    .argument('<globs...>', 'file globs, like "**/*.generated.ts"')
    .addOption(reviewOption())
    .action(async (globs: string[], opts: { review: string }) => {
      try {
        const response = await fetchFromAgent(reviewUrl(opts.review, '/api/noise/hidden-paths'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patterns: globs }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          patterns?: string[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? 'Failed to hide files');
        console.log(JSON.stringify({ success: true, hidden: result.patterns ?? [] }));
      } catch (error) {
        failCommand(error);
      }
    });

  return noise;
}
