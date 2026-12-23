#!/usr/bin/env node
import { spawn } from 'child_process';

import { getCompileCloseExitCode } from '../dev/dev-lifecycle.js';
import { createCliStdoutProxy } from '../dev/dev-stdout.js';

const rawArgs = process.argv.slice(2);
const cliArgs = [...rawArgs, '--no-open', '--keep-alive'];
// Its own port, so it never talks to the reins you have installed.
const port = process.env.REINS_HUB_PORT || '4970';
const serverUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, REINS_HUB_PORT: port };

// Wait for CLI server to be ready, then start Vite
let serverProcess = null;
let cliProcess = null;
let compileProcess = null;
let viteProcess = null;
let isShuttingDown = false;

const cliStdoutProxy = createCliStdoutProxy({
  onServerUrl: (reviewUrl) => {
    if (viteProcess) {
      return;
    }

    console.log('🚀 Starting Vite dev server...');
    viteProcess = spawn(
      'pnpm',
      ['exec', 'vite', '--open', new URL(reviewUrl).pathname, '--clearScreen=false'],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          VITE_REINS_API_URL: serverUrl,
        },
      },
    );
  },
  onOutput: (output) => {
    process.stdout.write(output);
  },
});

function startCliProcess() {
  cliProcess = spawn(process.execPath, ['dist/cli/index.js', ...cliArgs], {
    // Keep stdin attached so CLI can decide stdin mode by itself.
    stdio: ['inherit', 'pipe', 'inherit'],
    env,
  });

  cliProcess.stdout.on('data', (data) => {
    // Wait for CLI server before starting Vite to prevent proxy connection errors.
    // Suppress dev-only startup lines but continue mirroring shutdown output such as review comments.
    cliStdoutProxy.push(data.toString());
  });

  cliProcess.on('close', (code) => {
    cliStdoutProxy.flush();

    if (code !== 0 && code !== null && !isShuttingDown) {
      console.error(`CLI server exited with code ${code}`);
    }

    if (viteProcess && !viteProcess.killed) {
      viteProcess.kill('SIGINT');
    }
    serverProcess?.kill();

    process.exit(code || 0);
  });
}

async function startServerProcess() {
  serverProcess = spawn(process.execPath, ['dist/cli/index.js', 'hub', '--no-open'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env,
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    const isUp = await fetch(`${serverUrl}/api/reviews`).then(
      (response) => response.ok,
      () => false,
    );
    if (isUp) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`The dev server did not start on ${serverUrl}`);
}

function startCompileProcess() {
  compileProcess = spawn('pnpm', ['exec', 'tsc', '--project', 'tsconfig.cli.json'], {
    stdio: 'inherit',
  });

  compileProcess.on('close', (code) => {
    compileProcess = null;

    const exitCode = getCompileCloseExitCode(code, isShuttingDown);

    if (exitCode !== null) {
      process.exit(exitCode);
      return;
    }

    void startServerProcess().then(startCliProcess);
  });
}

function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  compileProcess?.kill(signal);
  cliProcess?.kill(signal);
  serverProcess?.kill(signal);
  viteProcess?.kill(signal);
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});

startCompileProcess();
