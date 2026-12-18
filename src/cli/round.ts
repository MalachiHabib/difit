import { Command } from 'commander';

import { fetchFromAgent } from './utils.js';

export function createRoundCommand(): Command {
  const round = new Command('round').description("Add to the review's current round");

  round
    .command('note')
    .description(
      'Sum up what you did since the latest send. Shows at the top of the round, marked as yours',
    )
    .argument('<body>', 'a few lines, in markdown')
    .requiredOption('--port <port>', 'port of the running difit server', parseInt)
    .action(async (body: string, opts: { port: number }) => {
      try {
        const response = await fetchFromAgent(`http://localhost:${opts.port}/api/rounds/note`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          round?: number;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? 'Failed to add the note');
        console.log(JSON.stringify({ success: true, round: result.round }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error(
          message.includes('fetch failed')
            ? `Error: Cannot connect to difit server on port ${opts.port}. Is the server running?`
            : `Error: ${message}`,
        );
        process.exit(1);
      }
    });

  return round;
}
