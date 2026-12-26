import { useEffect, useRef } from 'react';

import type { AgentState } from '../../review/agentStatus';
import { isWaiting } from '../../review/looks';
import type { Look } from '../../review/model';
import { CommentBodyRenderer } from '../comments/CommentBodyRenderer';
import type { AppearanceSettings } from '../settings/appearanceSettings';

export const NO_AGENT = 'No agent is connected yet; it will get your question when one joins.';

const WAITING: Record<AgentState, string> = {
  working: 'The agent is busy. It answers as soon as it can.',
  listening: 'Asked.',
  away: NO_AGENT,
};

export const answerOf = (look: Look | undefined) => {
  const last = look?.messages.at(-1);
  return last?.from === 'agent' ? last : undefined;
};

type Props = {
  look: Look | undefined;
  agent: AgentState;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
};

export function LookMessages({ look, agent, syntaxTheme }: Props) {
  const last = useRef<HTMLLIElement>(null);
  const count = look?.messages.length ?? 0;
  useEffect(() => {
    if (count > 0) last.current?.scrollIntoView({ block: 'start' });
  }, [count]);

  if (!look || count === 0) return null;
  return (
    <ol className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
      {look.messages.map((message, index) => (
        <li
          key={message.id}
          ref={index === count - 1 ? last : undefined}
          className={
            message.from === 'reviewer'
              ? 'ml-8 rounded-lg bg-github-bg-tertiary px-3 py-2'
              : 'min-w-0'
          }
        >
          <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
        </li>
      ))}
      {isWaiting(look) && (
        <li role="status" className="text-xs text-github-text-muted">
          {WAITING[agent]}
        </li>
      )}
    </ol>
  );
}
