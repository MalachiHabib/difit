import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { getUserConfigPath } from './user-config.js';

/** A running review, as the hub lists it. */
export type ReviewSession = {
  pid: number;
  port: number;
  url: string;
  repoName?: string;
  branch?: string;
  title?: string;
  description?: string;
  startedAt: string;
};

/** Gets the folder that holds one file per running review. */
export function getSessionsDir(): string {
  return join(dirname(getUserConfigPath()), 'sessions');
}

/** Records a running review so the hub can list it, and removes the record when the process exits. */
export function registerSession(session: ReviewSession): void {
  const dir = getSessionsDir();
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${session.pid}.json`);
  writeFileSync(file, JSON.stringify(session));
  process.on('exit', () => removeFile(file));
}

function removeFile(file: string): void {
  try {
    unlinkSync(file);
  } catch {
    // Already gone.
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Gets all running reviews, oldest first. Removes the records of reviews that have stopped. */
export function listSessions(): ReviewSession[] {
  const dir = getSessionsDir();
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }

  const sessions: ReviewSession[] = [];
  for (const name of names) {
    const file = join(dir, name);
    try {
      const session = JSON.parse(readFileSync(file, 'utf8')) as ReviewSession;
      if (isRunning(session.pid)) sessions.push(session);
      else removeFile(file);
    } catch {
      removeFile(file);
    }
  }
  return sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
