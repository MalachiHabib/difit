import { mkdirSync, mkdtempSync, readlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import { defaultSkillsDir, installSkills } from './skills';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'reins-skills-'));
  const source = join(root, 'source');
  mkdirSync(join(source, 'steer-review'), { recursive: true });
  writeFileSync(join(source, 'steer-review', 'SKILL.md'), '# x');
  return { source, target: join(root, 'target') };
}

describe('installSkills', () => {
  it('links each skill, and replaces an old link', () => {
    const { source, target } = setup();
    installSkills(target, source);
    expect(installSkills(target, source)).toEqual([
      `linked steer-review -> ${join(target, 'steer-review')}`,
    ]);
    expect(readlinkSync(join(target, 'steer-review'))).toBe(join(source, 'steer-review'));
  });

  it('leaves a real folder alone', () => {
    const { source, target } = setup();
    mkdirSync(join(target, 'steer-review'), { recursive: true });
    expect(installSkills(target, source)[0]).toMatch(/^skipped steer-review/);
  });
});

describe('defaultSkillsDir', () => {
  it('uses CLAUDE_CONFIG_DIR when set', () => {
    expect(defaultSkillsDir({ CLAUDE_CONFIG_DIR: '/c' })).toBe('/c/skills');
  });
});
