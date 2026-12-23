import { execSync } from 'child_process';
import { fstatSync, type Stats } from 'node:fs';
import { createInterface } from 'node:readline/promises';

import type { SimpleGit } from 'simple-git';

import type { CommentImport } from '../types/diff.js';
import { agentHeaders } from '../utils/agentStatus.js';
import { parseCommentImportValue } from '../utils/commentImports.js';

type StdinStat = Pick<Stats, 'isFIFO' | 'isFile' | 'isSocket'>;

type StdinSource = 'pipe' | 'file' | 'socket' | 'tty';

export function detectStdinSource(stdinStat: StdinStat = fstatSync(0)): StdinSource {
  if (stdinStat.isFIFO()) {
    return 'pipe';
  }

  if (stdinStat.isFile()) {
    return 'file';
  }

  if (stdinStat.isSocket()) {
    return 'socket';
  }

  return 'tty';
}

interface ShouldReadStdinOptions {
  commitish: string;
  hasPositionalArgs: boolean;
  stdinSource?: StdinSource;
}

export function shouldReadStdin(options: ShouldReadStdinOptions): boolean {
  if (options.commitish === '-') {
    return true;
  }

  if (options.hasPositionalArgs) {
    return false;
  }

  const stdinSource = options.stdinSource ?? detectStdinSource();
  return stdinSource === 'pipe' || stdinSource === 'file' || stdinSource === 'socket';
}

export function getGitRoot(): string {
  try {
    const result = execSync('git rev-parse --show-toplevel', {
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
    });
    return result.trim();
  } catch {
    throw new Error('Not a git repository (or any of the parent directories)');
  }
}

export function parseCommentOptions(commentValues: string[]): CommentImport[] {
  return commentValues.flatMap((value) => parseCommentImportValue(value));
}

export async function findUntrackedFiles(git: SimpleGit): Promise<string[]> {
  const status = await git.status();
  return status.not_added;
}

// Add files with --intent-to-add to make them visible in `git diff` without staging content
export async function markFilesIntentToAdd(git: SimpleGit, files: string[]): Promise<void> {
  await git.add(['--intent-to-add', ...files]);
}

export async function promptUser(message: string): Promise<boolean> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const answer = await rl.question(message);
  rl.close();

  // Empty string (Enter) or 'y', 'yes' return true
  const trimmed = answer.trim().toLowerCase();
  return trimmed === '' || ['y', 'yes'].includes(trimmed);
}

export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Calls a reins server as an agent. When this process runs inside an agent, the call carries its
 * name so the review can tell the agent is at work.
 */
export function fetchFromAgent(url: string, init: RequestInit = {}): Promise<Response> {
  const agent = agentHeaders();
  if (Object.keys(agent).length === 0) {
    return Object.keys(init).length === 0 ? fetch(url) : fetch(url, init);
  }
  return fetch(url, {
    ...init,
    headers: { ...agent, ...(init.headers as Record<string, string>) },
  });
}
