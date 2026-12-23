import { join, resolve } from 'path';

import { simpleGit, type SimpleGit } from 'simple-git';

import { DiffMode } from '../types/watch.js';

interface FileWatcherConfig {
  watchPath: string;
  diffMode: DiffMode;
  debounceMs: number;
  onChange: () => void;
}

interface ModeWatchConfig {
  watchPaths: string[];
  ignore: string[];
}

const MODE_WATCH_CONFIGS: Record<DiffMode, ModeWatchConfig> = {
  [DiffMode.DEFAULT]: {
    watchPaths: ['.git'],
    ignore: ['.git/objects/**', '.git/refs/**', 'node_modules/**'],
  },
  [DiffMode.WORKING]: {
    watchPaths: ['.', '.git'],
    ignore: ['.git/objects/**', '.git/refs/**', 'node_modules/**'],
  },
  [DiffMode.STAGED]: {
    watchPaths: ['.git'],
    ignore: ['.git/objects/**', '.git/refs/**'],
  },
  [DiffMode.DOT]: {
    watchPaths: ['.', '.git'],
    ignore: [
      '.git/objects/**',
      '.git/refs/**',
      '.git/FETCH_HEAD',
      '.git/ORIG_HEAD',
      '.git/logs/**',
      'node_modules/**',
    ],
  },
  [DiffMode.SPECIFIC]: {
    watchPaths: [],
    ignore: [],
  },
};

export class FileWatcherService {
  private subscriptions: Array<{ unsubscribe: () => Promise<void> }> = [];
  private debounceTimer: NodeJS.Timeout | null = null;
  private config: FileWatcherConfig | null = null;
  private git: SimpleGit | null = null;

  async start(
    diffMode: DiffMode,
    watchPath: string,
    onChange: () => void,
    debounceMs = 300,
  ): Promise<void> {
    this.config = { watchPath, diffMode, debounceMs, onChange };

    await this.stop();

    if (diffMode === DiffMode.SPECIFIC) {
      console.log('🔍 File watching disabled (specific commit comparison)');
      return;
    }

    const modeConfig = MODE_WATCH_CONFIGS[diffMode];

    this.git = simpleGit(watchPath);

    try {
      await this.setupWatchers(modeConfig, watchPath);
    } catch (error) {
      console.error('❌ Failed to start file watcher:', error);
      throw error;
    }
  }

  private async setupWatchers(modeConfig: ModeWatchConfig, basePath: string): Promise<void> {
    const { subscribe } = await import('./nativeWatcher.js');

    for (const watchPath of modeConfig.watchPaths) {
      let fullPath = join(basePath, watchPath);

      if (watchPath === '.git') {
        fullPath = await this.resolveGitDir(basePath);
      }

      try {
        const subscription = (await subscribe(
          fullPath,
          async (err, events) => {
            if (err) {
              console.error(`Watch error for ${watchPath}:`, err);
              return;
            }

            const relevantEvents = [];
            for (const event of events) {
              if (this.shouldIgnoreEvent(event.path, modeConfig.ignore)) {
                continue;
              }

              if (
                watchPath === '.' &&
                /[/\\]\.git([/\\]|$)/.test(event.path.replace(basePath, ''))
              ) {
                continue;
              }

              if (watchPath === '.' && (await this.isGitignored(event.path, basePath))) {
                continue;
              }

              if (watchPath === '.git') {
                const fileName = event.path.replace(/.*[/\\]/, '');
                const isRelevantGitFile = this.isRelevantGitFile(fileName, this.config?.diffMode);
                if (!isRelevantGitFile) {
                  continue;
                }
              }

              relevantEvents.push(event);
            }

            if (relevantEvents.length > 0) {
              this.debouncedChange();
            }
          },
          {
            ignore: modeConfig.ignore,
          },
        )) as { unsubscribe: () => Promise<void> };

        this.subscriptions.push(subscription);
      } catch (error) {
        console.warn(`⚠️  Could not watch ${fullPath}:`, error);
      }
    }
  }

  private async resolveGitDir(basePath: string): Promise<string> {
    try {
      const git = simpleGit(basePath);
      const gitDir = await git.revparse(['--git-dir']);
      return resolve(basePath, gitDir.trim());
    } catch {
      return join(basePath, '.git');
    }
  }

  private shouldIgnoreEvent(filePath: string, ignorePatterns: string[]): boolean {
    return ignorePatterns.some((pattern) => this.matchesPattern(filePath, pattern));
  }

  private matchesPattern(filePath: string, pattern: string): boolean {
    const regex = pattern.replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*');
    return new RegExp(regex).test(filePath);
  }

  private isRelevantGitFile(fileName: string, diffMode?: DiffMode): boolean {
    if (!diffMode) return false;

    switch (diffMode) {
      case DiffMode.DEFAULT:
      case DiffMode.DOT:
        return fileName === 'HEAD';
      case DiffMode.WORKING:
      case DiffMode.STAGED:
        return fileName === 'index' || fileName === 'HEAD';
      default:
        return false;
    }
  }

  private debouncedChange(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    const debounceMs = this.config?.debounceMs || 300;
    this.debounceTimer = setTimeout(() => this.config?.onChange(), debounceMs);
  }

  async stop(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    await Promise.all(
      this.subscriptions.map(async (subscription) => {
        try {
          await subscription.unsubscribe();
        } catch (error) {
          console.warn('Error unsubscribing from file watcher:', error);
        }
      }),
    );
    this.subscriptions = [];
  }

  private async isGitignored(filePath: string, basePath: string): Promise<boolean> {
    if (!this.git) return false;

    const relativePath = filePath.replace(basePath + '/', '');

    try {
      const result = await this.git.checkIgnore([relativePath]);
      return result.length > 0;
    } catch {
      return false;
    }
  }
}
