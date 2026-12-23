import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { render } from '../api/testing';
import type { RepoState } from '../../git/repoState';
import type { CommitRequest } from '../../review/commitRequest';

import { commitHeading, CommitSteps } from './CommitSteps';

const repo = (over: Partial<RepoState> = {}): RepoState => ({
  branch: 'feature',
  isDirty: false,
  isPushed: false,
  canPush: true,
  ...over,
});
const request = (over: Partial<CommitRequest> = {}): CommitRequest => ({
  status: 'proposed',
  notes: '',
  message: 'feat: x',
  send: 2,
  ...over,
});

const renderSteps = (state: { request: CommitRequest | null; repo: RepoState | null }) => {
  const onAct = vi.fn().mockResolvedValue(undefined);
  const view = render(<CommitSteps state={state} isBusy={false} onAct={onAct} />);
  return { ...view, onAct };
};

describe('CommitSteps', () => {
  it('asks for a commit while there are changes, and not for a push', () => {
    const { onAct } = renderSteps({ request: null, repo: repo({ isDirty: true }) });

    expect(screen.queryByRole('button', { name: 'Push' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Commit' }));
    expect(onAct).toHaveBeenCalledWith('request');
  });

  it('approves the message as the reviewer left it', () => {
    const { onAct } = renderSteps({ request: request(), repo: repo({ isDirty: true }) });

    fireEvent.change(screen.getByLabelText('Commit message'), { target: { value: 'feat: y' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onAct).toHaveBeenCalledWith('approve', 'feat: y');
  });

  it('asks about the push once committed, even with other files left over', () => {
    const { onAct } = renderSteps({
      request: request({ status: 'committed' }),
      repo: repo({ isDirty: true }),
    });

    expect(onAct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Push' }));
    expect(onAct).toHaveBeenCalledWith('push');
  });

  it('offers nothing when there is nothing to push, or the review is not of the working tree', () => {
    const pushed = repo({ isPushed: true, canPush: false });
    expect(renderSteps({ request: null, repo: pushed }).container.innerHTML).toBe('');
    expect(renderSteps({ request: null, repo: null }).container.innerHTML).toBe('');
  });
});

describe('commitHeading', () => {
  it('says what git shows', () => {
    const committed = request({ status: 'committed' });
    const pushed = repo({ isPushed: true, canPush: false });

    expect(commitHeading({ request: null, repo: repo({ isDirty: true }) })).toBeUndefined();
    expect(commitHeading({ request: request(), repo: repo() })).toBeUndefined();
    expect(commitHeading({ request: committed, repo: repo() })).toBe('Committed');
    expect(commitHeading({ request: committed, repo: pushed })).toBe('Pushed');
  });
});
