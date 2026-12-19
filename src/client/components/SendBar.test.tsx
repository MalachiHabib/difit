import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import type { Round, RoundThread } from '../hooks/useRounds';

import { SendBar } from './SendBar';

type Props = ComponentProps<typeof SendBar>;

const makeThread = (id: string, file: string, body: string): CommentThread => ({
  id,
  file,
  line: 12,
  side: 'new',
  createdAt: '2026-01-01T09:00:00Z',
  updatedAt: '2026-01-01T09:00:00Z',
  messages: [
    {
      id: `message-${id}`,
      body,
      author: 'User',
      createdAt: '2026-01-01T09:00:00Z',
      updatedAt: '2026-01-01T09:00:00Z',
    },
  ],
});

const makeDraft = (thread: CommentThread): RoundThread => ({
  thread,
  sent: thread.messages,
  replies: [],
});

const makeProps = (overrides: Partial<Props> = {}): Props => ({
  rounds: overrides.rounds ?? [],
  drafts: overrides.drafts ?? [],
  onWholeComment: overrides.onWholeComment ?? vi.fn(async () => {}),
  onJump: overrides.onJump ?? vi.fn(),
  onRemove: overrides.onRemove ?? vi.fn(),
  onSend: overrides.onSend ?? vi.fn(async () => {}),
});

describe('SendBar', () => {
  it('says nothing has been sent and disables Send when there are no rounds or drafts', () => {
    render(<SendBar {...makeProps()} />);

    expect(screen.getByText('Nothing sent yet')).toBeInTheDocument();
    expect(screen.getByText(/answers as Round 1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Send/ })).toBeDisabled();
  });

  it('announces the next round number after a round with notes', () => {
    const rounds: Round[] = [
      {
        n: 1,
        sentAt: '2026-01-01T10:00:00Z',
        notes: [{ body: 'x', at: '' }],
      },
    ];

    render(<SendBar {...makeProps({ rounds })} />);

    expect(screen.getByText(/Round 2/)).toBeInTheDocument();
  });

  it('says the agent answer opens as the latest round while waiting on notes', () => {
    const rounds: Round[] = [{ n: 1, sentAt: '2026-01-01T10:00:00Z' }];

    render(<SendBar {...makeProps({ rounds })} />);

    expect(screen.getByText(/The agent's answer opens here as Round 1/)).toBeInTheDocument();
  });

  it('summarizes drafts and lets you jump to or remove one', () => {
    const lineThread = makeThread('line-thread', 'src/app.ts', 'Fix this line');
    const wholeThread = makeThread('whole-thread', GENERAL_THREAD_PATH, 'General note');
    const onJump = vi.fn();
    const onRemove = vi.fn();

    render(
      <SendBar
        {...makeProps({
          drafts: [makeDraft(lineThread), makeDraft(wholeThread)],
          onJump,
          onRemove,
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /1 line comment, 1 on the whole change/ }));

    const lineItem = screen.getByText('Fix this line').closest('li');
    if (!lineItem) throw new Error('Expected the line draft to render in the list');
    const removeButton = within(lineItem as HTMLElement).getByRole('button', {
      name: 'Remove this comment',
    });
    fireEvent.click(removeButton);
    expect(onRemove).toHaveBeenCalledWith('line-thread', 'message-line-thread');

    fireEvent.click(screen.getByRole('button', { name: /Fix this line/ }));
    expect(onJump).toHaveBeenCalledWith(lineThread);
  });

  it('sends once on Cmd+Enter when there are drafts', async () => {
    const onSend = vi.fn(async () => {});
    const draft = makeDraft(makeThread('line-thread', 'src/app.ts', 'Fix this line'));

    render(<SendBar {...makeProps({ drafts: [draft], onSend })} />);

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });

    await waitFor(() => {
      expect(onSend).toHaveBeenCalledTimes(1);
    });
  });

  it('does not send on Cmd+Enter without drafts', () => {
    const onSend = vi.fn(async () => {});

    render(<SendBar {...makeProps({ onSend })} />);

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not send on Cmd+Enter from inside a textarea', async () => {
    const onSend = vi.fn(async () => {});
    const draft = makeDraft(makeThread('line-thread', 'src/app.ts', 'Fix this line'));

    render(
      <>
        <textarea aria-label="Comment" />
        <SendBar {...makeProps({ drafts: [draft], onSend })} />
      </>,
    );

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Comment' }), {
      key: 'Enter',
      metaKey: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onSend).not.toHaveBeenCalled();
  });
});
