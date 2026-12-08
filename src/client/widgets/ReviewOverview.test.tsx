import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ReviewOverview, type WidgetComments } from './ReviewOverview';

vi.mock('./MermaidWidget', () => ({ MermaidWidget: () => <div>rendered diagram</div> }));

const diagramImage = vi.hoisted(() => {
  const capture = { image: {}, background: '#fff' };
  const framed = { toDataURL: () => 'data:image/png;base64,' };
  return {
    captureDiagram: vi.fn(() => Promise.resolve(capture)),
    frameDiagram: vi.fn(() => framed),
    downloadCanvas: vi.fn(),
    framed,
  };
});
vi.mock('./diagramImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./diagramImage')>()),
  ...diagramImage,
}));

const widgets = [
  { type: 'nope', title: 'Context map', source: 'A -> B' },
  { type: 'nope', source: 'C -> D' },
];

describe('ReviewOverview', () => {
  it('shows one tab per widget and switches between them', () => {
    render(<ReviewOverview widgets={widgets} files={[]} onOpenFile={vi.fn()} />);

    expect(screen.getByRole('tab', { name: 'Context map' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('A -> B')).toBeInTheDocument();
    expect(screen.getByText('Unknown widget type "nope".')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Diagram 2' }));
    expect(screen.getByText('C -> D')).toBeInTheDocument();
    expect(screen.queryByText('A -> B')).not.toBeInTheDocument();
  });

  it('collapses the body and opens a fullscreen dialog that Escape closes', () => {
    render(<ReviewOverview widgets={widgets} files={[]} onOpenFile={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    expect(screen.queryByText('A -> B')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open diagram fullscreen' }));
    expect(screen.getByRole('dialog', { name: 'Context map' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('switches a diagram to its numbered source and back', () => {
    render(
      <ReviewOverview
        widgets={[{ type: 'mermaid', source: 'flowchart LR\n  A --> B\n' }]}
        files={[]}
        onOpenFile={vi.fn()}
      />,
    );
    expect(screen.getByText('rendered diagram')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Source' }));
    const source = screen.getByLabelText('Diagram source');
    expect(source.textContent).toBe('1flowchart LR2  A --> B');
    expect(screen.queryByText('rendered diagram')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Diagram' }));
    expect(screen.getByText('rendered diagram')).toBeInTheDocument();
  });

  it('has no view switch for an unknown widget type, which already shows its source', () => {
    render(<ReviewOverview widgets={widgets} files={[]} onOpenFile={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Source' })).not.toBeInTheDocument();
  });

  it('takes comments on the source lines of a diagram read from a file', async () => {
    const path = '/tmp/review/flow.mmd';
    const comments: WidgetComments = {
      threadsByFile: new Map([
        [
          path,
          [
            {
              id: 't1',
              file: path,
              line: 2,
              side: 'new',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
              messages: [
                {
                  id: 'm1',
                  body: 'Rename this node',
                  createdAt: '2026-01-01T00:00:00.000Z',
                  updatedAt: '2026-01-01T00:00:00.000Z',
                },
              ],
            },
          ],
        ],
      ]),
      onAddComment: vi.fn(() => Promise.resolve()),
      onRemoveThread: vi.fn(),
      onReplyToThread: vi.fn(() => Promise.resolve()),
      onRemoveMessage: vi.fn(),
      onUpdateMessage: vi.fn(),
    };
    const content = '---\ntitle: Flow\n---\nflowchart LR\n  A --> B\n';
    render(
      <ReviewOverview
        widgets={[
          {
            type: 'mermaid',
            title: 'Flow',
            source: 'flowchart LR\n  A --> B\n',
            file: { path, content },
          },
        ]}
        files={[]}
        onOpenFile={vi.fn()}
        comments={comments}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Source/ }));
    expect(screen.getByLabelText('Diagram source').textContent).toContain('1---2title: Flow');
    expect(screen.getByText('Rename this node')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getAllByTitle('Comment on this line')[4]!);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Split this edge' } });
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);

    await waitFor(() =>
      expect(comments.onAddComment).toHaveBeenCalledWith(
        path,
        5,
        'Split this edge',
        undefined,
        'new',
      ),
    );
  });

  it('previews the shown diagram framed on the chosen background, and saves it named after the diagram', async () => {
    render(
      <ReviewOverview
        widgets={[{ type: 'mermaid', title: 'Part 2 after', source: 'flowchart LR\n  A --> B\n' }]}
        files={[]}
        onOpenFile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save diagram as PNG' }));
    expect(diagramImage.captureDiagram).toHaveBeenCalledWith(
      expect.objectContaining({ textContent: 'rendered diagram' }),
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Mint' }));
    expect(diagramImage.frameDiagram).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'mint' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Download PNG' }));
    expect(diagramImage.downloadCanvas).toHaveBeenCalledWith(diagramImage.framed, 'Part 2 after');

    fireEvent.click(screen.getByRole('button', { name: /Source/ }));
    expect(screen.queryByRole('button', { name: 'Save diagram as PNG' })).not.toBeInTheDocument();
  });
});
