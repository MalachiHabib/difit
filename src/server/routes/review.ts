import { type NextFunction, type Request, type Response, Router } from 'express';

import { nameAt } from '../../git/lookAround.js';
import type { ReviewedDiff } from '../../git/reviewedDiff.js';
import { parseComments } from '../../review/commentInput.js';
import { type LookSpot, ReviewError } from '../../review/model.js';
import type { Review } from '../../review/review.js';
import type { RoundChanges } from '../../review/roundChanges.js';

type Options = { review: Review; changes: RoundChanges; diff: ReviewedDiff };

const STATUS = { invalid: 400, missing: 404, conflict: 409 };

function text(req: Request, name: string): string {
  const value = (req.body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value.trim() : '';
}

function globs(req: Request): string[] {
  const raw = (req.body as { globs?: unknown } | undefined)?.globs;
  const isGlob = (glob: unknown): glob is string => typeof glob === 'string' && glob.trim() !== '';
  if (!Array.isArray(raw) || !raw.every(isGlob)) {
    throw new ReviewError('invalid', 'Expected a list of globs');
  }
  return raw.map((glob) => glob.trim());
}

export function reviewRoutes({ review, changes, diff }: Options): Router {
  const router = Router();
  const contents = () => ({ version: review.version, ...review.contents });

  router.get('/api/review', (_req, res) => {
    res.json(contents());
  });

  router.post('/api/comments', async (req, res) => {
    const { ids, warnings } = await review.addAndCheck(parseComments(req.body));
    res.json({ ...contents(), ids, warnings });
  });
  router.post('/api/comments/ack', (req, res) => {
    const { names } = req.body as { names: string[] };
    res.json({ ids: review.acknowledge(names, text(req, 'author') || undefined) });
  });
  router.get('/api/handoff', (_req, res) => {
    res.json(review.handoff());
  });
  router.get('/api/comments/text', (_req, res) => {
    res.type('text/plain').send(review.text());
  });
  router.patch('/api/comments/:id/messages/:messageId', (req, res) => {
    review.edit(req.params.id, req.params.messageId, text(req, 'body'));
    res.json(contents());
  });
  router.delete('/api/comments/:id{/messages/:messageId}', (req, res) => {
    review.remove(req.params.id, req.params.messageId);
    res.json(contents());
  });

  router.get('/api/sends', (req, res) => {
    const { agent } = req.query;
    if (typeof agent === 'string') review.agent.notePoll(agent);
    res.json(review.submissions());
  });
  router.post('/api/sends', (_req, res) => {
    review.send();
    res.json(contents());
  });
  router.post('/api/sends/done', (req, res) => {
    const { after } = (req.body ?? {}) as { after?: number };
    review.agentIsWaiting(after);
    res.json(review.submissions());
  });
  router.get('/api/rounds/histories', (_req, res) => {
    res.json(changes.histories());
  });
  router.get('/api/rounds/:n/also', (req, res) => {
    res.json({ files: changes.unexplained(Number(req.params.n)) });
  });
  router.get('/api/rounds/:n/changes', (req, res) => {
    res.json({ files: changes.since(Number(req.params.n)) });
  });
  router.get('/api/rounds/:n/diff', (req, res) => {
    res.json({ files: changes.diff(Number(req.params.n)) });
  });

  router.post('/api/looks', async (req, res) => {
    const { id, start, end } = (req.body ?? {}) as Partial<LookSpot> & { id?: string };
    const spot = { file: text(req, 'file'), start: Number(start), end: Number(end) };
    const name = await nameAt(diff, spot.file, spot.start);
    const question = { ...spot, id, name, body: text(req, 'body'), viewing: text(req, 'viewing') };
    const look = review.ask(question);
    res.json({ ...contents(), look });
  });
  router.post('/api/looks/take', (_req, res) => {
    res.json(review.takeQuestions());
  });
  router.post('/api/looks/:id/answer', (req, res) => {
    review.answer(req.params.id, text(req, 'body'));
    res.json(contents());
  });
  router.post('/api/looks/:id/build', (req, res) => {
    review.build(req.params.id, text(req, 'answerId'), text(req, 'note'));
    res.json(contents());
  });
  router.delete('/api/looks/:id', (req, res) => {
    review.drop(req.params.id);
    res.json(contents());
  });

  router.post('/api/hidden', (req, res) => {
    review.hide(globs(req));
    res.json(contents());
  });
  router.put('/api/hidden', (req, res) => {
    review.setHidden(globs(req));
    res.json(contents());
  });

  router.get('/api/commit', (_req, res) => {
    res.json(review.commit.state());
  });
  router.post('/api/commit/request', (req, res) => {
    review.commit.askForMessage(text(req, 'notes'));
    res.json(review.commit.state());
  });
  router.post('/api/commit/proposal', (req, res) => {
    review.commit.propose(text(req, 'message'));
    res.json(review.commit.state());
  });
  router.post('/api/commit/approve', (req, res) => {
    review.commit.approve(text(req, 'message'));
    res.json(review.commit.state());
  });
  router.post('/api/commit/push', (_req, res) => {
    review.commit.askForPush();
    res.json(review.commit.state());
  });

  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!(error instanceof ReviewError)) {
      next(error);
      return;
    }
    res.status(STATUS[error.reason]).json({ error: error.message });
  });

  return router;
}
