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
      message: 'feat: a long subject',
      send: 2,
    });

    expect(output).toContain('Your last proposal:\nfeat: a long subject');
  });

  it('gives the approved message', () => {
    const output = formatCommitRequest({
      status: 'approved',
      notes: '',
      message: 'feat: subject',
      send: 3,
    });

    expect(output).toContain("Don't push");
    expect(output.endsWith('\n\nfeat: subject')).toBe(true);
  });

  it('says to push only once the reviewer has', () => {
    const request = { notes: '', message: 'feat: subject', send: 4 };

    expect(formatCommitRequest({ ...request, status: 'committed' })).toBe('');
    expect(formatCommitRequest({ ...request, status: 'pushing' })).toContain(
      'The reviewer said to push.',
    );
  });

  it('returns nothing while the reviewer is deciding, or with no request', () => {
    expect(
      formatCommitRequest({ status: 'proposed', notes: '', message: 'feat: x', send: 1 }),
    ).toBe('');
    expect(formatCommitRequest(null)).toBe('');
  });
});
