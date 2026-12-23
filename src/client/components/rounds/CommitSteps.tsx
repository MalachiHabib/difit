import { ArrowUp, GitCommitHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { CommitState } from '../../../review/commitRequest';

type Props = {
  state: CommitState;
  isBusy: boolean;
  onAct: (step: 'request' | 'approve' | 'push', message?: string) => Promise<void>;
};

/** What the end of the review says. If nothing is committed or pushed, returns undefined. */
export function commitHeading({ request, repo }: CommitState): string | undefined {
  const isCommitted = request?.status === 'committed' || request?.status === 'pushing';
  if (!repo || (request && !isCommitted)) return undefined;
  if (isCommitted) return repo.isPushed ? 'Pushed' : 'Committed';
  return !repo.isDirty && repo.canPush ? 'Committed' : undefined;
}

/** The one next step to finish the work: ask for a commit, approve its message, then push. */
export function CommitSteps({ state: { request, repo }, isBusy, onAct }: Props) {
  if (!repo) return null;
  switch (request?.status) {
    case 'requested':
      return <StepButton disabled>Writing the commit message…</StepButton>;
    case 'proposed':
      return (
        <ApproveMessage
          key={request.send}
          proposed={request.message}
          isBusy={isBusy}
          onApprove={(message) => onAct('approve', message)}
        />
      );
    case 'approved':
      return <StepButton disabled>Committing…</StepButton>;
    case 'pushing':
      return <StepButton disabled>Pushing…</StepButton>;
  }
  if (repo.isDirty && request?.status !== 'committed') {
    return (
      <StepButton disabled={isBusy} onClick={() => void onAct('request')}>
        <GitCommitHorizontal size={16} /> Commit
      </StepButton>
    );
  }
  if (!repo.canPush) return null;
  return (
    <div className="space-y-3 text-center">
      <p className="text-sm text-github-text-primary">
        Push <span className="font-mono">{repo.branch}</span>?
      </p>
      <StepButton disabled={isBusy} onClick={() => void onAct('push')}>
        <ArrowUp size={16} /> Push
      </StepButton>
    </div>
  );
}

function ApproveMessage({
  proposed,
  isBusy,
  onApprove,
}: {
  proposed: string;
  isBusy: boolean;
  onApprove: (message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState(proposed);
  const canApprove = !isBusy && message.trim() !== '';
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canApprove) void onApprove(message);
      }}
    >
      <textarea
        aria-label="Commit message"
        value={message}
        rows={Math.min(20, Math.max(4, message.split('\n').length + 1))}
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        className="w-full resize-y rounded-lg border border-github-border bg-github-bg-secondary px-3 py-2 font-mono text-[13px] leading-6 text-github-text-primary focus:border-github-accent focus:outline-none"
      />
      <StepButton type="submit" disabled={!canApprove}>
        <GitCommitHorizontal size={16} /> Approve
      </StepButton>
    </form>
  );
}

function StepButton({
  children,
  disabled,
  type = 'button',
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-github-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:bg-github-bg-tertiary disabled:text-github-text-muted"
    >
      {children}
    </button>
  );
}
