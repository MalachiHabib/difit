import { Router } from 'express';

import type { ReviewSubmissions } from '../../utils/agentStatus.js';
import type { AgentPresence } from '../agentPresence.js';
import type { CommentSessions } from '../commentSessions.js';
import type { CommitFlow } from '../commitFlow.js';

type Options = {
  agent: AgentPresence;
  sessions: CommentSessions;
  commit: CommitFlow;
  readSubmissions: () => ReviewSubmissions;
  /** Sends the reviewer's comments, which starts a round. */
  startRound: () => void;
};

/** The reviewer's sends, and the agent waiting for them. */
export function submissionRoutes({
  agent,
  sessions,
  commit,
  readSubmissions,
  startRound,
}: Options): Router {
  const router = Router();

  router.get('/api/review-submissions', (req, res) => {
    if (req.query.agent === '1') {
      agent.notePoll(typeof req.query.name === 'string' ? req.query.name : '');
    }
    res.json(readSubmissions());
  });

  router.post('/api/review-submissions', (_req, res) => {
    startRound();
    res.json(readSubmissions());
  });

  router.post('/api/review-submissions/idle', (req, res) => {
    agent.markIdle();
    // An agent that waits for the send after n has dealt with round n.
    const after = (req.body as { after?: unknown } | undefined)?.after;
    if (typeof after === 'number') {
      sessions.finishRound(after);
      commit.settle(after);
    }
    res.json(readSubmissions());
  });

  return router;
}
