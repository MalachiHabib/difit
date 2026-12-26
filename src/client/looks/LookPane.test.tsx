import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render } from '../api/testing';
import type { Look } from '../../review/model';

import { WordHighlightProvider } from '../syntax/WordHighlightContext';

import { LookPane } from './LookPane';

type Props = ComponentProps<typeof LookPane>;

const VIEWS: Record<string, object> = {
  'src/cache.ts': {
    file: 'src/cache.ts',
    start: 3,
    end: 5,
    name: 'readCache',
    code: 'function readCache() {\n  return get();\n}',
    usedBy: [{ file: 'src/routes.ts', line: 8, name: 'getOrder' }],
    uses: [],
  },
  'src/routes.ts': {
    file: 'src/routes.ts',
    start: 7,
    end: 9,
    name: 'getOrder',
    code: 'function getOrder() {\n  readCache();\n}',
    usedBy: [],
    uses: [],
  },
};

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

const show = async (overrides: Partial<Props> = {}) => {
  const props: Props = {
    spot: { file: 'src/cache.ts', start: 4, end: 4 },
    look: undefined,
    agent: 'listening',
    changedFiles: new Set(),
    version: 1,
    onAsk: vi.fn(async () => true),
    onBuild: vi.fn(),
    onDrop: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(
    <WordHighlightProvider>
      <LookPane {...props} />
    </WordHighlightProvider>,
  );
  await screen.findByText('readCache', { selector: 'p' });
  return props;
};

describe('LookPane', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.mocked(global.fetch).mockImplementation(async (url) => {
      const file = new URL(String(url), 'http://x').searchParams.get('file') ?? '';
      return Response.json(VIEWS[file]);
    });
  });

  it('walks to what uses the code and back', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /getOrder/ }));
    await screen.findByText('getOrder', { selector: 'p' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('readCache', { selector: 'p' });
  });

  it('asks with Enter, saying what was on screen', async () => {
    const { onAsk } = await show();
    fireEvent.click(screen.getByRole('button', { name: /getOrder/ }));
    await screen.findByText('getOrder', { selector: 'p' });
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'is this needed?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onAsk).toHaveBeenCalledWith('is this needed?', 'src/routes.ts:7-9 getOrder');
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('keeps your words when the question does not go out', async () => {
    await show({ onAsk: vi.fn(async () => false) });
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'why?' } });
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' });
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(box).toHaveValue('why?');
  });

  it('builds an answer with a last note', async () => {
    const { onBuild } = await show({ look: answered });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'keep the name' } });
    fireEvent.click(screen.getByRole('button', { name: /Build this/ }));
    expect(onBuild).toHaveBeenCalledWith('m2', 'keep the name');
  });

  it('offers nothing to build while a question waits, and says so', async () => {
    await show({ look: { ...answered, messages: answered.messages.slice(0, 1) }, agent: 'away' });
    expect(screen.queryByRole('button', { name: /Build this/ })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No agent is connected yet');
  });

  it('says what it is before the first question, and that no agent is there', async () => {
    await show({ agent: 'away' });
    expect(screen.getByText('Chat with the agent about this code.')).toBeInTheDocument();
    expect(screen.getByText(/No agent is connected yet/)).toBeInTheDocument();
  });

  it('mentions no missing agent when one is there', async () => {
    await show();
    expect(screen.queryByText(/No agent is connected yet/)).not.toBeInTheDocument();
  });

  it('keeps a half written question on Escape, and says so', async () => {
    const { onClose } = await show();
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'why?' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(box).toHaveValue('why?');
    expect(screen.getByRole('status')).toHaveTextContent("Your question isn't sent yet");

    fireEvent.click(screen.getByRole('button', { name: /Close/ }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Escape and keeps the page's own keys from acting underneath", async () => {
    const onPageKey = vi.fn();
    window.addEventListener('keydown', onPageKey);
    const { onClose } = await show();
    fireEvent.keyDown(document.body, { key: 'y' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    window.removeEventListener('keydown', onPageKey);
    expect(onPageKey).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
