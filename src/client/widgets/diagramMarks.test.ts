import { describe, expect, it, vi } from 'vitest';

import type { DiffFile } from '../../types/diff';

import { linkDiagramToFiles } from './diagramMarks';

const file = (path: string, status: DiffFile['status']) => ({ path, status }) as DiffFile;

// Mirrors the ids Mermaid gives flowchart nodes, class nodes and sequence participants.
function buildSvg() {
  document.body.innerHTML = `
    <svg id="m1">
      <g class="node default" id="m1-flowchart-OrderService-0"><rect></rect></g>
      <g class="node default assumed" id="m1-flowchart-Ledger-1"><rect></rect></g>
      <g class="node default" id="m1-classId-index-2"><rect></rect></g>
      <g class="node default" id="m1-flowchart-Unrelated-3"><rect></rect></g>
      <g><rect class="actor actor-top" name="PaymentPort"></rect></g>
    </svg>`;
  return document.querySelector('svg') as SVGSVGElement;
}

describe('linkDiagramToFiles', () => {
  it('links nodes named after changed files and marks them by diff status', () => {
    const svg = buildSvg();
    const onOpenFile = vi.fn();
    const summary = linkDiagramToFiles(
      svg,
      [
        file('src/order/OrderService.java', 'added'),
        file('src/ledger/Ledger.java', 'modified'),
        file('src/a/index.ts', 'modified'),
        file('src/b/index.ts', 'modified'),
        file('src/pay/PaymentPort.java', 'deleted'),
      ],
      onOpenFile,
    );

    const node = (id: string) => svg.querySelector(`#m1-${id}`) as SVGGElement;
    expect(node('flowchart-OrderService-0').classList).toContain('added');
    // An explicit mark wins over the file status.
    expect(node('flowchart-Ledger-1').classList).toContain('assumed');
    expect(node('flowchart-Ledger-1').classList).not.toContain('changed');
    // Two files share the name, so the link would be ambiguous.
    expect(node('classId-index-2').classList).not.toContain('difit-file-link');
    expect(node('flowchart-Unrelated-3').classList).not.toContain('difit-file-link');

    const actor = svg.querySelector('g:has(> rect.actor)') as SVGGElement;
    expect(actor.classList).toContain('removed');

    node('flowchart-OrderService-0').dispatchEvent(new MouseEvent('click'));
    expect(onOpenFile).toHaveBeenCalledWith('src/order/OrderService.java');
    expect(summary).toEqual({ marks: ['added', 'removed', 'assumed'], hasLinks: true });
  });
});
