import { MousePointerClick } from 'lucide-react';
import { useState } from 'react';

import { MermaidDiagram } from '../components/MermaidDiagram';

import { linkDiagramToFiles, type DiagramMark, type DiagramSummary } from './diagramMarks';
import type { WidgetProps } from './registry';

const MARK_LABELS: Record<DiagramMark, string> = {
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
  assumed: 'Assumed',
};

/** Renders Mermaid diagram text in difit's colours, with nodes linked to changed files and a legend. */
export function MermaidWidget({ source, files, onOpenFile, fullscreen }: WidgetProps) {
  const [summary, setSummary] = useState<DiagramSummary | null>(null);

  return (
    <div className={fullscreen ? 'flex h-full flex-col' : undefined}>
      <MermaidDiagram
        chart={source}
        className={
          fullscreen
            ? 'mermaid-fullscreen min-h-0 flex-1 p-6'
            : 'p-4 [&_.mermaid-diagram_svg]:mx-auto'
        }
        onRender={(svg) => setSummary(linkDiagramToFiles(svg, files, onOpenFile))}
      />
      {summary && (summary.marks.length > 0 || summary.hasLinks) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-github-border px-4 py-2 text-xs text-github-text-secondary">
          {summary.marks.map((mark) => (
            <span key={mark} className="flex items-center gap-1.5">
              <span aria-hidden className={`diagram-swatch diagram-swatch-${mark}`} />
              {MARK_LABELS[mark]}
            </span>
          ))}
          {summary.hasLinks && (
            <span className="ml-auto flex items-center gap-1.5">
              <MousePointerClick size={12} />
              Click a linked node to open its file
            </span>
          )}
        </div>
      )}
    </div>
  );
}
