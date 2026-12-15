import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getSessionsDir,
  listSessions,
  pickSessionHue,
  registerSession,
  type ReviewSession,
} from './sessionRegistry';

const session = (pid: number, startedAt: string): ReviewSession => ({
  pid,
  port: 4966,
  url: 'http://localhost:4966',
  branch: 'feat/x',
  startedAt,
});

describe('sessionRegistry', () => {
  let configDir: string;
  const originalConfigDir = process.env.DIFIT_CONFIG_DIR;

  beforeEach(() => {
    configDir = mkdtempSync(join(tmpdir(), 'difit-sessions-'));
    process.env.DIFIT_CONFIG_DIR = configDir;
  });

  afterEach(() => {
    if (originalConfigDir === undefined) delete process.env.DIFIT_CONFIG_DIR;
    else process.env.DIFIT_CONFIG_DIR = originalConfigDir;
    rmSync(configDir, { recursive: true, force: true });
  });

  it('lists a registered review that is still running', () => {
    registerSession(session(process.pid, '2026-12-15T01:00:00.000Z'));

    expect(listSessions()).toEqual([session(process.pid, '2026-12-15T01:00:00.000Z')]);
  });

  it('drops and deletes the record of a review that has stopped', () => {
    const stale = join(getSessionsDir(), '999999.json');
    registerSession(session(process.pid, '2026-12-15T01:00:00.000Z'));
    writeFileSync(stale, JSON.stringify(session(999999, '2026-12-15T00:00:00.000Z')));

    expect(listSessions().map((s) => s.pid)).toEqual([process.pid]);
    expect(existsSync(stale)).toBe(false);
  });

  it('gives each running review a colour no other running review has', () => {
    expect(pickSessionHue()).toBe(215);

    registerSession({ ...session(process.pid, '2026-12-15T01:00:00.000Z'), hue: 215 });
    expect(pickSessionHue()).toBe(28);

    registerSession({ ...session(process.ppid, '2026-12-15T02:00:00.000Z'), hue: 28 });
    expect(pickSessionHue()).toBe(140);
  });

  it('lists nothing when no review has run', () => {
    expect(listSessions()).toEqual([]);
  });
});
