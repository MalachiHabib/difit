/** What a review's agent is doing: working on a send, waiting for the next one, or not there. */
export type AgentState = 'working' | 'listening' | 'away';

/** A review's send count and what its agent is doing, as the server reports it. */
export type ReviewSubmissions = {
  count: number;
  working: boolean;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string | null;
  agentListening?: boolean;
};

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
