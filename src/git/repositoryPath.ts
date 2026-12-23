import { isAbsolute, resolve, sep } from 'node:path';

type RepositoryPath =
  | { ok: true; path: string }
  | { ok: false; error: 'Invalid file path' | 'File path outside repository' };

/** Checks a file path from a request stays inside the repository, and writes it with forward slashes. */
export function repositoryRelativePath(repoPath: string, filepath: unknown): RepositoryPath {
  if (typeof filepath !== 'string' || filepath.length === 0) {
    return { ok: false, error: 'Invalid file path' };
  }

  const path = filepath.replace(/\\/g, '/');
  if (isAbsolute(filepath) || path.startsWith('/') || path.split('/').includes('..')) {
    return { ok: false, error: 'File path outside repository' };
  }

  const repository = resolve(repoPath);
  const resolved = resolve(repository, path);
  if (resolved !== repository && !resolved.startsWith(`${repository}${sep}`)) {
    return { ok: false, error: 'File path outside repository' };
  }

  return { ok: true, path };
}
