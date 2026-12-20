import { lazy, Suspense } from 'react';

import type { DiffLine } from '../../types/diff';
import { CommentBodyRenderer } from '../components/CommentBodyRenderer';
import { useAskChunks } from '../components/RoundAsks';
import { viewIdsOf } from '../components/RoundParts';
import type { RoundContent, ThreadHistory } from '../hooks/useRounds';
import { viewsNamed, type Ask, type FollowUp } from '../utils/askReview';

import { Block, CodeLines, type SyntaxTheme } from './ui';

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
}) {
  const { part } = ask;
  const file = part.thread.file;
  const { chunks } = useAskChunks(ask, content, history);
  const known = viewIdsOf(diagrams);
  // Only what the reply points at: a phone has no room for diagrams nobody mentioned.
  const views = part.replies
    .flatMap((reply) => viewsNamed(reply.body, known))
    .filter((id, index, all) => all.indexOf(id) === index);
  const hasCode = chunks !== null && chunks.length > 0;
  return (
    <>
      {followUp && (
        <Block className="!bg-github-bg-tertiary">
          {followUp.messages.map((message) => (
            <p key={message.id}>{message.body}</p>
          ))}
        </Block>
      )}
      <Block>
        <CommentBodyRenderer
          body={part.sent.map((m) => m.body).join('\n\n')}
          syntaxTheme={syntaxTheme}
        />
      </Block>
      {part.replies.map((reply) => (
        <div key={reply.id} className="px-1 text-base text-github-text-primary">
          <CommentBodyRenderer body={reply.body} syntaxTheme={syntaxTheme} />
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
