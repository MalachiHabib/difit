import { Check, GitCommitHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { CommitRequest } from '../../utils/commitRequest';
import { useClickOutside } from '../hooks/useClickOutside';

const TEXTAREA =
  'w-full resize-y bg-github-bg-secondary border border-github-border rounded px-3 py-2 text-github-text-primary text-sm leading-6 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30';
const PRIMARY =
  'text-xs px-3 py-1.5 rounded font-medium bg-github-accent text-white border border-github-accent hover:bg-github-accent/85 disabled:opacity-50';
const SECONDARY =
  'text-xs px-3 py-1.5 rounded border border-github-border text-github-text-primary hover:bg-github-bg-tertiary disabled:opacity-50';

async function postCommit(path: string, body: Record<string, string>): Promise<CommitRequest> {
  const response = await fetch(`/api/commit/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return ((await response.json()) as { request: CommitRequest }).request;
}

/**
 * Shows a button that asks the agent to commit and push, and a panel to approve its proposed
 * message. If the agent has proposed a message, highlights the button until the reviewer answers.
 */
export function CommitPanel() {
  const [request, setRequest] = useState<CommitRequest | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useClickOutside(panelRef, () => setIsOpen(false));

  useEffect(() => {
    const poll = async () => {
      try {
        const response = await fetch('/api/commit');
        if (!response.ok) return;
        setRequest(((await response.json()) as { request: CommitRequest | null }).request);
      } catch {
        // The server is gone; the heartbeat already reports that.
      }
    };
    void poll();
    const interval = setInterval(() => void poll(), 2000);
    return () => clearInterval(interval);
  }, []);

  // a new proposal replaces whatever the reviewer had typed into the message
  useEffect(() => {
    if (request?.status === 'proposed') setMessage(request.message);
  }, [request?.status, request?.message]);

  const submit = async (path: string, body: Record<string, string>) => {
    setIsBusy(true);
    try {
      setRequest(await postCommit(path, body));
      setNotes('');
    } catch (error) {
      console.error('Failed to update the commit request:', error);
    } finally {
      setIsBusy(false);
    }
  };

  const isProposed = request?.status === 'proposed';

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`text-xs px-3 py-1.5 rounded flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
          isProposed
            ? 'border-github-accent text-github-accent font-medium'
            : 'border-github-border text-github-text-secondary hover:text-github-text-primary'
        }`}
        title="Ask the agent to commit and push"
      >
        <GitCommitHorizontal size={12} />
        {isProposed ? 'Review commit' : 'Commit'}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-[420px] bg-github-bg-primary border border-github-border rounded shadow-lg z-50 p-3 flex flex-col gap-2 text-sm text-github-text-primary">
          {request?.status === 'requested' && (
            <p className="text-github-text-secondary">
              Waiting for the agent to propose a message.
            </p>
          )}

          {isProposed && (
            <>
              <label className="text-xs font-medium" htmlFor="difit-commit-message">
                Proposed commit message
              </label>
              <textarea
                id="difit-commit-message"
                className={`${TEXTAREA} font-mono text-xs`}
                rows={Math.max(4, message.split('\n').length)}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                disabled={isBusy}
              />
              <div className="flex justify-end">
                <button
                  className={PRIMARY}
                  disabled={isBusy || !message.trim()}
                  onClick={() => void submit('approve', { message })}
                >
                  Approve and push
                </button>
              </div>
            </>
          )}

          {request?.status === 'approved' && (
            <p className="flex items-center gap-1.5 text-github-text-secondary">
              <Check size={12} />
              Approved. The agent is committing and pushing.
            </p>
          )}

          {request?.status !== 'requested' && (
            <>
              <label className="text-xs font-medium" htmlFor="difit-commit-notes">
                {isProposed ? 'Or ask for changes' : 'What should the commit say?'}
              </label>
              <textarea
                id="difit-commit-notes"
                className={TEXTAREA}
                rows={2}
                placeholder={isProposed ? 'What to change' : 'Optional'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isBusy}
              />
              <div className="flex justify-end">
                <button
                  className={isProposed ? SECONDARY : PRIMARY}
                  disabled={isBusy || (isProposed && !notes.trim())}
                  onClick={() => void submit('request', { notes })}
                >
                  {isProposed ? 'Ask for changes' : 'Ask agent to commit and push'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
