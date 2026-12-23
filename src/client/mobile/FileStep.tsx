import type { CommentThread } from '../types';
import type { DiffChunk, DiffLine } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import { CommentBodyRenderer } from '../components/comments/CommentBodyRenderer';
import { DeleteButton } from '../components/DeleteButton';

import { placeOf } from './CommentSheet';
import { CodeLines } from '../components/CodeLines';
import { Block, type SyntaxTheme } from './ui';

/** Changes in one file, with the comments on them under their lines. */
export function FileStep({
  path,
  chunks,
  threads,
  syntaxTheme,
  isCondensed,
  onTap,
  onRemoveMessage,
}: {
  path: string;
  chunks: DiffChunk[];
  threads: CommentThread[];
  syntaxTheme?: SyntaxTheme;
  isCondensed?: boolean;
  onTap: (line: DiffLine) => void;
  onRemoveMessage: (threadId: string, messageId: string) => void;
}) {
  const messagesOn = (line: DiffLine) => {
    const { side, number } = placeOf(line);
    return threads
      .filter((thread) => {
        const at = Array.isArray(thread.line) ? thread.line[1] : thread.line;
        return thread.file === path && (thread.side ?? 'new') === side && at === number;
      })
      .flatMap((thread) =>
        thread.messages.map((message, index) => ({ thread, message, isRoot: index === 0 })),
      );
  };
  if (chunks.length === 0) return <Block>Nothing to show</Block>;
  return chunks.map((chunk, index) => (
    <CodeLines
      key={index}
      lines={chunk.lines}
      file={path}
      syntaxTheme={syntaxTheme}
      isCondensed={isCondensed}
      onTap={onTap}
      after={(line) =>
        messagesOn(line).map(({ thread, message, isRoot }) => (
          <div
            key={message.id}
            className={`flex items-start gap-2 border-l-4 bg-github-bg-secondary p-3 font-sans text-base ${
              isReviewer(message.author) ? 'border-github-warning' : 'border-[#a371f7]'
            }`}
          >
            <div className="min-w-0 flex-1">
              <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
            </div>
            <DeleteButton
              isLarge
              label="Delete comment"
              question={isRoot && thread.messages.length > 1 ? 'Delete the thread?' : 'Delete?'}
              onDelete={() => onRemoveMessage(thread.id, message.id)}
            />
          </div>
        ))
      }
    />
  ));
}
