import { Router } from 'express';

import { getFileExtension } from '../../utils/fileUtils.js';
import { lookAround } from '../../git/lookAround.js';
import { repositoryRelativePath } from '../../git/repositoryPath.js';
import type { ReviewedDiff } from '../../git/reviewedDiff.js';

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  ico: 'image/x-icon',
  tiff: 'image/tiff',
  tif: 'image/tiff',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

/** What the page asks about one file: its content, its length, whether it is generated, and the code around a spot in it. */
export function fileRoutes({ diff, repoPath }: { diff: ReviewedDiff; repoPath: string }): Router {
  const router = Router();

  router.get(/^\/api\/generated-status\/(.*)$/, async (req, res) => {
    if (diff.isStdin) {
      res.status(400).json({ error: 'Generated status is not available for stdin diff' });
      return;
    }

    try {
      const filepathResult = repositoryRelativePath(repoPath, req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const normalizedFilepath = filepathResult.path;

      const ref = (req.query.ref as string) || diff.selection.targetCommitish || 'HEAD';
      res.json(await diff.generatedStatus(normalizedFilepath, ref));
    } catch (error) {
      console.error('Error fetching generated status:', error);
      res.status(500).json({ error: 'Failed to get generated status' });
    }
  });

  router.get(/^\/api\/line-count\/(.*)$/, async (req, res) => {
    try {
      if (diff.isStdin) {
        res.status(404).json({ error: 'Line count not available for stdin diff' });
        return;
      }

      const filepathResult = repositoryRelativePath(repoPath, req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const filepath = filepathResult.path;
      const oldRef = req.query.oldRef as string | undefined;
      const oldPathResult = req.query.oldPath
        ? repositoryRelativePath(repoPath, req.query.oldPath)
        : { ok: true as const, path: filepath };
      if (!oldPathResult.ok) {
        res.status(400).json({ error: oldPathResult.error });
        return;
      }
      const newRef = req.query.newRef as string | undefined;
      const oldPath = oldPathResult.path;

      const result: { oldLineCount?: number; newLineCount?: number } = {};

      if (oldRef) {
        try {
          result.oldLineCount = await diff.parser.getLineCount(oldPath, oldRef);
        } catch {
          result.oldLineCount = 0;
        }
      }
      if (newRef) {
        try {
          result.newLineCount = await diff.parser.getLineCount(filepath, newRef);
        } catch {
          result.newLineCount = 0;
        }
      }

      res.json(result);
    } catch (error) {
      console.error('Error fetching line count:', error);
      res.status(500).json({ error: 'Failed to get line count' });
    }
  });

  router.get(/^\/api\/blob\/(.*)$/, async (req, res) => {
    try {
      // If using stdin diff, blob content is not available
      if (diff.isStdin) {
        res.status(404).json({ error: 'Blob content not available for stdin diff' });
        return;
      }

      const filepathResult = repositoryRelativePath(repoPath, req.params[0]);
      if (!filepathResult.ok) {
        res.status(400).json({ error: filepathResult.error });
        return;
      }
      const filepath = filepathResult.path;
      const ref = (req.query.ref as string) || 'HEAD';

      const blob = await diff.parser.getBlobContent(filepath, ref);

      const contentType =
        CONTENT_TYPES[getFileExtension(filepath) ?? ''] || 'application/octet-stream';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(blob);
    } catch (error) {
      console.error('Error fetching blob:', error);
      res.status(404).json({ error: 'File not found' });
    }
  });

  router.get('/api/look-around', async (req, res) => {
    const { file, line, name } = req.query;
    const path = repositoryRelativePath(repoPath, file);
    if (diff.isStdin || !path.ok) {
      res.status(400).json({ error: path.ok ? 'There is no code to look at' : path.error });
      return;
    }
    try {
      const around = await lookAround({
        repoPath,
        ref: diff.ref,
        read: (path) => diff.readFile(path),
        file: path.path,
        line: Number(line) || 1,
        name: typeof name === 'string' ? name : undefined,
      });
      res.json({
        ...around,
        code: (await diff.readFile(path.path))
          .split('\n')
          .slice(around.start - 1, around.end)
          .join('\n'),
      });
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  return router;
}
