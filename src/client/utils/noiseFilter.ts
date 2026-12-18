import type { DiffChunk, DiffResponse } from '../../types/diff';

export type NoiseSettings = {
  hideImports: boolean;
  /** Glob patterns for files to hide, keyed by repository id. */
  hiddenPaths: Record<string, string[]>;
};

export type NoiseFilterResult = {
  diff: DiffResponse | null;
  hiddenFiles: number;
  hiddenHunks: number;
};

export const DEFAULT_NOISE_SETTINGS: NoiseSettings = { hideImports: false, hiddenPaths: {} };

const IMPORT_LINE_PATTERNS = [
  /^\s*import\b/,
  /^\s*package\s+[\w.]+;?\s*$/,
  /^\s*export\s+(\*|type\s*\{|\{)[^;]*\bfrom\s+['"]/,
  /^\s*from\s+[\w.]+\s+import\b/,
  /^\s*using\s+[\w.]+;\s*$/,
  /^\s*#include\b/,
  /^\s*\}\s*from\s+['"][^'"]+['"];?\s*$/,
];

// A name inside a multi-line import, which looks like an enum constant or argument on its own.
const IMPORTED_NAME_PATTERN = /^\s*(type\s+)?\w+(\s+as\s+\w+)?,\s*$/;

const isImportLine = (content: string) =>
  IMPORT_LINE_PATTERNS.some((pattern) => pattern.test(content));

/**
 * Checks whether every added or removed line in a hunk is an import, a package line or blank.
 * A bare `Name,` line counts only when the hunk also has an import line.
 * If it changes only blank lines, returns false.
 */
export function isImportOnlyHunk(chunk: DiffChunk): boolean {
  const changed = chunk.lines
    .filter((line) => line.type === 'add' || line.type === 'delete')
    .filter((line) => line.content.trim());
  const hasImport = chunk.lines.some((line) => isImportLine(line.content));
  return (
    changed.length > 0 &&
    hasImport &&
    changed.every((line) => isImportLine(line.content) || IMPORTED_NAME_PATTERN.test(line.content))
  );
}

/** Converts a glob to a regular expression. A pattern without a slash matches the file name in any folder. */
function globToRegExp(glob: string): RegExp {
  const pattern = glob.includes('/') ? glob.replace(/^\//, '') : `**/${glob}`;
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i] ?? '';
    if (pattern.startsWith('**/', i)) {
      source += '(?:.*/)?';
      i += 2;
    } else if (pattern.startsWith('**', i)) {
      source += '.*';
      i += 1;
    } else if (char === '*') {
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

/** Checks whether a file path matches any of the glob patterns. */
export function matchesAnyPattern(path: string, patterns: string[]): boolean {
  return patterns.some((pattern) => pattern.trim() && globToRegExp(pattern.trim()).test(path));
}

/** Removes hidden files and import-only hunks from a diff, and counts what it removed. If the diff is null, returns null. */
export function filterNoise(diff: DiffResponse | null, settings: NoiseSettings): NoiseFilterResult {
  if (!diff) return { diff, hiddenFiles: 0, hiddenHunks: 0 };

  const patterns = settings.hiddenPaths[diff.sharedRepositoryId ?? diff.repositoryId ?? ''] ?? [];
  if (!settings.hideImports && patterns.length === 0) {
    return { diff, hiddenFiles: 0, hiddenHunks: 0 };
  }

  let hiddenFiles = 0;
  let hiddenHunks = 0;
  const files = diff.files.flatMap((file) => {
    if (matchesAnyPattern(file.path, patterns)) {
      hiddenFiles++;
      return [];
    }
    if (!settings.hideImports) return [file];

    const chunks = file.chunks.filter((chunk) => !isImportOnlyHunk(chunk));
    if (chunks.length === file.chunks.length) return [file];
    if (chunks.length === 0) {
      hiddenFiles++;
      return [];
    }
    hiddenHunks += file.chunks.length - chunks.length;
    return [{ ...file, chunks }];
  });

  return { diff: { ...diff, files }, hiddenFiles, hiddenHunks };
}
