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
        : reply({ count: 1, working: true, workingSince: '2026-12-15T01:05:00.000Z' }),
    );

    expect(await getSessionStatus(session)).toMatchObject({
      yourTurn: 2,
      agentTurn: 1,
      agent: 'working',
      workingSince: '2026-12-15T01:05:00.000Z',
      reachable: true,
    });
  });

  it('passes on the name the agent gave for itself', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith('/api/comments-json')
        ? reply({ threads: [] })
        : reply({ count: 1, working: false, agentListening: true, agentName: 'pi' }),
    );

    expect(await getSessionStatus(session)).toMatchObject({ agent: 'listening', agentName: 'pi' });
  });

  it('passes on when the agent was last seen', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith('/api/comments-json')
        ? reply({ threads: [] })
        : reply({
            count: 1,
            working: false,
            agentListening: false,
            agentName: 'pi',
            agentLastSeen: '2026-12-15T01:02:00.000Z',
          }),
    );

    expect(await getSessionStatus(session)).toMatchObject({
      agent: 'away',
      agentLastSeen: '2026-12-15T01:02:00.000Z',
    });
  });

  it('marks a review that does not answer as unreachable', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('ECONNREFUSED'));

    expect(await getSessionStatus(session)).toMatchObject({
      reachable: false,
      yourTurn: 0,
      agent: 'away',
    });
  });
});
