import { Command } from 'commander';

import { fetchFromAgent } from './utils.js';

export function createNoiseCommand(): Command {
  const noise = new Command('noise').description('Change what a running difit review hides');

  noise
    .command('hide')
    .description("Hide files matching globs in the review's repo")
    .argument('<globs...>', 'file globs, like "**/*.generated.ts"')
    .requiredOption('--port <port>', 'port of the running difit server', parseInt)
    .action(async (globs: string[], opts: { port: number }) => {
      try {
        const response = await fetchFromAgent(
          `http://localhost:${opts.port}/api/noise/hidden-paths`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ patterns: globs }),
          },
        );
        const result = (await response.json().catch(() => ({}))) as {
          patterns?: string[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? 'Failed to hide files');
        console.log(JSON.stringify({ success: true, hidden: result.patterns ?? [] }));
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

  return noise;
}
