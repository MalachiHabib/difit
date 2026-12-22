import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WordHighlightProvider } from '../contexts/WordHighlightContext';
import type { RoundContent } from '../hooks/useRounds';

import { ChangedLines } from './Rounds';

const chunk = {
  header: '@@ -1,2 +1,2 @@',
  oldStart: 1,
  oldLines: 2,
  newStart: 1,
  newLines: 2,
  lines: [
    { type: 'normal', content: 'same', oldLineNumber: 1, newLineNumber: 1 },
    { type: 'delete', content: 'before', oldLineNumber: 2 },
    { type: 'add', content: 'after', newLineNumber: 2 },
  ],
};

const files = [{ path: 'a.ts', ranges: [{ start: 2, end: 2 }], added: 1, removed: 1 }];
const message = (id: string, body: string, author: string) => ({
  id,
  body,
  author,
  createdAt: '',
  updatedAt: '',
});
const sent = message('s', 'Rename this', 'User');
const reply = message('r', 'Renamed it', 'Agent');
const thread = {
  id: 't',
  file: 'a.ts',
  line: 2,
  createdAt: '',
  updatedAt: '',
  messages: [sent, reply],
};
const contents: RoundContent[] = [
  {
    round: { n: 1, sentAt: '' },
    threads: [{ thread, sent: [sent], replies: [reply] }],
    general: [],
    fromAgent: [],
  },
];
const histories = {
  t: {
    start: 2,
    end: 2,
    at: {},
    segments: [{ round: 1, added: 1, removed: 1, patch: '@@ -2 +2 @@' }],
  },
};

const show = (explained: boolean) => {
  const onOpen = vi.fn();
  const onLineClick = vi.fn();
  render(
    <WordHighlightProvider>
      <ChangedLines
        files={files}
        n={1}
        contents={contents}
        histories={explained ? histories : {}}
        roundDiffUrl="/api/rounds/1/diff"
        onOpen={onOpen}
      />
      <div data-file-path="a.ts">
        <table>
          <tbody>
            {[1, 2].map((n) => (
              <tr key={n} data-new-line={n} onClick={onLineClick}>
                <td data-testid={`gutter-${n}`} />
                <td data-testid={`code-${n}`} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WordHighlightProvider>,
  );
  return { onOpen, onLineClick };
};

describe('ChangedLines', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ files: [{ path: 'a.ts', chunks: [chunk] }] }))),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens what was said and changed from the bar, and its ask in the round', async () => {
    const { onOpen, onLineClick } = show(true);
    fireEvent.click(screen.getByTestId('gutter-2'));
    expect(await screen.findByText('Rename this')).toBeInTheDocument();
    expect(screen.getByText('Renamed it')).toBeInTheDocument();
    expect(onLineClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open in Round 1' }));
    expect(onOpen).toHaveBeenCalledWith(1, 't');
  });

  it('opens "Also changed" when no comment explains the change', async () => {
    const { onOpen } = show(false);
    fireEvent.click(screen.getByTestId('gutter-2'));
    fireEvent.click(await screen.findByRole('button', { name: 'Open in Round 1' }));
    expect(onOpen).toHaveBeenCalledWith(1, 'also');
  });

  it('closes from the same bar or Escape', () => {
    show(true);
    fireEvent.click(screen.getByTestId('gutter-2'));
    fireEvent.click(screen.getByTestId('gutter-2'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByTestId('gutter-2'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves the code and unmarked lines to the diff', () => {
    const { onLineClick } = show(true);
    fireEvent.click(screen.getByTestId('code-2'));
    fireEvent.click(screen.getByTestId('gutter-1'));
    expect(onLineClick).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
