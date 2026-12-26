import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createCommentCommand } from './comment.js';

type Call = { method: string; path: string; body: unknown; agent: string | null };
type Answer = object | string | Error;

describe('reins comment', () => {
  let calls: Call[];
  let answers: Record<string, Answer | Answer[]>;
  let printed: string[];
  let failed: string[];

  const run = (...args: string[]) =>
    createCommentCommand().parseAsync(['node', 'reins', ...args, '--review', 'a1b2']);
  const paths = () => calls.map(({ method, path }) => `${method} ${path}`);

  beforeEach(() => {
    calls = [];
    answers = {};
    printed = [];
    failed = [];
    vi.stubEnv('AI_AGENT', 'pi');
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      const { method = 'GET', body } = init;
      const path = url.replace('http://127.0.0.1:4960/r/a1b2/api', '');
      const agent = new Headers(init.headers).get('x-reins-agent');
      calls.push({
        method,
        path,
        body: typeof body === 'string' ? JSON.parse(body) : undefined,
        agent,
      });
      const known = answers[`${method} ${path}`] ?? new TypeError('fetch failed');
      const answer = Array.isArray(known) && known.length > 1 ? known.shift() : [known].flat()[0];
      if (answer instanceof Error) return Promise.reject(answer);
      if (typeof answer === 'string') return Promise.resolve(new Response(answer));
      const status = answer && 'error' in answer ? 404 : 200;
      return Promise.resolve(Response.json(answer, { status }));
    });
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    vi.spyOn(console, 'log').mockImplementation((text: string) => void printed.push(text));
    vi.spyOn(console, 'error').mockImplementation((text: string) => void failed.push(text));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('adds comments under the name of the agent it runs in', async () => {
    answers['POST /comments'] = { ids: ['c'], warnings: [] };
    await run('add', '{"type":"thread","body":"Hi"}');
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/comments',
        body: [{ type: 'thread', body: 'Hi' }],
        agent: 'pi',
      },
    ]);
    expect(printed).toEqual(['{"success":true,"count":1,"ids":["c"],"warnings":[]}']);
  });

  it('says why it failed: bad JSON, what the server said, or no server', async () => {
    await expect(run('add', '{')).rejects.toThrow('exit 1');
    answers['POST /comments'] = { error: 'Invalid comment import field: body' };
    await expect(run('add', '{}')).rejects.toThrow('exit 1');
    delete answers['POST /comments'];
    await expect(run('add', '{}')).rejects.toThrow('exit 1');
    answers['POST /comments'] = Object.assign(new Error('Unable to connect'), {
      code: 'ConnectionRefused',
    });
    await expect(run('add', '{}')).rejects.toThrow('exit 1');
    expect(failed).toEqual([
      'Error: Invalid comment JSON',
      'Error: Invalid comment import field: body',
      'Error: Cannot connect to reins on http://127.0.0.1:4960. Is it running?',
      'Error: Cannot connect to reins on http://127.0.0.1:4960. Is it running?',
    ]);
  });

  it('acknowledges comments by name', async () => {
    answers['POST /comments/ack'] = { ids: ['c'] };
    await run('ack', 'src/a.ts:L4');
    expect(calls[0]?.body).toEqual({ names: ['src/a.ts:L4'], author: 'Agent' });
    expect(printed).toEqual(['{"success":true,"acknowledged":["c"]}']);
  });

  it('prints the comments as text or JSON', async () => {
    answers['GET /comments/text'] = 'a.ts:L1';
    answers['GET /review'] = { comments: [] };
    await run('get');
    await run('get', '--format', 'json');
    expect(printed).toEqual(['a.ts:L1', '{"comments":[]}']);
  });

  it('removes every comment it can and reports the rest', async () => {
    answers['DELETE /comments/a%2Fb'] = {};
    answers['DELETE /comments/nope'] = { error: 'No such comment' };
    await expect(run('remove', 'nope', 'a/b')).rejects.toThrow('exit 1');
    expect(JSON.parse(printed[0] ?? '')).toEqual({
      success: false,
      resolved: ['a/b'],
      errors: [{ threadId: 'nope', error: 'No such comment' }],
    });
  });

  describe('wait', () => {
    const wait = (...args: string[]) => run('wait', '--interval', '0', ...args);
    beforeEach(() => {
      answers['POST /sends/done'] = {};
      answers['GET /comments/text'] = 'a.ts:L1';
    });

    it('says the agent is done, then prints the comments of the next send', async () => {
      answers['GET /sends?agent=pi'] = [{ count: 1 }, { count: 1 }, { count: 2 }];
      await wait();
      expect(paths()).toEqual([
        'GET /sends?agent=pi',
        'POST /sends/done',
        'GET /sends?agent=pi',
        'GET /sends?agent=pi',
        'GET /comments/text',
      ]);
      expect(calls[1]?.body).toEqual({});
      expect(printed).toEqual(['a.ts:L1', 'Send #2. Wait for the next one with --after 2.']);
    });

    it('says which send it dealt with, unless another is already there', async () => {
      answers['GET /sends?agent=me'] = [{ count: 2 }, { count: 3 }];
      await wait('--after', '2', '--agent', 'me');
      expect(calls[1]?.body).toEqual({ after: 2 });

      calls = [];
      await wait('--after', '2', '--agent', 'me');
      expect(paths()).not.toContain('POST /sends/done');
    });

    it('prints a design question without waiting for a send', async () => {
      answers['GET /sends?agent=pi'] = [{ count: 1 }, { count: 1, questions: 1 }];
      answers['POST /looks/take'] = { text: 'Design question q' };
      await wait();
      expect(printed[0]).toContain('Design question q\n\nAnswer with: reins look answer');
      expect(printed[1]).toBe('Nothing was sent. Wait again with --after 1.');
    });

    it('prints a send, its questions and its commit request as one JSON object', async () => {
      const handoff = { threads: [{ id: 't' }], held: [], commit: { action: 'propose' } };
      answers['GET /sends?agent=pi'] = [{ count: 1 }, { count: 2, questions: 1 }];
      answers['GET /handoff'] = handoff;
      answers['POST /looks/take'] = { text: 'q', questions: [{ id: 'q' }] };
      await wait('--json');
      expect(printed.map((text) => JSON.parse(text) as unknown)).toEqual([
        { event: 'sent', after: 2, questions: [{ id: 'q' }], ...handoff },
      ]);
    });

    it('prints only the question as JSON when nothing was sent', async () => {
      answers['GET /sends?agent=pi'] = [{ count: 1 }, { count: 1, questions: 1 }];
      answers['POST /looks/take'] = { text: 'q', questions: [{ id: 'q' }] };
      await wait('--json');
      expect(JSON.parse(printed[0] ?? '')).toEqual({
        event: 'question',
        after: 1,
        questions: [{ id: 'q' }],
        threads: [],
        held: [],
        commit: null,
      });
    });

    it('says closed as JSON, still with code 2', async () => {
      answers['GET /sends?agent=pi'] = [{ count: 1 }, new TypeError('fetch failed')];
      await wait('--json');
      expect(JSON.parse(printed[0] ?? '')).toMatchObject({ event: 'closed', after: 1 });
      expect(process.exitCode).toBe(2);
    });

    it('fails for a review that was never open, rather than calling it closed', async () => {
      answers['GET /sends?agent=pi'] = { error: 'No open review "a1b2". None are open.' };
      await expect(wait()).rejects.toThrow('exit 1');
      await expect(wait('--json')).rejects.toThrow('exit 1');
      expect(printed).toEqual([]);
      expect(failed).toEqual([
        'Error: No open review "a1b2". None are open.',
        '{"success":false,"error":"No open review \\"a1b2\\". None are open."}',
      ]);
    });

    it('exits with code 2 when the review closes', async () => {
      answers['GET /sends?agent=pi'] = [{ count: 1 }, new TypeError('fetch failed')];
      await wait();
      expect(printed).toEqual(['Review a1b2 is closed.']);
      expect(process.exitCode).toBe(2);
    });
  });
});
