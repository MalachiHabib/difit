import { readFileSync, unwatchFile, watchFile } from 'node:fs';
import { resolve } from 'node:path';

import type { ReviewWidget } from '../types/diff.js';
import { parseWidgetFile } from '../utils/widgets.js';

/** Reads widgets from `.mmd`, `.mermaid`, `.c4`, `.likec4`, `.html`, `.md` or JSON files. If a file is missing or invalid, throws an error naming it. */
export function loadWidgetFiles(paths: string[]): ReviewWidget[] {
  return paths.flatMap((path) => {
    try {
      // An absolute path, so a comment on the diagram names a file the agent can open.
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

/** Widget files read fresh on each call. If a file can't be read or parsed, returns its last good widgets. */
export class WidgetFiles {
  private readonly lastGood = new Map<string, ReviewWidget[]>();

  private readonly paths: string[];
  private onChange: (() => void) | undefined;

  constructor(paths: string[]) {
    this.paths = [...new Set(paths.map((path) => resolve(path)))];
  }

  /** Adds files to a running review. If one is missing or invalid, throws and adds none. A file already here is only read again. */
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

  /** Calls onChange whenever one of the files changes on disk, or one is attached. Returns a function that stops watching. */
  watch(onChange: () => void): () => void {
    this.onChange = onChange;
    for (const path of this.paths) this.watchPath(path, onChange);
    return () => {
      this.onChange = undefined;
      this.paths.forEach((path) => unwatchFile(path));
    };
  }

  private watchPath(path: string, onChange: () => void): void {
    // Polls the file's stat, so an editor that saves by replacing the file is still seen.
    watchFile(path, { interval: 500 }, (current, previous) => {
      if (current.mtimeMs !== previous.mtimeMs) onChange();
    });
  }
}
