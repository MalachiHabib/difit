import {
  type BaseMode,
  type DiffCommentThread,
  type ViewedFileRecord,
  type DiffContextStorage,
  type ViewedHashIndex,
  type ViewedHashIndexEntry,
} from '../../types/diff';
import { normalizeBaseMode } from '../../utils/diffSelection';

const STORAGE_KEY_PREFIX = 'reins-storage-v1';
const VIEWED_INDEX_PREFIX = 'reins-viewed-index-v1';
const DEFAULT_REPO_ID = '__default__';
const MAX_VIEWED_INDEX_ENTRIES = 5000;
export const VIEWED_HASH_VERSION = 1;

function compositeKey(filePath: string, diffContentHash: string): string {
  return `${filePath} ${diffContentHash}`;
}

export class StorageService {
  /**
   * Generate a filesystem-safe storage key from commitish references
   */
  private generateStorageKey(
    baseCommitish: string,
    targetCommitish: string,
    baseMode?: BaseMode,
  ): string {
    const encode = (str: string) =>
      str.replace(/[^a-zA-Z0-9-_]/g, (char) => {
        return `_${char.charCodeAt(0).toString(16)}_`;
      });

    const baseKey = `${encode(baseCommitish)}-${encode(targetCommitish)}`;

    if (normalizeBaseMode(baseMode) === 'merge-base') {
      return `${baseKey}-merge-base`;
    }

    return baseKey;
  }

  private getFullStorageKey(repositoryId: string | undefined, key: string): string {
    if (repositoryId) {
      return `${STORAGE_KEY_PREFIX}/${repositoryId}/${key}`;
    }
    return `${STORAGE_KEY_PREFIX}/${key}`;
  }

  /**
   * Normalize dynamic references like HEAD, branch names, etc.
   */
  private normalizeCommitish(commitish: string, currentCommitHash?: string): string {
    // Handle working directory and staged cases
    if (commitish === '.' || commitish === 'working') {
      return 'WORKING';
    }
    if (commitish === 'staged') {
      return 'STAGED';
    }

    // Handle HEAD reference (including @ symbol which is git shorthand for HEAD)
    if ((commitish === 'HEAD' || commitish === '@') && currentCommitHash) {
      return currentCommitHash;
    }

    // IMPORTANT: For commitish like @^, @~1, etc., we cannot normalize without commit hash
    // These will use the literal string as key, which may cause collision across different commits
    // Warn if this looks like a symbolic reference that couldn't be resolved
    if (
      commitish.startsWith('@') ||
      commitish.includes('^') ||
      commitish.includes('~') ||
      commitish.includes('HEAD')
    ) {
      console.warn(
        `[StorageService] Cannot normalize symbolic ref '${commitish}' - may cause key collision. ` +
          `currentCommitHash=${currentCommitHash}`,
      );
    }

    // Return as-is (likely a commit hash or unresolved symbolic ref)
    return commitish;
  }

  /**
   * Get the full localStorage key for a diff context
   */
  private getStorageKey(
    baseCommitish: string,
    targetCommitish: string,
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): string {
    const normalizedBase = this.normalizeStorageBase(
      baseCommitish,
      targetCommitish,
      currentCommitHash,
    );
    const normalizedTarget = this.normalizeStorageTarget(targetCommitish, currentCommitHash);

    const key = this.generateStorageKey(normalizedBase, normalizedTarget, baseMode);
    return this.getFullStorageKey(repositoryId, key);
  }

  /**
   * Get diff context data from localStorage
   */
  getDiffContextData(
    baseCommitish: string,
    targetCommitish: string,
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): DiffContextStorage | null {
    try {
      const key = this.getStorageKey(
        baseCommitish,
        targetCommitish,
        currentCommitHash,
        repositoryId,
        baseMode,
      );
      const data = localStorage.getItem(key);

      if (!data) return null;

      const parsed = JSON.parse(data) as DiffContextStorage;
      if (parsed.version === 2) {
        return parsed;
      }

      console.warn(`Unknown storage version: ${String((parsed as { version?: unknown }).version)}`);
      return null;
    } catch (error) {
      console.error('Error reading diff context data:', error);
      return null;
    }
  }

