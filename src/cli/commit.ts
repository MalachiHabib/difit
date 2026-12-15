import { Command } from 'commander';

import { fetchFromAgent } from './utils.js';

/** Creates the `commit` command, which an agent uses to propose a commit message to the reviewer. */
export function createCommitCommand(): Command {
  const commit = new Command('commit').description(
    'Propose a commit message to the reviewer on a running difit server',
  );

  commit
    .command('propose')
    .description('Show a commit message to the reviewer for approval')
    .requiredOption('--port <port>', 'port of the running difit server', parseInt)
    .requiredOption('--message <message>', 'the proposed commit message')
    .action(async (opts: { port: number; message: string }) => {
      try {
        const response = await fetchFromAgent(`http://localhost:${opts.port}/api/commit/proposal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: opts.message }),
        });
        if (!response.ok) {
          const { error } = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(error ?? `${response.status} ${response.statusText}`);
        }
        console.log('Proposed. Wait for the reviewer with `difit comment wait`.');
      } catch (error) {
        const reason =
          error instanceof TypeError && error.message.includes('fetch failed')
            ? `Cannot connect to difit server on port ${opts.port}. Is the server running?`
            : error instanceof Error
              ? error.message
              : 'Unknown error';
        console.error(`Error: ${reason}`);
        process.exit(1);
      }
    });

  return commit;
}
