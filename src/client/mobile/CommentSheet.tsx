import { ScanSearch } from 'lucide-react';
import { useState } from 'react';

import type { DiffLine } from '../../types/diff';

import { CodeLines } from '../components/CodeLines';
import { BigButton, BigText, Sheet, type SyntaxTheme } from './ui';

/** The line a comment was left on and the side it counts on, as the thread records them. */
export const placeOf = (line: DiffLine) =>
  line.type === 'delete'
    ? { side: 'old' as const, number: line.oldLineNumber }
    : { side: 'new' as const, number: line.newLineNumber };

/** Says something about a step, or about one line of it. */
export function CommentSheet({
  line,
  file = '',
  syntaxTheme,
  onClose,
  onAdd,
  onLook,
}: {
  line?: DiffLine;
  file?: string;
  syntaxTheme?: SyntaxTheme;
  onClose: () => void;
  onAdd: (body: string) => Promise<void>;
  /** Looks closer instead, with what you typed as the first question. */
  onLook?: (question?: string) => void;
}) {
  const [text, setText] = useState('');
  const [state, setState] = useState<'writing' | 'saving' | 'failed'>('writing');
  const body = text.trim();
  const add = async () => {
    setState('saving');
    try {
      await onAdd(body);
      onClose();
    } catch {
      setState('failed');
    }
  };
  return (
    <Sheet label="Comment" onClose={onClose}>
      {line && <CodeLines lines={[line]} file={file} syntaxTheme={syntaxTheme} />}
      <BigText
        autoFocus
        value={text}
        placeholder="What should change?"
        onChange={(event) => setText(event.target.value)}
      />
      {state === 'failed' && (
        <p role="alert" className="text-sm text-github-danger">
          Didn't save. Try again.
        </p>
      )}
      <BigButton tone="main" disabled={!body || state === 'saving'} onClick={() => void add()}>
        Add comment
      </BigButton>
      {onLook && (
        <BigButton
          tone="look"
          onClick={() => {
            onLook(body || undefined);
            onClose();
          }}
        >
          <ScanSearch size={20} /> Look closer
        </BigButton>
      )}
    </Sheet>
  );
}