  private normalizeStorageBase(
    baseCommitish: string,
    targetCommitish: string,
    currentCommitHash?: string,
  ): string {
    if (targetCommitish === '.' || targetCommitish === 'working' || targetCommitish === 'staged') {
      return currentCommitHash || baseCommitish;
    }

    return this.normalizeCommitish(baseCommitish, currentCommitHash);
  }

  private normalizeStorageTarget(targetCommitish: string, currentCommitHash?: string): string {
    if (targetCommitish === '.' || targetCommitish === 'working') {
      return 'WORKING';
    }

    if (targetCommitish === 'staged') {
      return 'STAGED';
    }

    return this.normalizeCommitish(targetCommitish, currentCommitHash);
  }

  /**
   * Save diff context data to localStorage
   */
  saveDiffContextData(
    baseCommitish: string,
    targetCommitish: string,
    data: DiffContextStorage,
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): void {
    try {
      const key = this.getStorageKey(
        baseCommitish,
        targetCommitish,
        currentCommitHash,
        repositoryId,
        baseMode,
      );
      // Ensure data includes original commitish values
      const dataToSave: DiffContextStorage = {
        ...data,
        version: 2,
        baseCommitish,
        targetCommitish,
        baseMode,
        lastModifiedAt: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify(dataToSave));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        console.error('localStorage quota exceeded');
        // Could implement cleanup here
      } else {
        console.error('Error saving diff context data:', error);
      }
    }
  }

  /**
   * Get comment threads for a specific diff context
   */
  getCommentThreads(
    baseCommitish: string,
    targetCommitish: string,
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): DiffCommentThread[] {
    const data = this.getDiffContextData(
      baseCommitish,
      targetCommitish,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
    return data?.threads || [];
  }

  /**
   * Save comment threads for a specific diff context
   */
  saveCommentThreads(
    baseCommitish: string,
    targetCommitish: string,
    threads: DiffCommentThread[],
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): void {
    const existingData = this.getDiffContextData(
      baseCommitish,
      targetCommitish,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
    const data: DiffContextStorage = existingData || {
      version: 2,
      baseCommitish,
      targetCommitish,
      baseMode,
      createdAt: new Date().toISOString(),
      lastModifiedAt: new Date().toISOString(),
      threads: [],
      viewedFiles: [],
    };

    data.threads = threads;
    this.saveDiffContextData(
      baseCommitish,
      targetCommitish,
      data,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
  }

  /**
   * Get viewed files for a specific diff context
   */
  getViewedFiles(
    baseCommitish: string,
    targetCommitish: string,
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): ViewedFileRecord[] {
    const data = this.getDiffContextData(
      baseCommitish,
      targetCommitish,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
    return data?.viewedFiles || [];
  }

  /**
   * Save viewed files for a specific diff context
   */
  saveViewedFiles(
    baseCommitish: string,
    targetCommitish: string,
    files: ViewedFileRecord[],
    currentCommitHash?: string,
    repositoryId?: string,
    baseMode?: BaseMode,
  ): void {
    const existingData = this.getDiffContextData(
      baseCommitish,
      targetCommitish,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
    const data: DiffContextStorage = existingData || {
      version: 2,
      baseCommitish,
      targetCommitish,
      baseMode,
      createdAt: new Date().toISOString(),
      lastModifiedAt: new Date().toISOString(),
      threads: [],
      viewedFiles: [],
    };

    data.viewedFiles = files;
    this.saveDiffContextData(
      baseCommitish,
      targetCommitish,
      data,
      currentCommitHash,
      repositoryId,
      baseMode,
    );
  }

  /**
   * Get the localStorage key for the per-repository viewed-hash index.
   */
  private getViewedHashIndexKey(repositoryId: string | undefined): string {
    return `${VIEWED_INDEX_PREFIX}/${repositoryId ?? DEFAULT_REPO_ID}`;
  }

  /**
   * Get the per-repository index of viewed-hash entries keyed by
   * `(filePath, diffContentHash)`. Multiple hashes may exist per filePath so
   * that the same file can keep independent viewed state across different
   * comparison ranges (e.g. PR A vs PR B that both touch the same file with
   * different diffs).
   */
  getViewedHashIndex(repositoryId?: string): ViewedHashIndex {
    const empty: ViewedHashIndex = {
      version: 1,
      lastModifiedAt: new Date(0).toISOString(),
      entries: [],
    };
    try {
      const raw = localStorage.getItem(this.getViewedHashIndexKey(repositoryId));
      if (!raw) return empty;
      const parsed = JSON.parse(raw) as ViewedHashIndex;
      if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return empty;
      return parsed;
    } catch (error) {
      console.error('Error reading viewed hash index:', error);
      return empty;
    }
  }

  private writeViewedHashIndex(repositoryId: string | undefined, index: ViewedHashIndex): void {
    try {
      localStorage.setItem(
        this.getViewedHashIndexKey(repositoryId),
        JSON.stringify({ ...index, lastModifiedAt: new Date().toISOString() }),
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        console.error('localStorage quota exceeded while writing viewed hash index');
      } else {
        console.error('Error saving viewed hash index:', error);
      }
    }
  }

  /**
   * Upsert entries into the per-repository viewed-hash index, then trim the
   * oldest entries (by viewedAt) once the cap is exceeded.
   */
  recordViewedHashes(repositoryId: string | undefined, entries: ViewedHashIndexEntry[]): void {
    if (entries.length === 0) return;
    const index = this.getViewedHashIndex(repositoryId);
    const byKey = new Map(
      index.entries.map((entry) => [compositeKey(entry.filePath, entry.diffContentHash), entry]),
    );
    for (const entry of entries) {
      byKey.set(compositeKey(entry.filePath, entry.diffContentHash), entry);
    }

    let next = Array.from(byKey.values());
    if (next.length > MAX_VIEWED_INDEX_ENTRIES) {
      next.sort((a, b) => (a.viewedAt < b.viewedAt ? 1 : -1));
      next = next.slice(0, MAX_VIEWED_INDEX_ENTRIES);
    }

    this.writeViewedHashIndex(repositoryId, {
      version: 1,
      lastModifiedAt: index.lastModifiedAt,
      entries: next,
    });
  }

  /**
   * Remove specific `(filePath, diffContentHash)` entries from the per-repository
   * viewed-hash index. Only the matching entry is dropped, so a file viewed in
   * other comparison ranges retains its hash entries.
   */
  removeViewedHashes(
    repositoryId: string | undefined,
    entries: Array<{ filePath: string; diffContentHash: string }>,
  ): void {
    if (entries.length === 0) return;
    const index = this.getViewedHashIndex(repositoryId);
    const drop = new Set(
      entries.map((entry) => compositeKey(entry.filePath, entry.diffContentHash)),
    );
    const next = index.entries.filter(
      (entry) => !drop.has(compositeKey(entry.filePath, entry.diffContentHash)),
    );
    if (next.length === index.entries.length) return;

    this.writeViewedHashIndex(repositoryId, {
      version: 1,
      lastModifiedAt: index.lastModifiedAt,
      entries: next,
    });
  }

  /**
   * Drop the entire per-repository viewed-hash index.
   */
  clearViewedHashIndex(repositoryId?: string): void {
    try {
      localStorage.removeItem(this.getViewedHashIndexKey(repositoryId));
    } catch (error) {
      console.error('Error clearing viewed hash index:', error);
    }
  }
}

// Export singleton instance
export const storageService = new StorageService();
