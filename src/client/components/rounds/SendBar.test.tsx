import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { CommentThread } from '../../../types/diff';
import { GENERAL_THREAD_PATH } from '../../../utils/commentFormatting';
import type { RoundThread } from '../../hooks/useRounds';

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
  drafts: overrides.drafts ?? [],
  onWholeComment: overrides.onWholeComment ?? vi.fn(async () => {}),
  onJump: overrides.onJump ?? vi.fn(),
  onRemove: overrides.onRemove ?? vi.fn(),
  onSend: overrides.onSend ?? vi.fn(async () => {}),
  looks: overrides.looks ?? [],
  onLook: overrides.onLook ?? vi.fn(),
  commitVersion: overrides.commitVersion ?? null,
});

describe('SendBar', () => {
  it('commits a change you had nothing to say about, and sends one you did', async () => {
    const repo = { branch: 'main', isDirty: true, canPush: false, isPushed: false };
    const request = { send: 1, status: 'requested' };
    const answer = (body: object) => ({ ok: true, json: async () => body }) as Response;
    vi.mocked(global.fetch).mockImplementation(async (url) =>
      answer(String(url).endsWith('/request') ? { request, repo } : { request: null, repo }),
    );
    const { rerender } = render(<SendBar {...makeProps({ commitVersion: '1' })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Commit' }));
    expect(await screen.findByText('Writing the commit message…')).toBeInTheDocument();

    const drafts = [makeDraft(makeThread('a', 'a.ts', 'rename this'))];
    rerender(<SendBar {...makeProps({ commitVersion: '1', drafts })} />);
    expect(screen.getByRole('button', { name: /Send/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Commit' })).not.toBeInTheDocument();
  });

  it('shows only its name and a disabled Send when nothing is written', () => {
    render(<SendBar {...makeProps()} />);

    expect(screen.getByText('Next round')).toBeInTheDocument();
    expect(screen.queryByText(/then Send/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Send/ })).toBeDisabled();
  });

  it('goes back to an open design conversation and says when it has an answer', () => {
    const look = {
      id: 'k1',
      file: 'src/cache.ts',
      start: 4,
      end: 9,
      name: 'readCache',
      messages: [
        { id: 'm1', from: 'reviewer' as const, body: 'why?', at: '' },
        { id: 'm2', from: 'agent' as const, body: 'because', at: '' },
      ],
    };
    const onLook = vi.fn();
    render(<SendBar {...makeProps({ looks: [look], onLook })} />);

    fireEvent.click(screen.getByRole('button', { name: /readCache.*answered/ }));
    expect(onLook).toHaveBeenCalledWith(look);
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
