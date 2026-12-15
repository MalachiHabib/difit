import { describe, expect, it, vi } from 'vitest';

import { agentHeaders, detectAgentName, formatElapsed, getAgentState } from './agentStatus';

describe('getAgentState', () => {
  it('is working while a send is being worked on, even if no agent is polling', () => {
    expect(getAgentState({ working: true, agentListening: false })).toBe('working');
  });

  it('is listening when an agent is waiting for the next send', () => {
    expect(getAgentState({ working: false, agentListening: true })).toBe('listening');
  });

  it('is away when no agent is working or waiting', () => {
    expect(getAgentState({ working: false, agentListening: false })).toBe('away');
  });
});

describe('formatElapsed', () => {
  const now = Date.parse('2026-12-15T02:00:00.000Z');

  it('formats seconds, minutes and hours', () => {
    expect(formatElapsed('2026-12-15T01:59:15.000Z', now)).toBe('45s');
    expect(formatElapsed('2026-12-15T01:57:00.000Z', now)).toBe('3m');
    expect(formatElapsed('2026-12-15T00:00:00.000Z', now)).toBe('2h');
  });
});

describe('detectAgentName', () => {
  it('uses AI_AGENT when set', () => {
    expect(detectAgentName({ AI_AGENT: 'pi' })).toBe('pi');
  });

  it('falls back to claude when only CLAUDECODE is set', () => {
    expect(detectAgentName({ CLAUDECODE: '1' })).toBe('claude');
  });

  it('is undefined when nothing identifies the agent', () => {
    expect(detectAgentName({})).toBeUndefined();
  });
});

describe('agentHeaders', () => {
  it('names the agent when one is running this process', () => {
    expect(agentHeaders('pi')).toEqual({ 'x-difit-agent': 'pi' });
  });

  it('is empty when nothing identifies the agent', () => {
    vi.stubEnv('AI_AGENT', '');
    vi.stubEnv('CLAUDECODE', '');
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', '');
    try {
      expect(agentHeaders()).toEqual({});
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
