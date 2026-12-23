import { createHash } from 'node:crypto';
import { type Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express, { type Response } from 'express';

import type { OpenedReview, PageState, ReviewOptions, ReviewSummary } from '../types/reviews.js';
import { createId } from '../utils/createId.js';
import { getDiffSelectionKey } from '../utils/diffSelection.js';

import { openReview, type ServedReview } from './openReview.js';
import { rememberRepo } from '../review/savedReviews.js';
import {
  parseUserSettingsPatch,
  readUserConfig,
  updateUserClientSettings,
} from '../utils/user-config.js';

const CLIENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'client');

/** Hues for reviews, ordered so that the first few are far apart. */
const REVIEW_HUES = [215, 28, 140, 275, 330, 180, 0, 50, 245, 90, 300, 195];

// A reload closes the page and opens it again, which isn't leaving.
const PAGE_CLOSE_GRACE_MS = 2000;

type OpenReview = {
  id: string;
  startedAt: string;
  review: ServedReview;
  hue: number;
  endsWithPage: boolean;
  hasBeenViewed: boolean;
  /** The terminals this review was started from. It ends when one of them goes. */
  terminals: Set<Response>;
};

/** Gets a review's id. The same diff in the same worktree keeps its id, so its link survives a relaunch. */
function reviewId({ stdinDiff, repoPath, selection }: ReviewOptions): string {
  const source = stdinDiff
    ? createId()
    : `${repoPath ?? ''}\n${selection ? getDiffSelectionKey(selection) : ''}`;
  return createHash('sha256').update(source).digest('hex').slice(0, 8);
}

/** Starts the one server that holds every review and serves the page over them. */
export function startHub(port: number, host: string): Promise<Server> {
  const app = express();
  const reviews = new Map<string, OpenReview>();
  // The pages open now, each by an id it made up.
  const pages = new Set<string>();
  let appearance: unknown;

  const summaries = (): ReviewSummary[] =>
    [...reviews.values()].map(({ id, startedAt, review }) => ({
      id,
      startedAt,
      ...review.summary(),
    }));

  /** Picks a hue no open review uses. If all are taken, returns the one the fewest reviews use. */
  const pickHue = (): number => {
    const uses = (hue: number) => [...reviews.values()].filter((open) => open.hue === hue).length;
    return REVIEW_HUES.reduce((best, hue) => (uses(hue) < uses(best) ? hue : best));
  };

  const closeReview = async (open: OpenReview) => {
    if (reviews.get(open.id) !== open) return;
    reviews.delete(open.id);
    const comments = open.review.commentsText();
    for (const terminal of open.terminals) terminal.end(comments);
    await open.review.close();
  };

  const closeReviewsLeftBehind = () => {
    if (pages.size > 0) return;
    for (const open of reviews.values()) {
      if (open.endsWithPage && open.hasBeenViewed) void closeReview(open);
    }
  };

  const reviewNotOpen = (id: string) => ({ error: `No review ${id} is open` });

  app.get('/api/reviews', (_req, res) => {
    res.json(summaries());
  });

  // JSON only: a page on another site can't send that without asking first, and we don't answer.
  app.post('/api/reviews', express.json({ limit: '100mb' }), async (req, res) => {
    const options = req.body as ReviewOptions;
    const id = reviewId(options);
    const previous = reviews.get(id);
    const hue = previous?.hue ?? pickHue();
    try {
      const review = await openReview(options, hue);
      if (options.repoPath && !options.stdinDiff) rememberRepo(options.repoPath);
      const replaced = reviews.get(id);
      if (replaced) await closeReview(replaced);
      reviews.set(id, {
        id,
        startedAt: new Date().toISOString(),
        review,
        hue,
        endsWithPage: options.endsWithPage ?? false,
        hasBeenViewed: false,
        terminals: new Set(),
      });
      res.json({ id, isEmpty: review.isEmpty } satisfies OpenedReview);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.delete('/api/reviews/:id', async (req, res) => {
    const open = reviews.get(req.params.id);
    if (!open) {
      res.status(404).json(reviewNotOpen(req.params.id));
      return;
    }
    await closeReview(open);
    res.json({ closed: open.id });
  });

  // The terminal a review was started from holds this open. It gets the comments when the review
  // ends, and the review ends if the terminal goes.
  app.get('/api/reviews/:id/terminal', (req, res) => {
    const open = reviews.get(req.params.id);
    if (!open) {
      res.status(404).json(reviewNotOpen(req.params.id));
      return;
    }
    res.type('text');
    res.flushHeaders();
    open.terminals.add(res);
    res.on('close', () => {
      open.terminals.delete(res);
      void closeReview(open);
    });
  });

  // A page asks this every few seconds. It's all it needs to know what to load again.
  app.get('/api/state', (req, res) => {
    const { page, review } = req.query;
    if (typeof page === 'string') pages.add(page);
    const open = typeof review === 'string' ? reviews.get(review) : undefined;
    if (open) open.hasBeenViewed = true;
    res.json({
      reviews: summaries(),
      appearance,
      review: open?.review.state(),
    } satisfies PageState);
  });

  app.post('/api/pages/:page/leave', (req, res) => {
    pages.delete(req.params.page);
    setTimeout(closeReviewsLeftBehind, PAGE_CLOSE_GRACE_MS).unref();
    res.end();
  });

  app.get('/api/user-settings', async (_req, res) => {
    res.json(await readUserConfig());
  });

  app.put('/api/user-settings', express.json(), async (req, res) => {
    const patch = parseUserSettingsPatch(req.body);
    if (!patch) {
      res.status(400).json({ error: 'Invalid user settings payload' });
      return;
    }
    try {
      const config = await updateUserClientSettings(patch);
      if ('appearance' in patch) appearance = patch.appearance;
      res.json(config);
    } catch (error) {
      console.error('Error saving user settings:', error);
      res.status(500).json({ error: 'Failed to save user settings' });
    }
  });

  app.use('/r/:id', (req, res, next) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }
    const open = reviews.get(req.params.id);
    if (open) open.review.router(req, res, next);
    else res.status(404).json(reviewNotOpen(req.params.id));
  });

  app.use(express.static(CLIENT_DIR, { index: false }));
  app.get(['/', '/r/:id'], (_req, res) => {
    res.sendFile('index.html', { root: CLIENT_DIR });
  });

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, (error?: Error) =>
      error ? reject(error) : resolve(server),
    );
    app.delete('/api/server', async (_req, res) => {
      await Promise.all([...reviews.values()].map(closeReview));
      res.json({ stopped: true });
      server.close();
      server.closeIdleConnections();
      setTimeout(() => server.closeAllConnections(), 100).unref();
    });
    server.on('close', () => {
      for (const open of reviews.values()) void open.review.close();
    });
  });
}
