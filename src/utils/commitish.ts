export function validateCommitish(commitish: string): boolean {
  if (!commitish || typeof commitish !== 'string') {
    return false;
  }

  const trimmed = commitish.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (trimmed === '.' || trimmed === 'working' || trimmed === 'staged') {
    return true;
  }

  const baseCommitish = stripRevisionSuffix(trimmed);

  if (baseCommitish.length === 0) {
    return false;
  }

  return isValidCommitishBase(baseCommitish);
}

function isValidCommitishBase(baseCommitish: string): boolean {
  const validBasePatterns = [/^[a-f0-9]{4,40}$/i, /^HEAD$/, /^@$/];

  if (validBasePatterns.some((pattern) => pattern.test(baseCommitish))) {
    return true;
  }

  return isValidBranchName(baseCommitish);
}

function stripRevisionSuffix(commitish: string): string {
  let suffixStart = commitish.length;

  while (suffixStart > 0) {
    const current = commitish[suffixStart - 1];

    if (current === '^') {
      suffixStart--;
      continue;
    }

    if (current === '~') {
      suffixStart--;
      continue;
    }

    if (!isAsciiDigit(current)) {
      break;
    }

    let digitStart = suffixStart - 1;
    while (digitStart > 0 && isAsciiDigit(commitish[digitStart - 1])) {
      digitStart--;
    }

    const operator = commitish[digitStart - 1];
    if (operator !== '^' && operator !== '~') {
      break;
    }

    suffixStart = digitStart - 1;
  }

  return commitish.slice(0, suffixStart);
}

function isAsciiDigit(char: string): boolean {
  return char >= '0' && char <= '9';
}

function isValidBranchName(name: string): boolean {
  if (name.startsWith('-')) return false;
  if (name.endsWith('.')) return false;
  if (name.includes('..')) return false;
  if (name.includes('@{')) return false;
  if (name.includes('//')) return false;
  if (name.startsWith('/') || name.endsWith('/')) return false;
  if (name.endsWith('.lock')) return false;

  const forbiddenChars = /[~^:?*[\\\x00-\x20\x7F]/;
  if (forbiddenChars.test(name)) return false;

  const components = name.split('/');
  for (const component of components) {
    if (component === '') return false;
    if (component.startsWith('.')) return false;
    if (component.endsWith('.lock')) return false;
  }

  return true;
}

export function shortHash(hash: string): string {
  return hash.substring(0, 7);
}

export function validateDiffArguments(
  targetCommitish: string,
  baseCommitish?: string,
): { valid: boolean; error?: string } {
  if (!validateCommitish(targetCommitish)) {
    return { valid: false, error: 'Invalid target commit-ish format' };
  }

  if (baseCommitish !== undefined && !validateCommitish(baseCommitish)) {
    return { valid: false, error: 'Invalid base commit-ish format' };
  }

  const specialArgs = ['working', 'staged', '.'];
  if (baseCommitish && specialArgs.includes(baseCommitish)) {
    if (baseCommitish === 'staged' && targetCommitish === 'working') {
    } else {
      return {
        valid: false,
        error: `Special arguments (working, staged, .) are only allowed as target, not base. Got base: ${baseCommitish}`,
      };
    }
  }

  if (targetCommitish === baseCommitish) {
    return {
      valid: false,
      error: `Cannot compare ${targetCommitish} with itself`,
    };
  }

  if (targetCommitish === 'working' && baseCommitish && baseCommitish !== 'staged') {
    return {
      valid: false,
      error:
        '"working" shows unstaged changes and cannot be compared with another commit. Use "." instead to compare all uncommitted changes with a specific commit.',
    };
  }

  return { valid: true };
}
