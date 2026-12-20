import { ScanSearch } from 'lucide-react';
import { useContext, useState } from 'react';

import type { CommentThread, DiffFile, DiffLine } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import { CommentBodyRenderer } from '../components/CommentBodyRenderer';
import { LookContext } from '../contexts/LookContext';

import { BigButton, BigText, Block, CodeLines, Screen, Sheet, type SyntaxTheme } from './ui';

export type MobileFileProps = {
  file: DiffFile;
  /** Comments on this file. */
  threads: CommentThread[];
  /** Where it is in the change, like "2 of 7". */
  position: string;
  isViewed: boolean;
  syntaxTheme?: SyntaxTheme;
  onComment: (line: number, body: string, code: string, side: 'old' | 'new') => void;
  /** Marks it viewed and goes to the next file not viewed yet, or home after the last. */
  onDone: () => void;
  isLast: boolean;
  onBack: () => void;
};

const fileName = (path: string) => path.split('/').at(-1) ?? path;

/** The line a comment was left on and the side it counts on, as the thread records them. */
const placeOf = (line: DiffLine) =>
  line.type === 'delete'
    ? { side: 'old' as const, number: line.oldLineNumber }
    : { side: 'new' as const, number: line.newLineNumber };

/** One file's diff, a tap on a line to comment on it. */
export function MobileFile(props: MobileFileProps) {
  const { file, threads, syntaxTheme } = props;
  const [picked, setPicked] = useState<DiffLine | null>(null);

  const threadsOn = (line: DiffLine) => {
    const { side, number } = placeOf(line);
    return threads.filter((thread) => {
      const at = Array.isArray(thread.line) ? thread.line[1] : thread.line;
      return (thread.side ?? 'new') === side && at === number;
    });
  };

  return (
    <Screen
      title={fileName(file.path)}
      subtitle={props.position}
      onBack={props.onBack}
      footer={
        <BigButton tone="main" onClick={props.onDone}>
          {props.isLast ? 'Done' : 'Next file'}
        </BigButton>
      }
    >
      {file.chunks.length === 0 && <Block>Nothing to show</Block>}
      {file.chunks.map((chunk, index) => (
        <CodeLines
          key={index}
          lines={chunk.lines}
          file={file.path}
          syntaxTheme={syntaxTheme}
          onTap={setPicked}
          after={(line) =>
            threadsOn(line).map((thread) =>
              thread.messages.map((message) => (
                <div
                  key={message.id}
                  className={`border-l-4 bg-github-bg-secondary p-3 font-sans text-base ${
                    isReviewer(message.author) ? 'border-github-warning' : 'border-[#a371f7]'
                  }`}
                >
                  <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
                </div>
              )),
            )
          }
        />
      ))}
      {picked && (
        <CommentSheet
          line={picked}
          file={file.path}
          syntaxTheme={syntaxTheme}
          onClose={() => setPicked(null)}
          onComment={props.onComment}
        />
      )}
    </Screen>
  );
}

function CommentSheet({
  line,
  file,
  syntaxTheme,
  onClose,
  onComment,
}: {
  line: DiffLine;
  file: string;
  syntaxTheme?: SyntaxTheme;
  onClose: () => void;
  onComment: MobileFileProps['onComment'];
}) {
  const openLook = useContext(LookContext);
  const [text, setText] = useState('');
  const { side, number } = placeOf(line);
  const body = text.trim();

  return (
    <Sheet label="Comment" onClose={onClose}>
      <CodeLines lines={[line]} file={file} syntaxTheme={syntaxTheme} />
      <BigText
        autoFocus
        value={text}
        placeholder="What should change?"
        onChange={(event) => setText(event.target.value)}
      />
      <BigButton
        tone="main"
        disabled={!body || number === undefined}
        onClick={() => {
          if (number === undefined) return;
          onComment(number, body, line.content, side);
          onClose();
        }}
      >
        Add comment
      </BigButton>
      {openLook && line.type !== 'delete' && number !== undefined && (
        <BigButton
          tone="look"
          onClick={() => {
            openLook({ file, start: number, end: number }, body || undefined);
            onClose();
          }}
        >
          <ScanSearch size={20} /> Look closer
        </BigButton>
      )}
    </Sheet>
  );
}
