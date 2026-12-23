import { Command } from 'commander';

import { closeReview, failCommand, reviewOption } from './reviewClient.js';

export function createStopCommand(): Command {
  return new Command('stop')
    .description('Close a review. Its comments stay saved for the next launch')
    .addOption(reviewOption())
    .action(async ({ review }: { review: string }) => {
      try {
        await closeReview(review);
        console.log(`Closed review ${review}.`);
      } catch (error) {
        failCommand(error);
      }
    });
}
