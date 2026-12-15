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

  it('counts the questions waiting on you, the threads with the agent, and whether it is working', async () => {
    vi.mocked(fetch).mockImplementation((url) =>
      String(url).endsWith('/api/comments-json')
        ? reply({
            threads: [
              { messages: [{ author: 'Claude', body: 'Keep it?\n\n- (a) yes\n- (b) no' }] },
              { messages: [{ author: 'Claude', body: 'Start here.' }] },
              {
                messages: [
                  { author: 'Claude', body: 'Which?' },
                  { author: 'User', body: 'a' },
                ],
              },
              {
                messages: [
                  { author: 'User', body: 'rename' },
                  { author: 'Claude', body: 'Done.' },
                ],
              },
            ],
          })
        : reply({ count: 1, working: true, workingSince: '2026-12-15T01:05:00.000Z' }),
    );

    expect(await getSessionStatus(session)).toMatchObject({
      yourTurn: 1,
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
