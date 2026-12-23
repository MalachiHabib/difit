import { Router } from 'express';

import type { DiffResponse } from '../../types/diff.js';
import type { ReviewedDiff } from '../../git/reviewedDiff.js';

type Options = {
  diff: ReviewedDiff;
  /** How many times the code has changed. */
  codeVersion: () => number;
  /** Called with each diff the page loads, before it is sent. */
  onLoad: (diff: DiffResponse) => void;
  /** What the page shows about the review besides its diff. */
  describe: () => Partial<DiffResponse>;
};

/** The diff under review. */
export function diffRoutes({ diff, codeVersion, onLoad, describe }: Options): Router {
  const router = Router();

  router.get('/api/diff', async (req, res) => {
    const ignoreWhitespace = req.query.ignoreWhitespace === 'true';
    // Read before the diff, so a change while it loads makes the page load it again.
    const version = codeVersion();
    let loaded: DiffResponse;
    try {
      loaded = await diff.load(ignoreWhitespace);
    } catch (error) {
      console.error('Error fetching diff:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to fetch diff',
      });
      return;
    }
    onLoad(loaded);

    const { selection } = diff;
    const stdin = diff.isStdin ? 'stdin' : undefined;
    res.json({
      ...loaded,
      codeVersion: version,
      ignoreWhitespace,
      baseCommitish: loaded.baseCommitish ?? stdin,
      targetCommitish: loaded.targetCommitish ?? stdin,
      requestedBaseCommitish: loaded.requestedBaseCommitish ?? (selection.baseCommitish || stdin),
      requestedTargetCommitish:
        loaded.requestedTargetCommitish ?? (selection.targetCommitish || stdin),
      requestedBaseMode: loaded.requestedBaseMode ?? selection.baseMode,
      ...describe(),
    } satisfies DiffResponse);
  });

  return router;
}
