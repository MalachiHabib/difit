import type { CommitAsk } from './commitRequest.js';
import type { Comment, Look, LookSpot } from './model.js';

export type AgentState = 'working' | 'listening' | 'away';

export type ReviewSubmissions = {
  count: number;
  working: boolean;
  workingSince?: string | null;
  agentListening?: boolean;
  agentName?: string | null;
  questions?: number;
};

export type Handoff = {
  threads: Comment[];
  held: (LookSpot & { id: string })[];
  commit: CommitAsk | null;
};

export type TakenQuestions = { text: string; questions: Look[] };

export const AGENT_HEADER = 'x-reins-agent';

export function detectAgentName(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const name = env.AI_AGENT?.trim();
  if (name) return name;
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'claude';
  return undefined;
}

export function agentHeaders(): Record<string, string> {
  const agent = detectAgentName();
  return agent ? { [AGENT_HEADER]: agent } : {};
}

export function getAgentState(
  submissions: Pick<ReviewSubmissions, 'working' | 'agentListening'>,
): AgentState {
  if (submissions.working) return 'working';
  return submissions.agentListening ? 'listening' : 'away';
}
