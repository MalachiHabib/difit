import { createInterface } from 'node:readline/promises';

import { Command } from 'commander';

import { deleteSavedReviews, findSavedReviews } from '../server/savedReviews.js';

import { stopHub } from './hub.js';
import { failCommand } from './reviewClient.js';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

async function isConfirmed(): Promise<boolean> {
  if (!process.stdin.isTTY) {
    throw new Error(
      'Nothing was deleted. Run it in a terminal, or add --yes to skip the question.',
    );
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question("\nDelete all of it? This can't be undone. (y/N): ");
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}

export function createCleanCommand(): Command {
  return new Command('clean')
    .description('Close every review and delete all saved comments and rounds, in every repo')
    .option('-y, --yes', 'delete without asking')
    .action(async ({ yes }: { yes?: boolean }) => {
      try {
        const saved = findSavedReviews(process.cwd());
        if (saved.length > 0) {
          console.log('Saved reviews:');
          for (const { gitDir, files, refs } of saved) {
            console.log(
              `  ${gitDir}: ${count(files.length, 'review')}, ${count(refs.length, 'code snapshot')}`,
            );
          }
        } else {
          console.log('No saved reviews found.');
        }
        console.log('Every open review closes too. Your settings and your code stay.');
        if (!yes && !(await isConfirmed())) {
          console.log('Nothing was deleted.');
          return;
        }
        // An open review would save its comments again.
        await stopHub();
        // Looks again: a review may have saved something since the question.
        deleteSavedReviews(findSavedReviews(process.cwd()));
        console.log('Done. Every review is closed and its comments are gone.');
      } catch (error) {
        failCommand(error);
      }
    });
}
