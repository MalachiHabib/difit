import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Look } from '../../review/model';
import { WordHighlightProvider } from '../syntax/WordHighlightContext';

import { TalkBar } from './TalkBar';

type Props = ComponentProps<typeof TalkBar>;

const answered: Look = {
  id: 'k1',
  file: 'src/cache.ts',
  start: 4,
  end: 4,
  messages: [
    { id: 'm1', from: 'reviewer', body: 'why a cache?', at: '' },
    { id: 'm2', from: 'agent', body: 'It saves a query.', at: '' },
  ],
};

const show = (overrides: Partial<Props> = {}) => {
  const props: Props = {
    spot: { file: 'src/cache.ts', start: 4, end: 4 },
    look: undefined,
    agent: 'listening',
    opened: 1,
    onAsk: vi.fn(async () => true),
    onBuild: vi.fn(),
    onDrop: vi.fn(),
    onClose: vi.fn(),
    onLookAround: vi.fn(),
    ...overrides,
  };
  const bar = (changes: Partial<Props> = {}) => (
    <WordHighlightProvider>
      <TalkBar {...props} {...changes} />
    </WordHighlightProvider>
  );
  const { rerender } = render(bar());
  return { ...props, change: (changes: Partial<Props>) => rerender(bar(changes)) };
};

const type = (value: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });

describe('TalkBar', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('is ready to type in, and sends with Enter', async () => {
    const { onAsk } = show();
    const box = screen.getByRole('textbox');
    expect(box).toHaveFocus();
    type('why a cache?');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onAsk).toHaveBeenCalledWith('why a cache?');
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('keeps your words when you point it at another line', () => {
    const { change } = show();
    type('why?');
    screen.getByRole('textbox').blur();
    change({ spot: { file: 'src/routes.ts', start: 8, end: 9 }, opened: 2 });
    expect(screen.getByText('routes.ts:8-9')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('why?');
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('keeps your words when the message does not go out', async () => {
    show({ onAsk: vi.fn(async () => false) });
    type('why?');
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('why?');
  });

  it('shows the answer and builds it with a last note', () => {
    const { onBuild } = show({ look: answered });
    expect(screen.getByText('It saves a query.')).toBeInTheDocument();
    type('keep the name');
    fireEvent.click(screen.getByRole('button', { name: /Build this/ }));
    expect(onBuild).toHaveBeenCalledWith('m2', 'keep the name');
  });

  it('takes a half-written message along to look around', () => {
    const { onLookAround } = show();
    type('is this');
    fireEvent.click(screen.getByRole('button', { name: /Look around/ }));
    expect(onLookAround).toHaveBeenCalledWith('is this');
  });

  it('keeps a half-written message on Escape, and says so', () => {
    const { onClose } = show();
    type('why?');
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent("Your message isn't sent yet");
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on Escape, and lets the page keep its own keys', () => {
    const onPageKey = vi.fn();
    window.addEventListener('keydown', onPageKey);
    const { onClose } = show();
    fireEvent.keyDown(document.body, { key: 'j' });
    window.removeEventListener('keydown', onPageKey);
    expect(onPageKey).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
