import { readFileSync, unwatchFile, watchFile } from 'node:fs';
import { resolve } from 'node:path';

import type { ReviewWidget } from '../types/diff.js';
import { parseWidgetFile } from '../utils/widgets.js';

export function loadWidgetFiles(paths: string[]): ReviewWidget[] {
  return paths.flatMap((path) => {
    try {
      return parseWidgetFile(resolve(path), readFileSync(path, 'utf8'));
    } catch (error) {
      const reason =
        error instanceof Error && 'code' in error && error.code === 'ENOENT'
          ? 'file not found'
          : error instanceof Error
            ? error.message
            : 'unreadable';
      throw new Error(`${path}: ${reason}`);
    }
  });
}

export class WidgetFiles {
  private readonly lastGood = new Map<string, ReviewWidget[]>();

  private readonly paths: string[];
  private onChange: (() => void) | undefined;

  constructor(paths: string[]) {
    this.paths = [...new Set(paths.map((path) => resolve(path)))];
  }

  attach(paths: string[]): void {
    loadWidgetFiles(paths);
    for (const path of paths.map((path) => resolve(path))) {
      if (this.paths.includes(path)) continue;
      this.paths.push(path);
      if (this.onChange) this.watchPath(path, this.onChange);
    }
    this.onChange?.();
  }

  read(): ReviewWidget[] {
    return this.paths.flatMap((path) => {
      try {
        const widgets = loadWidgetFiles([path]);
        this.lastGood.set(path, widgets);
        return widgets;
      } catch (error) {
        console.warn(`Widget file not reloaded: ${error instanceof Error ? error.message : error}`);
        return this.lastGood.get(path) ?? [];
      }
    });
  }

  watch(onChange: () => void): () => void {
    this.onChange = onChange;
    for (const path of this.paths) this.watchPath(path, onChange);
    return () => {
      this.onChange = undefined;
      this.paths.forEach((path) => unwatchFile(path));
    };
  }

  private watchPath(path: string, onChange: () => void): void {
    watchFile(path, { interval: 500 }, (current, previous) => {
      if (current.mtimeMs !== previous.mtimeMs) onChange();
    });
  }
}
