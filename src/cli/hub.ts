import { spawn } from 'child_process';

import { Command } from 'commander';
import open from 'open';

import { startHub } from '../server/hub.js';

/** The hub's port: `DIFIT_HUB_PORT`, else 4960. One hub shows every review. */
export function hubPort(env: NodeJS.ProcessEnv = process.env): number {
  const port = Number.parseInt(env.DIFIT_HUB_PORT ?? '', 10);
  return Number.isInteger(port) && port > 0 ? port : 4960;
}

/** Gets the hub link that opens on the given review. */
export function hubReviewUrl(reviewUrl: string, port = hubPort()): string {
  return `http://127.0.0.1:${port}/#${encodeURIComponent(reviewUrl)}`;
}

async function isHubUp(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/api/sessions`)).ok;
  } catch {
    return false;
  }
}

/** Starts the hub in the background unless it is already up, and waits until it answers. */
async function ensureHub(url: string, port: number, host: string): Promise<void> {
  if (await isHubUp(url)) return;
  const scriptPath = process.argv[1];
  if (!scriptPath) throw new Error('Unable to find the difit entrypoint');
  spawn(
    process.execPath,
    [scriptPath, 'hub', '--no-open', '--port', String(port), '--host', host],
    {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    },
  ).unref();
  for (let attempt = 0; attempt < 50; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (await isHubUp(url)) return;
  }
  throw new Error(`difit hub did not start on ${url}`);
}

export function createHubCommand(): Command {
  return new Command('hub')
    .description('Open one window that shows every running review')
    .option('--port <port>', 'port for the hub (default: $DIFIT_HUB_PORT or 4960)', (value) =>
      Number.parseInt(value, 10),
    )
    .option('--host <host>', 'host address to bind', '127.0.0.1')
    .option('--no-open', 'do not open the browser')
    .option('--ensure', 'start the hub in the background if it is not running, then print its URL')
    .action(async (options: { port?: number; host: string; open: boolean; ensure?: boolean }) => {
      const port = options.port ?? hubPort();
      const url = `http://${options.host === '0.0.0.0' ? '127.0.0.1' : options.host}:${port}`;
      if (options.ensure) {
        await ensureHub(url, port, options.host);
        console.log(url);
        return;
      }
      try {
        await startHub(port, options.host);
        console.log(`difit hub running on ${url}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
        console.log(`difit hub is already running on ${url}`);
      }
      if (options.open) await open(url);
    });
}
