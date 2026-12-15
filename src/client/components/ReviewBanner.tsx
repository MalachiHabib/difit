import { GitBranch } from 'lucide-react';

import { type AgentState, formatElapsed } from '../../utils/agentStatus';

type ReviewBannerProps = {
  repoName?: string;
  branch?: string;
  title?: string;
  description?: string;
  agentState?: AgentState;
  /** Name the agent gave for itself, like "pi" or "claude". */
  agentName?: string;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string;
  /** When the agent last called difit, as an ISO time. */
  agentLastSeen?: string;
  /** The review's colour, as a hue from 0 to 359. */
  hue?: number;
};

/** Gets a hue from 0 to 359 for a piece of text, the same every time. */
function hueOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 360;
}

/**
 * Shows which repository and branch the review is for, with its title, description and what the
 * agent is doing. If there is no branch or title, shows nothing.
 */
export function ReviewBanner({
  repoName,
  branch,
  title,
  description,
  agentState,
  agentName,
  workingSince,
  agentLastSeen,
  hue: reviewHue,
}: ReviewBannerProps) {
  if (!branch && !title) return null;
  const hue = reviewHue ?? hueOf(`${repoName ?? ''}:${branch ?? title ?? ''}`);
  const accent = `hsl(${hue}, 70%, 50%)`;
  const working = agentState === 'working';

  return (
    <div
      role="banner"
      aria-label="Review"
      className="relative flex items-center gap-4 overflow-hidden border-b border-github-border px-5 py-3"
      style={{
        borderLeft: `10px solid ${accent}`,
        backgroundColor: `hsla(${hue}, 70%, 50%, ${working ? 0.24 : 0.14})`,
      }}
    >
      {branch && (
        <span className="flex min-w-0 items-center gap-2 font-mono text-base">
          <GitBranch size={20} className="shrink-0" style={{ color: accent }} />
          {repoName && <span className="shrink-0 text-github-text-secondary">{repoName}</span>}
          {repoName && <span className="text-github-text-muted">/</span>}
          <span className="truncate font-bold text-github-text-primary">{branch}</span>
        </span>
      )}
      {title && (
        <span className="min-w-0 truncate text-base font-semibold text-github-text-primary">
          {title}
        </span>
      )}
      {description && (
        <span className="min-w-0 truncate text-sm text-github-text-secondary" title={description}>
          {description}
        </span>
      )}
      {agentState && (
        <AgentStatus
          state={agentState}
          name={agentName}
          since={workingSince}
          lastSeen={agentLastSeen}
          accent={accent}
        />
      )}
      {working && (
        <span
          aria-hidden="true"
          className="animate-agent-working absolute bottom-0 left-0 h-1 w-1/4 rounded-full"
          style={{ backgroundColor: accent }}
        />
      )}
    </div>
  );
}

const AWAY_HINT =
  'Working while the agent works, Waiting while it waits for your send with `difit comment wait`.';

function AgentStatus({
  state,
  name,
  since,
  lastSeen,
  accent,
}: {
  state: AgentState;
  name?: string;
  since?: string;
  lastSeen?: string;
  accent: string;
}) {
  const who = name ?? 'Agent';
  if (state === 'working') {
    return (
      <span
        role="status"
        title={who}
        className="ml-auto flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold text-white"
        style={{ backgroundColor: accent }}
      >
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
        Working{since ? ` · ${formatElapsed(since)}` : ''}
      </span>
    );
  }
  if (state === 'listening') {
    return (
      <span
        role="status"
        title={`${who} is waiting for your next send`}
        className="ml-auto flex shrink-0 items-center gap-2 text-sm text-github-text-secondary"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
        Waiting
      </span>
    );
  }
  return (
    <span
      role="status"
      title={lastSeen ? `${who} last seen ${formatElapsed(lastSeen)} ago. ${AWAY_HINT}` : AWAY_HINT}
      className="ml-auto flex shrink-0 items-center gap-2 rounded-full border border-yellow-500/60 px-3 py-1 text-sm text-yellow-600"
    >
      <span className="h-2.5 w-2.5 rounded-full bg-yellow-500" />
      Away
    </span>
  );
}
