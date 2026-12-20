import type { CommentThread, DiffChunk, DiffLine } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import { CommentBodyRenderer } from '../components/CommentBodyRenderer';

import { placeOf } from './CommentSheet';
import { Block, CodeLines, type SyntaxTheme } from './ui';

/** Changes in one file, with the comments on them under their lines. */
export function FileStep({
  path,
  chunks,
  threads,
  syntaxTheme,
  isCondensed,
  onTap,
}: {
  path: string;
  chunks: DiffChunk[];
  threads: CommentThread[];
  syntaxTheme?: SyntaxTheme;
  isCondensed?: boolean;
  onTap: (line: DiffLine) => void;
}) {
  const messagesOn = (line: DiffLine) => {
    const { side, number } = placeOf(line);
    return threads
      .filter((thread) => {
        const at = Array.isArray(thread.line) ? thread.line[1] : thread.line;
        return thread.file === path && (thread.side ?? 'new') === side && at === number;
      })
      .flatMap((thread) => thread.messages);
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
        messagesOn(line).map((message) => (
          <div
            key={message.id}
            className={`border-l-4 bg-github-bg-secondary p-3 font-sans text-base ${
              isReviewer(message.author) ? 'border-github-warning' : 'border-[#a371f7]'
            }`}
          >
            <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
          </div>
        ))
      }
    />
  ));
}
