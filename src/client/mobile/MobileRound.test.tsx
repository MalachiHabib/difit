import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommentThread } from '../../types/diff';
import { WordHighlightProvider } from '../contexts/WordHighlightContext';
import { LookContext } from '../contexts/LookContext';
import { useAskMarks } from '../hooks/useAskMarks';
import type { Round, ThreadHistory } from '../hooks/useRounds';

import { MobileRound } from './MobileRound';
import type { MobileReviewProps } from './types';

const rounds: Round[] = [{ n: 1, sentAt: '2026-01-02T00:00:00Z', doneAt: '2026-01-03T00:00:00Z' }];

const thread = (id: string, file: string, line: number, body: string, reply?: string) =>
  ({
    id,
    file,
    line,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    messages: [
      {
        id: `${id}-m`,
        body,
        author: 'User',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      ...(reply
        ? [
            {
              id: `${id}-r`,
              body: reply,
              author: 'Agent',
              createdAt: '2026-01-04T00:00:00Z',
              updatedAt: '2026-01-04T00:00:00Z',
            },
          ]
        : []),
    ],
  }) satisfies CommentThread;

const threads = [
  thread('a', 'a.ts', 3, 'rename this', 'Renamed it.'),
  thread('b', 'b.ts', 5, 'why a loop?', 'It keeps order.'),
];

const histories: Record<string, ThreadHistory> = {
  a: { start: 3, end: 3, segments: [], at: { 1: { start: 3, end: 3 } } },
  b: { start: 5, end: 5, segments: [], at: { 1: { start: 5, end: 5 } } },
};

const base = (overrides: Partial<MobileReviewProps>) =>
  ({
    title: 'x',
    files: [],
    viewedFiles: new Set(),
    onToggleViewed: vi.fn(),
    threads,
    rounds,
    histories,
    diagramSource: undefined,
    alsoChanged: null,
    round: 1,
    onRound: vi.fn(),
    reviewKey: 'round-test',
    onLineComment: vi.fn(),
    onWholeComment: vi.fn(),
    onReply: vi.fn(async () => {}),
    onRemoveMessage: vi.fn(),
    onSend: vi.fn(async () => {}),
    looks: [],
    onOpenLook: vi.fn(),
    look: null,
    commitVersion: '1',
    onFullView: vi.fn(),
    ...overrides,
  }) satisfies MobileReviewProps;

function Harness({ props, onBack }: { props: MobileReviewProps; onBack: () => void }) {
  const marks = useAskMarks(props.reviewKey);
  return <MobileRound {...props} n={1} marks={marks} onBack={onBack} send={null} />;
}

const show = (overrides: Partial<MobileReviewProps> = {}, onBack = vi.fn()) => {
  const props = base(overrides);
  render(
    <WordHighlightProvider>
      <Harness props={props} onBack={onBack} />
    </WordHighlightProvider>,
  );
  return { props, onBack };
};

describe('MobileRound', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(global.fetch).mockResolvedValue({ ok: false } as Response);
  });

  it('opens on the first open ask and moves on when it looks right', () => {
    show();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Renamed it.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByText('It keeps order.')).toBeInTheDocument();
  });

  it('goes back to the list, and from there to any ask, to undo one', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /rename this.*/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Looks right' })).toBeInTheDocument();
  });

  it('ends on the last page, with Done, once every ask is settled', () => {
    const { onBack } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    fireEvent.click(screen.getByRole('button', { name: 'Looks right' }));
    expect(screen.queryByText('2 of 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Still out')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('opens on the first ask not settled and shows what was marked', () => {
    localStorage.setItem('difit.askMarks', JSON.stringify({ 'round-test': { '1:a': 'ok' } }));
    show();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByText('It keeps order.')).toBeInTheDocument();
  });

  it('says nothing changed when an ask has no reply and no code', () => {
    show({ threads: [thread('a', 'a.ts', 3, 'rename this')] });
    expect(screen.getByText('Nothing changed here')).toBeInTheDocument();
  });

  it('sends a follow up and marks the ask', async () => {
    const { props } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Follow up' }));
    fireEvent.change(screen.getByPlaceholderText('What should change?'), {
      target: { value: 'use a map' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(props.onReply).toHaveBeenCalledWith('a', 'use a map'));
    await screen.findByText('2 of 2');
  });

  it('looks closer at lines that still exist', () => {
    const openLook = vi.fn();
    const props = base({});
    render(
      <WordHighlightProvider>
        <LookContext.Provider value={openLook}>
          <Harness props={props} onBack={vi.fn()} />
        </LookContext.Provider>
      </WordHighlightProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Look closer' }));
    expect(openLook).toHaveBeenCalledWith({ file: 'a.ts', start: 3, end: 3 });
  });
});
