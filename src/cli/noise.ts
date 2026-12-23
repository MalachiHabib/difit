import { Command } from 'commander';

import type { ReviewContents } from '../review/model.js';

import { failCommand, callReview, reviewOption } from './reviewClient.js';

export function createNoiseCommand(): Command {
  const noise = new Command('noise').description('Change what a running reins review hides');

  noise
    .command('hide')
    .description('Hide files matching globs in this review')
    .argument('<globs...>', 'file globs, like "**/*.generated.ts"')
    .addOption(reviewOption())
    .action(async (globs: string[], opts: { review: string }) => {
      try {
        const { hidden } = await callReview<ReviewContents>(opts.review, '/api/hidden', 'POST', {
          globs,
        });
        console.log(JSON.stringify({ success: true, hidden }));
      } catch (error) {
        failCommand(error);
      }
    });

  return noise;
}
