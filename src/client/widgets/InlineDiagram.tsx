import { LikeC4ModelProvider, ReactLikeC4, type OnInitialized } from '@likec4/diagram';
import { Maximize2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { PageScroll, ZoomButtons } from '../components/DiagramZoom';
import { useViewport } from '../hooks/useViewport';
import { openDiagram } from '../utils/diagramEvents';

import { parse, useResolvedTheme } from './LikeC4Widget';

type Parsed = Awaited<ReturnType<typeof parse>>;

// One parse per source, shared by every inline view of it.
const parses = new Map<string, Promise<Parsed>>();
const parseOnce = (source: string) => {
  let parsed = parses.get(source);
  if (!parsed) {
    parsed = parse(source);
    parses.set(source, parsed);
  }
  return parsed;
};

/** The smallest zoom at which a box's name can be read on a phone. */
const READABLE = 0.6;

/**
 * One diagram view drawn in the page, as it was in `source`. Opens in a floating window too.
 * `label` marks a view as it was in an earlier round.
 */
export default function InlineDiagram({
  source,
  viewId,
  label,
  isCurrent,
}: {
  source: string;
  viewId: string;
  label?: string;
  /** The source is the diagrams as they are now, so the window can take comments. */
  isCurrent: boolean;
}) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const theme = useResolvedTheme();
  const [canvas, setCanvas] = useState<Parameters<OnInitialized>[0] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void parseOnce(source).then((result) => !cancelled && setParsed(result));
    return () => {
      cancelled = true;
    };
  }, [source]);

  // Fitted to a phone, a wide view is too small to read: start at its first box instead, and pan.
  const { isMobile } = useViewport();
  useEffect(() => {
    if (!canvas || !isMobile) return;
    const timer = window.setTimeout(() => {
      const { xyflow } = canvas;
      const first = [...xyflow.getNodes()].sort((a, b) => a.position.x - b.position.x)[0];
      if (!first || xyflow.getZoom() >= READABLE) return;
      const { x, y } = first.position;
      void xyflow.setViewport({ x: 16 - x * READABLE, y: 72 - y * READABLE, zoom: READABLE });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [canvas, isMobile]);

  const model = parsed && 'model' in parsed ? parsed.model : null;
  const view = model?.findView(viewId);
  return (
    <figure className="overflow-hidden rounded-lg border border-[#a371f7]/40 bg-github-bg-secondary">
      <figcaption className="flex items-center gap-2 border-b border-[#a371f7]/30 px-3 py-1.5 text-xs">
        <span className="text-[#a371f7]">◇</span>
        <span className="font-semibold text-github-text-primary">{view?.title ?? viewId}</span>
        {label && <span className="text-github-text-muted">· {label}</span>}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => openDiagram({ viewId, source: isCurrent ? undefined : source, label })}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 max-md:hidden text-github-text-secondary hover:bg-[#a371f7]/15 hover:text-[#a371f7]"
          title="Open in its own window"
        >
          <Maximize2 size={12} /> Open
        </button>
      </figcaption>
      <PageScroll className="relative isolate h-[min(480px,60vh)] max-md:h-72">
        {!parsed && <p className="p-3 text-xs text-github-text-muted">Drawing the diagram…</p>}
        {parsed && 'errors' in parsed && (
          <p className="p-3 text-xs text-github-danger">{parsed.errors[0]}</p>
        )}
        {model && !view && (
          <p className="p-3 text-xs text-github-text-muted">No view named {viewId} here.</p>
        )}
        {model && view && (
          <LikeC4ModelProvider likec4model={model}>
            <ReactLikeC4
              viewId={viewId}
              colorScheme={theme}
              background="transparent"
              enableElementDetails={false}
              enableRelationshipDetails={false}
              enableRelationshipBrowser={false}
              controls={false}
              fitViewPadding="6%"
              onInitialized={setCanvas}
              style={{ width: '100%', height: '100%' }}
            />
          </LikeC4ModelProvider>
        )}
        {model && view && canvas && (
          <ZoomButtons
            onIn={() => void canvas.xyflow.zoomIn({ duration: 150 })}
            onOut={() => void canvas.xyflow.zoomOut({ duration: 150 })}
            onFit={() => canvas.diagram.fitDiagram()}
          />
        )}
      </PageScroll>
    </figure>
  );
}
