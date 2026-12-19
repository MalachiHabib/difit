import { Command } from 'commander';

import { detectStdinSource, fetchFromAgent, readStdin } from './utils.js';

/** Creates the `look` command, which an agent uses to answer the reviewer's design questions. */
export function createLookCommand(): Command {
  const look = new Command('look').description(
    'Answer design questions the reviewer asks while looking closer at code',
  );

  look
    .command('answer')
    .description('Answer a design question from `difit comment wait`, in markdown')
    .argument('<id>', 'the question id')
    .argument('[body]', 'the answer (default: stdin)')
    .requiredOption('--port <port>', 'port of the running difit server', parseInt)
    .action(async (id: string, body: string | undefined, opts: { port: number }) => {
      try {
        const text = body ?? (detectStdinSource() === 'tty' ? '' : await readStdin());
        const response = await fetchFromAgent(
          `http://localhost:${opts.port}/api/looks/${encodeURIComponent(id)}/answer`,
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
        console.log('Answered. Wait for the reviewer with `difit comment wait`.');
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

  return look;
}
