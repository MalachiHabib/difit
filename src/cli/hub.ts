import { spawn } from 'node:child_process';
import { homedir } from 'node:os';

import { Command } from 'commander';
import open from 'open';

import { startHub } from '../server/hub.js';

/** The server's port: `REINS_HUB_PORT`, else 4960. One server holds every review. */
export function hubPort(env: NodeJS.ProcessEnv = process.env): number {
  const port = Number.parseInt(env.REINS_HUB_PORT ?? '', 10);
  return Number.isInteger(port) && port > 0 ? port : 4960;
}

export const hubUrl = (): string => `http://127.0.0.1:${hubPort()}`;

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

const isHubUp = (url: string) => answers(`${url}/api/reviews`);

/** Starts the server in the background unless it is already up, and waits until it answers. */
export async function ensureHub(
  url = hubUrl(),
  port = hubPort(),
  host = '127.0.0.1',
): Promise<void> {
  if (await isHubUp(url)) return;
  const scriptPath = process.argv[1];
  if (!scriptPath) throw new Error('Unable to find the reins entrypoint');
  if (await answers(url)) {
    throw new Error(
      `Something else is using port ${port}, maybe an older reins hub. Stop it, or set REINS_HUB_PORT.`,
    );
  }
  spawn(
    process.execPath,
    [scriptPath, 'hub', '--no-open', '--port', String(port), '--host', host],
    // It outlives the worktree it was started from, so it can't sit in that folder.
    { detached: true, windowsHide: true, stdio: 'ignore', cwd: homedir() },
  ).unref();
  for (let attempt = 0; attempt < 100; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (await isHubUp(url)) return;
  }
  throw new Error(`reins did not start on ${url}`);
}

/** Closes every review and stops the server. Returns whether it was running. */
export async function stopHub(url = hubUrl()): Promise<boolean> {
  if (!(await isHubUp(url))) return false;
  const response = await fetch(`${url}/api/server`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Could not stop reins on ${url}`);
  return true;
}

export function createHubCommand(): Command {
  return new Command('hub')
    .description('Open the page that shows every open review')
    .option('--port <port>', 'port for the server (default: $REINS_HUB_PORT or 4960)', (value) =>
      Number.parseInt(value, 10),
    )
    .option('--host <host>', 'host address to bind', '127.0.0.1')
    .option('--no-open', 'do not open the browser')
    .option('--ensure', 'start the server in the background if it is not running, print its URL')
    .option('--stop', 'close every review and stop the server')
    .action(
      async (options: {
        port?: number;
        host: string;
        open: boolean;
        ensure?: boolean;
        stop?: boolean;
      }) => {
        const port = options.port ?? hubPort();
        const url = `http://${options.host === '0.0.0.0' ? '127.0.0.1' : options.host}:${port}`;
        if (options.stop) {
          console.log((await stopHub(url)) ? 'Stopped reins.' : 'reins is not running.');
          return;
        }
        if (options.ensure) {
          await ensureHub(url, port, options.host);
          console.log(url);
          return;
        }
        if (options.host !== '127.0.0.1' && options.host !== 'localhost') {
          console.warn(`⚠️  Anyone who can reach ${options.host}:${port} can read your reviews.`);
        }
        try {
          const server = await startHub(port, options.host);
          server.on('close', () => process.exit(0));
          console.log(`reins is running on ${url}`);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
          console.log(`reins is already running on ${url}`);
        }
        if (options.open) await open(url);
      },
    );
}
