import { isAbsolute } from 'node:path';

import { Router } from 'express';

import type { WidgetFiles } from '../../review/widgetFiles.js';

export function widgetRoutes(widgetFiles: WidgetFiles): Router {
  const router = Router();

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

  return router;
}
