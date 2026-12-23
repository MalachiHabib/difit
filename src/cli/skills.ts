import { lstatSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'fs';
import { homedir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

import { Command } from 'commander';

/** The skills folder shipped with reins. */
const SKILLS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../skills');

/** Where agent skills live by default: `$CLAUDE_CONFIG_DIR/skills`, else `~/.claude/skills`. */
export function defaultSkillsDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'skills');
}

/**
 * Links each bundled skill into the target folder, so they stay in step with reins. Replaces an
 * old link, and leaves a real folder alone. Returns one line per skill.
 */
export function installSkills(targetDir: string, sourceDir = SKILLS_DIR): string[] {
  mkdirSync(targetDir, { recursive: true });
  return readdirSync(sourceDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const target = join(targetDir, entry.name);
      const existing = lstatSync(target, { throwIfNoEntry: false });
      if (existing) {
        if (!existing.isSymbolicLink()) {
          return `skipped ${entry.name}: ${target} exists and is not a link; remove it first`;
        }
        rmSync(target);
      }
      symlinkSync(join(sourceDir, entry.name), target, 'dir');
      return `linked ${entry.name} -> ${target}`;
    });
}

export function createSkillsCommand(): Command {
  const skills = new Command('skills').description('Manage the agent skills that come with reins');
  skills
    .command('install')
    .description('Link the bundled skills into your agent skills folder')
    .option('--dir <dir>', 'skills folder (default: $CLAUDE_CONFIG_DIR/skills or ~/.claude/skills)')
    .action((opts: { dir?: string }) => {
      for (const line of installSkills(resolve(opts.dir ?? defaultSkillsDir()))) console.log(line);
    });
  return skills;
}
