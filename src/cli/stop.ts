import { Command } from 'commander';

import {
  closeReview,
  failCommand,
  jsonOption,
  type JsonOption,
  printResult,
  reviewOption,
} from './reviewClient.js';

export function createStopCommand(): Command {
  return new Command('stop')
    .description('Close a review. Its comments stay saved for the next launch')
    .addOption(reviewOption())
    .addOption(jsonOption())
    .action(async ({ review, ...output }: { review: string } & JsonOption) => {
      try {
        await closeReview(review);
        printResult(output, `Closed review ${review}.`, { closed: review });
      } catch (error) {
        failCommand(error, output);
      }
    });
}
