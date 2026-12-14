import { Command } from 'commander';
import open from 'open';

import { startHub } from '../server/hub.js';

export function createHubCommand(): Command {
  return new Command('hub')
    .description('Open one window that shows every running review')
    .option('--port <port>', 'port for the hub', (value) => Number.parseInt(value, 10), 4960)
    .option('--host <host>', 'host address to bind', '127.0.0.1')
    .option('--no-open', 'do not open the browser')
    .action(async (options: { port: number; host: string; open: boolean }) => {
      const url = `http://${options.host === '0.0.0.0' ? 'localhost' : options.host}:${options.port}`;
      try {
        await startHub(options.port, options.host);
        console.log(`difit hub running on ${url}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
        console.log(`difit hub is already running on ${url}`);
      }
      if (options.open) await open(url);
    });
}
