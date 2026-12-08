import { describe, expect, it } from 'vitest';

import { formatCommitRequest } from './commitRequest';

describe('formatCommitRequest', () => {
  it('asks the agent to propose, with the reviewer notes', () => {
    const output = formatCommitRequest({
      status: 'requested',
      notes: 'mention the dead modules',
      message: '',
      send: 1,
    });

    expect(output).toContain('difit commit propose');
    expect(output).toContain('mention the dead modules');
    expect(output).not.toContain('Your last proposal');
  });

  it('shows the last proposal when the reviewer asks for changes', () => {
    const output = formatCommitRequest({
      status: 'requested',
      notes: 'shorter',
      message: 'ARCH-1: a long subject',
      send: 2,
    });

    expect(output).toContain('Your last proposal:\nARCH-1: a long subject');
  });

  it('gives the approved message', () => {
    const output = formatCommitRequest({
      status: 'approved',
      notes: '',
      message: 'ARCH-1: subject',
      send: 3,
    });

    expect(output).toContain('Commit and push with it:\n\nARCH-1: subject');
  });

  it('returns nothing while the reviewer is deciding, or with no request', () => {
    expect(
      formatCommitRequest({ status: 'proposed', notes: '', message: 'ARCH-1: x', send: 1 }),
    ).toBe('');
    expect(formatCommitRequest(null)).toBe('');
  });
});
