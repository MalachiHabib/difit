import type { RoundContent, ThreadHistory } from '../utils/rounds';
import type { Message } from '../../review/model';
import { lazy, Suspense } from 'react';

import type { DiffLine } from '../../types/diff';
import { CommentBodyRenderer } from '../components/comments/CommentBodyRenderer';
import { DeleteButton } from '../components/DeleteButton';
import { useAskChunks } from '../hooks/useAskChunks';
import { viewIdsOf } from '../components/rounds/RoundParts';
import { viewsNamed, type Ask, type FollowUp } from '../utils/askReview';
import { isAgentStarted } from '../utils/threadTurn';

import { CodeLines } from '../components/CodeLines';
import { Block, type SyntaxTheme } from './ui';

const InlineDiagram = lazy(() => import('../widgets/InlineDiagram'));

/** What you asked, what came back, and the code it changed. */
export function AskStep({
  ask,
  content,
  history,
  syntaxTheme,
  followUp,
  diagrams = '',
  isLatest,
  onTap,
  onRemoveMessage,
}: {
  ask: Ask;
  content: RoundContent;
  history: ThreadHistory | undefined;
  syntaxTheme?: SyntaxTheme;
  followUp: FollowUp | undefined;
  /** The diagrams as the round left them. */
  diagrams?: string;
  isLatest: boolean;
  onTap: (line: DiffLine) => void;
  onRemoveMessage: (messageId: string) => void;
}) {
  const { part } = ask;
  const file = part.thread.file;
  const { chunks } = useAskChunks(ask, content, history);
  const known = viewIdsOf(diagrams);
  // Only what the reply points at: a phone has no room for diagrams nobody mentioned.
  const views = part.replies
    .flatMap((reply) => viewsNamed(reply.body, known))
    .filter((id, index, all) => all.indexOf(id) === index);
  // Your part of a thread the agent started is an answer, so it needs what it answers.
  const opening = isAgentStarted(part.thread) ? part.thread.messages[0] : undefined;
  const hasCode = chunks !== null && chunks.length > 0;
  const said = (message: Message) => (
    <div key={message.id} className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
      </div>
      <DeleteButton
        isLarge
        label="Delete comment"
        question={message.id === part.thread.messages[0]?.id ? 'Delete the thread?' : 'Delete?'}
        onDelete={() => onRemoveMessage(message.id)}
      />
    </div>
  );
  return (
    <>
      {followUp && (
        <Block className="!bg-github-bg-tertiary">
          {followUp.messages.map((message) => (
            <p key={message.id}>{message.body}</p>
          ))}
        </Block>
      )}
      {opening && <div className="px-1 text-base text-github-text-primary">{said(opening)}</div>}
      <Block>{part.sent.map(said)}</Block>
      {part.replies.map((reply) => (
        <div key={reply.id} className="px-1 text-base text-github-text-primary">
          {said(reply)}
        </div>
      ))}
      {chunks?.map((chunk, index) => (
        <CodeLines
          key={index}
          lines={chunk.lines}
          file={file}
          syntaxTheme={syntaxTheme}
          onTap={onTap}
        />
      ))}
      {views.length > 0 && (
        <Suspense fallback={null}>
          {views.slice(0, 2).map((id) => (
            <InlineDiagram key={id} source={diagrams} viewId={id} isCurrent={isLatest} />
          ))}
        </Suspense>
      )}
      {!hasCode && part.replies.length === 0 && (
        <p className="text-base text-github-text-muted">Nothing changed here</p>
      )}
    </>
  );
}
