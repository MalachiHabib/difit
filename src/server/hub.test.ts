import { afterEach, describe, expect, it, vi } from 'vitest';

import { getSessionStatus } from './hub';
import type { ReviewSession } from './sessionRegistry';

const session: ReviewSession = {
  pid: 1,
  port: 4969,
  url: 'http://localhost:4969',
  startedAt: '2026-12-15T01:00:00.000Z',
};

const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

describe('getSessionStatus', () => {
  afterEach(() => {
    vi.mocked(fetch).mockReset();
  });

  it('counts whose turn each thread is and whether the agent is working', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith('/api/comments-json')
        ? reply({
            threads: [
              { messages: [{ author: 'Claude' }] },
              { messages: [{ author: 'Claude' }, { author: 'User' }] },
              { messages: [{ author: 'User' }, { author: 'Claude' }] },
            ],
          })
        : reply({ working: true }),
    );

    expect(await getSessionStatus(session)).toMatchObject({
      yourTurn: 2,
      agentTurn: 1,
      working: true,
      reachable: true,
    });
  });

  it('marks a review that does not answer as unreachable', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('ECONNREFUSED'));

    expect(await getSessionStatus(session)).toMatchObject({ reachable: false, yourTurn: 0 });
  });
});
