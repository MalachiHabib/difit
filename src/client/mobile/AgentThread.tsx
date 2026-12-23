import type { CommentThread } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import { CommentBodyRenderer } from '../components/comments/CommentBodyRenderer';
import { DeleteButton } from '../components/DeleteButton';

import { BigButton, Block, type SyntaxTheme } from './ui';

/** A thread the agent started, in full. Without `onReply`, the screen around it has the button. */
export function AgentThread({
  thread,
  syntaxTheme,
  onReply,
  onRemoveMessage,
}: {
  thread: CommentThread;
  syntaxTheme?: SyntaxTheme;
  onReply?: () => void;
  onRemoveMessage: (threadId: string, messageId: string) => void;
}) {
  return (
    <Block className="space-y-3">
      {thread.messages.map((message, index) => (
        <div
          key={message.id}
          className={`flex items-start gap-2 border-l-4 pl-3 ${
            isReviewer(message.author) ? 'border-github-warning' : 'border-[#a371f7]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
          </div>
          <DeleteButton
            isLarge
            label="Delete comment"
            question={index === 0 && thread.messages.length > 1 ? 'Delete the thread?' : 'Delete?'}
            onDelete={() => onRemoveMessage(thread.id, message.id)}
          />
        </div>
      ))}
      {onReply && <BigButton onClick={onReply}>Reply</BigButton>}
    </Block>
  );
}
