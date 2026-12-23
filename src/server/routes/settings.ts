import { isAbsolute } from 'node:path';

import { Router } from 'express';

import { readUserConfig, updateUserClientSettings } from '../../utils/user-config.js';
import type { WidgetFiles } from '../../review/widgetFiles.js';

type Options = {
  widgetFiles: WidgetFiles;
  /** Names the repository in the user's settings, the same for all its worktrees. */
  sharedRepositoryId: string;
  onNoiseChanged: () => void;
};

/** What a review shows and hides: its widget files, and the files left out of the repository's diffs. */
export function settingsRoutes({
  widgetFiles,
  sharedRepositoryId,
  onNoiseChanged,
}: Options): Router {
  const router = Router();

  // Adds widget files to this review, so a diagram or a summary page doesn't need a relaunch.
  router.post('/api/widget-files', (req, res) => {
    const paths: unknown = (req.body as { paths?: unknown } | undefined)?.paths;
    if (
      !Array.isArray(paths) ||
      paths.length === 0 ||
      !paths.every((path): path is string => typeof path === 'string' && isAbsolute(path))
    ) {
      res.status(400).json({ error: 'Expected a non-empty list of absolute file paths' });
      return;
    }
    try {
      widgetFiles.attach(paths);
      res.json({ attached: paths });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid file' });
    }
  });

  // Adds file globs to this repo's hidden files, and tells open pages to read the noise settings again.
  router.post('/api/noise/hidden-paths', async (req, res) => {
    const raw: unknown = (req.body as { patterns?: unknown } | undefined)?.patterns;
    const patterns = Array.isArray(raw)
      ? raw.flatMap((pattern) =>
          typeof pattern === 'string' && pattern.trim() ? [pattern.trim()] : [],
        )
      : [];
    if (!Array.isArray(raw) || patterns.length === 0 || patterns.length !== raw.length) {
      res.status(400).json({ error: 'Expected a non-empty list of glob patterns' });
      return;
    }

    try {
      const config = await readUserConfig();
      const noise = (config.client.noise ?? {}) as {
        hiddenPaths?: Record<string, string[]>;
      };
      const hiddenPaths = noise.hiddenPaths ?? {};
      const current = hiddenPaths[sharedRepositoryId] ?? [];
      const next = [...new Set([...current, ...patterns])];
      await updateUserClientSettings({
        noise: { ...noise, hiddenPaths: { ...hiddenPaths, [sharedRepositoryId]: next } },
      });
      onNoiseChanged();
      res.json({ patterns: next });
    } catch (error) {
      console.error('Error saving noise settings:', error);
      res.status(500).json({ error: 'Failed to save noise settings' });
    }
  });

  return router;
}
