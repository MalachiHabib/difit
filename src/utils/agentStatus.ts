/** What a review's agent is doing: working on a send, waiting for the next one, or not there. */
export type AgentState = 'working' | 'listening' | 'away';

/** A review's send count and what its agent is doing, as the server reports it. */
export type ReviewSubmissions = {
  count: number;
  working: boolean;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string | null;
  /** When the reviewer last sent comments, as an ISO time. */
  lastSubmittedAt?: string | null;
  agentListening?: boolean;
  /** The name the agent gave for itself, like "pi" or "claude". */
  agentName?: string | null;
  /** When the agent last called difit, as an ISO time. */
  agentLastSeen?: string | null;
  /** Design questions no agent has picked up yet. */
  questions?: number;
};

/** Header CLI calls carry when they come from an agent, named with the agent, like "pi". */
export const AGENT_HEADER = 'x-difit-agent';

/**
 * Name of the agent running this process, from `AI_AGENT` (pi sets "pi", Claude Code sets its own
 * name), or "claude" when only `CLAUDECODE` is set.
 */
export function detectAgentName(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const name = env.AI_AGENT?.trim();
  if (name) return name;
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'claude';
  return undefined;
}

/** Headers marking a CLI call as an agent's, named with `name` or this process's agent. */
export function agentHeaders(name?: string): Record<string, string> {
  const agent = name?.trim() || detectAgentName();
  return agent ? { [AGENT_HEADER]: agent } : {};
}

/** Gets the agent's state from a review's submissions. Working wins over listening. */
export function getAgentState(
  submissions: Pick<ReviewSubmissions, 'working' | 'agentListening'>,
): AgentState {
  if (submissions.working) return 'working';
  return submissions.agentListening ? 'listening' : 'away';
}

/** Formats how long ago an ISO time was, like "45s", "3m" or "2h". */
export function formatElapsed(iso: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60)}h`;
}
