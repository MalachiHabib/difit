import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AgentPresence } from './agentPresence';
import { getAgentState } from './agentStatus';

let agent: AgentPresence;
const state = () => getAgentState(agent.state(0));

beforeEach(() => {
  vi.useFakeTimers();
  agent = new AgentPresence();
});
afterEach(() => {
  vi.useRealTimers();
});

it('works on a send from listening until it reports idle', () => {
  agent.notePoll('pi');
  expect(state()).toBe('listening');
  agent.wake();
  expect(state()).toBe('working');
  expect(agent.state(0)).toMatchObject({ count: 1, agentName: 'pi' });
  agent.markIdle();
  expect(state()).toBe('listening');
});

it('is away once it stops polling, and a send then finds nobody', () => {
  agent.notePoll('');
  vi.advanceTimersByTime(5000);
  expect(state()).toBe('away');
  agent.wake();
  expect(state()).toBe('away');
});

it('is at work on any call it makes, unless it is waiting on the reviewer', () => {
  agent.notePoll('pi');
  agent.noteCall('pi');
  expect(state()).toBe('listening');
  vi.advanceTimersByTime(5000);
  agent.noteCall('pi');
  expect(state()).toBe('working');
});

it('stops showing as working once it has been quiet for a while', () => {
  agent.noteCall('pi');
  vi.advanceTimersByTime(3 * 60_000 - 1);
  expect(state()).toBe('working');
  vi.advanceTimersByTime(1);
  expect(state()).toBe('away');
});
