import { Router } from 'express';

import type { CommitFlow } from '../commitFlow.js';

import { readText } from './readText.js';

/** Finishing the review: the agent proposes a commit, the reviewer approves it, then asks for a push. */
export function commitRoutes(commit: CommitFlow): Router {
  const router = Router();

  router.get('/api/commit', (_req, res) => {
    res.json(commit.state());
  });

  router.post('/api/commit/request', (req, res) => {
    const notes = readText(req.body, 'notes') ?? '';
    commit.askForMessage(notes);
    res.json(commit.state());
  });

  router.post('/api/commit/proposal', (req, res) => {
    const message = readText(req.body, 'message');
    if (!message) {
      res.status(400).json({ error: 'A commit message is required' });
      return;
    }
    if (commit.request?.status !== 'requested') {
      res.status(409).json({ error: 'The reviewer has not asked for a commit' });
      return;
    }
    commit.propose(commit.request, message);
    res.json({ request: commit.request });
  });

  router.post('/api/commit/approve', (req, res) => {
    const message = readText(req.body, 'message');
    if (!message) {
      res.status(400).json({ error: 'A commit message is required' });
      return;
    }
    if (commit.request?.status !== 'proposed') {
      res.status(409).json({ error: 'There is no proposal to approve' });
      return;
    }
    commit.approve(message);
    res.json(commit.state());
  });

  // The reviewer's yes to a push. Nothing else asks the agent to push.
  router.post('/api/commit/push', (_req, res) => {
    const isBusy = commit.request !== null && commit.request.status !== 'committed';
    if (isBusy || !commit.state().repo?.canPush) {
      res.status(409).json({ error: 'There is nothing to push' });
      return;
    }
    commit.askForPush();
    res.json(commit.state());
  });

  return router;
}
