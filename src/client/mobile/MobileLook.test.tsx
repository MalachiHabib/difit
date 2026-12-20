import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Look } from '../../types/look';
import { WordHighlightProvider } from '../contexts/WordHighlightContext';

import { MobileLook } from './MobileLook';

type Props = ComponentProps<typeof MobileLook>;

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
  const draw = (more: Partial<Props> = {}) => (
    <WordHighlightProvider>
      <MobileLook {...props} {...more} />
    </WordHighlightProvider>
  );
  const { rerender } = render(draw());
  await screen.findByRole('heading', { name: 'readCache' });
  return { ...props, rerender: (more: Partial<Props>) => rerender(draw(more)) };
};

describe('MobileLook', () => {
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
      return { ok: true, json: async () => VIEWS[file] } as Response;
    });
  });

  it('opens on the code when nothing was said, and walks to what uses it', async () => {
    const props = await show();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('getOrder'));
    await screen.findByRole('heading', { name: 'getOrder' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'readCache' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('opens on the talk, builds on an answer and drops', async () => {
    const props = await show({ look: answered });
    expect(screen.getByRole('tab', { name: 'Talk' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('It saves a query.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ask about this code'), {
      target: { value: 'use it' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Build this' }));
    expect(props.onBuild).toHaveBeenCalledWith('m2', 'use it');
    fireEvent.click(screen.getByRole('button', { name: 'Drop this' }));
    expect(props.onDrop).toHaveBeenCalled();
  });

  it('goes to the talk once the first question is in', async () => {
    const props = await show();
    const ask = screen.getByRole('button', { name: 'Ask' });
    expect(ask).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Ask about this code'), { target: { value: 'why?' } });
    fireEvent.click(ask);
    expect(props.onAsk).toHaveBeenCalledWith('why?', undefined);
    props.rerender({ look: { ...answered, messages: answered.messages.slice(0, 1) } });
    expect(await screen.findByRole('tab', { name: 'Talk' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Asked');
  });

  it('keeps the text and says so when the question did not go out', async () => {
    await show({ onAsk: vi.fn(async () => false) });
    const box = screen.getByLabelText('Ask about this code');
    fireEvent.change(box, { target: { value: 'why?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Didn't send. Try again.");
    expect(box).toHaveValue('why?');
  });
});
