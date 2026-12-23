import { Command } from 'commander';

import { failCommand, postToReview, reviewOption } from './reviewClient.js';

export function createNoiseCommand(): Command {
  const noise = new Command('noise').description('Change what a running reins review hides');

  noise
    .command('hide')
    .description("Hide files matching globs in the review's repo")
    .argument('<globs...>', 'file globs, like "**/*.generated.ts"')
    .addOption(reviewOption())
    .action(async (globs: string[], opts: { review: string }) => {
      try {
        const { patterns = [] } = await postToReview<{ patterns?: string[] }>(
          opts.review,
          '/api/noise/hidden-paths',
          { patterns: globs },
          'Failed to hide files',
        );
        console.log(JSON.stringify({ success: true, hidden: patterns }));
      } catch (error) {
        failCommand(error);
      }
    });

  return noise;
}
