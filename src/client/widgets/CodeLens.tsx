import { LikeC4ModelProvider, ReactLikeC4 } from '@likec4/diagram';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { CommentForm } from '../components/CommentForm';
import { FloatingWindow } from '../components/FloatingWindow';
import { onOpenDiagram, type OpenDiagramRequest } from '../utils/diagramEvents';

import { parse, useResolvedTheme } from './LikeC4Widget';
import { describeSubject, findSourceLine, type DiagramSubject } from './likec4SourceLine';

type Target = { viewId: string; file: string; from: number; to: number };
type Link = { source: string; target: string; file: string; lines: number[] };
type Owner = { element: string; files: string[] };
type Hot = { link?: Link; element?: string } | null;
type Model = Extract<Awaited<ReturnType<typeof parse>>, { model: unknown }>['model'];

const TARGET = /^\s*\/\/\s*lens\s+(\w+)\s*:\s*(\S+):(\d+)-(\d+)/;
const LINK = /^\s*\/\/\s*lines\s+([\w.]+)\s*->\s*([\w.]+)\s*@\s*(\S+):([\d,\s]+)/;
const FILES = /^\s*\/\/\s*files\s+([\w.]+)\s*@\s*(.+)$/;

/** Reads the lens comments from LikeC4 source: `// lens <view>: <file>:<from>-<to>` (the code a view explains), `// lines <a> -> <b> @ <file>:<n>,<n>` (the lines behind an arrow) and `// files <element> @ <file>, <file>` (the files behind a box). */
export function readLensLinks(source: string) {
  const targets: Target[] = [];
  const links: Link[] = [];
  const owners: Owner[] = [];
  for (const text of source.split('\n')) {
    const [, viewId, file, from, to] = TARGET.exec(text) ?? [];
    if (viewId && file && from && to)
      targets.push({ viewId, file, from: Number(from), to: Number(to) });
    const [, start, end, linkFile, lines] = LINK.exec(text) ?? [];
    if (start && end && linkFile && lines)
      links.push({
        source: start,
        target: end,
        file: linkFile,
        lines: lines.split(',').map((n) => Number(n.trim())),
      });
    const [, element, files] = FILES.exec(text) ?? [];
    if (element && files) owners.push({ element, files: files.split(',').map((f) => f.trim()) });
  }
  return { targets, links, owners };
}

const fileBox = (file: string) =>
  document.querySelector<HTMLElement>(`[data-file-path="${CSS.escape(file)}"]`);

const rowsFor = (file: string, lines: number[]) =>
  lines.flatMap((line) => [
    ...(fileBox(file)?.querySelectorAll<HTMLElement>(`tr[data-new-line="${String(line)}"]`) ?? []),
  ]);

const STYLE = `
tr.lens-lit > td { background: rgb(163 113 247 / 0.22) !important; }
tr.lens-lit > td:first-child { box-shadow: inset 3px 0 #a371f7; }
[data-file-path].lens-file-lit { outline: 2px solid #a371f7; outline-offset: 2px; border-radius: 6px; }
.lens-edge-hot path { stroke: #a371f7 !important; stroke-width: 4px !important; }
`;

const sameElement = (id: string, fqn: string) =>
  id === fqn || id.endsWith(`.${fqn}`) || fqn.endsWith(`.${id}`);

/** Keeps a slot at the end of each target's first row, so a chip can be portalled into it. Rows come and go as files render, so it re-checks. */
function useChipSlots(targets: Target[], scrollRef: RefObject<HTMLElement | null>) {
  const [slots, setSlots] = useState<Map<string, HTMLElement>>(new Map());
  useEffect(() => {
    const sync = () => {
      const next = new Map<string, HTMLElement>();
      for (const target of targets) {
        const cell = rowsFor(target.file, [target.from]).at(0)?.lastElementChild;
        if (!(cell instanceof HTMLElement)) continue;
        let slot = cell.querySelector<HTMLElement>(`[data-lens-slot="${target.viewId}"]`);
        if (!slot) {
          slot = document.createElement('span');
          slot.dataset.lensSlot = target.viewId;
          cell.style.position = 'relative';
          cell.append(slot);
        }
        next.set(target.viewId, slot);
      }
      setSlots((current) =>
        [...next].every(([id, el]) => current.get(id) === el) && current.size === next.size
          ? current
          : next,
      );
    };
    sync();
    const scroller = scrollRef.current;
    scroller?.addEventListener('scroll', sync, { passive: true });
    const timer = window.setInterval(sync, 1000);
    return () => {
      scroller?.removeEventListener('scroll', sync);
      window.clearInterval(timer);
    };
  }, [targets, scrollRef]);
  return slots;
}

type Props = {
  source: string;
  scrollRef: RefObject<HTMLElement | null>;
  onComment?: (line: number, body: string) => Promise<void>;
};

/** Puts a Diagram chip on each piece of code a diagram explains. Clicking it opens that diagram in its own floating window. */
export default function CodeLens({ source, scrollRef, onComment }: Props) {
  const { targets, links, owners } = useMemo(() => readLensLinks(source), [source]);
  const [parsed, setParsed] = useState<Awaited<ReturnType<typeof parse>> | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [past, setPast] = useState<Required<OpenDiagramRequest>[]>([]);
  const slots = useChipSlots(targets, scrollRef);

  // Rounds and replies open views by name; an earlier round brings the diagram as it was then.
  useEffect(
    () =>
      onOpenDiagram(({ viewId, source: pastSource, label }) => {
        if (pastSource === undefined || pastSource === source) {
          setOpen((ids) => (ids.includes(viewId) ? ids : [...ids, viewId]));
          return;
        }
        setPast((windows) =>
          windows.some((w) => w.viewId === viewId && w.source === pastSource)
            ? windows
            : [...windows, { viewId, source: pastSource, label: label ?? 'earlier' }],
        );
      }),
    [source],
  );

  useEffect(() => {
    let cancelled = false;
    void parse(source).then((result) => !cancelled && setParsed(result));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const model = parsed && 'model' in parsed ? parsed.model : null;
  if (!model) return null;

  const toggle = (viewId: string) =>
    setOpen((ids) => (ids.includes(viewId) ? ids.filter((id) => id !== viewId) : [...ids, viewId]));

  return (
    <>
      <style>{STYLE}</style>
      {targets.map((target) => {
        const slot = slots.get(target.viewId);
        const view = model.findView(target.viewId);
        if (!slot || !view) return null;
        const isOpen = open.includes(target.viewId);
        return createPortal(
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              toggle(target.viewId);
            }}
            title={isOpen ? 'Close the diagram' : 'Open the diagram for this code'}
            className={`absolute right-2 top-0.5 z-10 flex items-center gap-1 rounded-full border px-2 font-sans text-[11px] leading-4 shadow-sm ${
              isOpen
                ? 'border-[#a371f7] bg-[#a371f7] text-white'
                : 'border-[#a371f7] bg-github-bg-primary text-[#a371f7] hover:bg-[#a371f7]/15'
            }`}
          >
            ◇ Diagram · {view.title ?? view.id}
          </button>,
          slot,
          target.viewId,
        );
      })}
      {open.map((viewId, index) => (
        <LensWindow
          key={viewId}
          model={model}
          viewId={viewId}
          index={index}
          source={source}
          links={links}
          owners={owners}
          onClose={() => toggle(viewId)}
          onComment={onComment}
        />
      ))}
      {past.map((request, index) => (
        <PastLensWindow
          key={`${request.label}:${request.viewId}`}
          request={request}
          index={open.length + index}
          onClose={() => setPast((windows) => windows.filter((w) => w !== request))}
        />
      ))}
    </>
  );
}

/** A diagram view as it was in an earlier round. It takes no comments: the code has moved on. */
function PastLensWindow({
  request,
  index,
  onClose,
}: {
  request: Required<OpenDiagramRequest>;
  index: number;
  onClose: () => void;
}) {
  const [parsed, setParsed] = useState<Awaited<ReturnType<typeof parse>> | null>(null);
  const { links, owners } = useMemo(() => readLensLinks(request.source), [request.source]);
  useEffect(() => {
    let cancelled = false;
    void parse(request.source).then((result) => !cancelled && setParsed(result));
    return () => {
      cancelled = true;
    };
  }, [request.source]);
  const model = parsed && 'model' in parsed ? parsed.model : null;
  if (!model) return null;
  return (
    <LensWindow
      model={model}
      viewId={request.viewId}
      index={index}
      source={request.source}
      links={links}
      owners={owners}
      label={request.label}
      onClose={onClose}
    />
  );
}

/** Opens large: most of the space left of the comments panel, with each further window stepped down and left. */
function defaultRect(index: number) {
  const w = Math.min(1000, Math.max(480, window.innerWidth * 0.55));
  const h = Math.min(720, Math.max(360, window.innerHeight * 0.7));
  return {
    x: Math.max(16, window.innerWidth - w - 380 - index * 40),
    y: Math.min(100 + index * 40, window.innerHeight - h - 16),
    w,
    h,
  };
}

type WindowProps = {
  model: Model;
  viewId: string;
  index: number;
  source: string;
  links: Link[];
  owners: Owner[];
  onClose: () => void;
  onComment?: (line: number, body: string) => Promise<void>;
  /** Marks a window showing the diagram as it was, like "as of send 1". */
  label?: string;
};

/** One diagram in a floating window. Hovering an arrow lights up its lines in the diff; hovering a box outlines its files. */
function LensWindow({
  model,
  viewId,
  index,
  source,
  links,
  owners,
  onClose,
  onComment,
  label,
}: WindowProps) {
  const [hot, setHot] = useState<Hot>(null);
  const [subject, setSubject] = useState<DiagramSubject | null>(null);
  const diagramRef = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const view = model.findView(viewId);

  useEffect(() => {
    const root = diagramRef.current;
    root?.querySelectorAll('.lens-edge-hot').forEach((el) => el.classList.remove('lens-edge-hot'));
    const lit: HTMLElement[] = [];
    if (view && root && hot?.link) {
      const link = hot.link;
      const edge = [...view.edges()].find(
        (e) => sameElement(e.source.id, link.source) && sameElement(e.target.id, link.target),
      );
      if (edge)
        root
          .querySelectorAll(
            `.react-flow__edge[data-id="${CSS.escape(edge.id)}"], [data-testid="rf__edge-${CSS.escape(edge.id)}"]`,
          )
          .forEach((el) => el.classList.add('lens-edge-hot'));
      lit.push(...rowsFor(link.file, link.lines));
    }
    if (hot?.element) {
      const element = hot.element;
      lit.push(
        ...owners
          .filter((o) => sameElement(o.element, element))
          .flatMap((o) => o.files.map(fileBox))
          .filter((box): box is HTMLElement => box !== null),
      );
    }
    lit.forEach((el) => el.classList.add(el.tagName === 'TR' ? 'lens-lit' : 'lens-file-lit'));
    return () => lit.forEach((el) => el.classList.remove('lens-lit', 'lens-file-lit'));
  }, [hot, view, owners]);

  if (!view) return null;

  const onDiagramOver = (event: React.MouseEvent) => {
    const el = event.target as HTMLElement;
    const edgeEl = el.closest<HTMLElement>('.react-flow__edge');
    const edgeId = edgeEl?.dataset.id ?? edgeEl?.dataset.testid?.replace('rf__edge-', '');
    const edge = edgeId ? view.findEdge(edgeId) : null;
    if (edge) {
      const link = links.find(
        (l) => sameElement(edge.source.id, l.source) && sameElement(edge.target.id, l.target),
      );
      setHot(link ? { link } : null);
      return;
    }
    const nodeId = el.closest<HTMLElement>('.react-flow__node')?.dataset.id;
    setHot(nodeId ? { element: nodeId } : null);
  };

  const subjectLine = subject && findSourceLine(source, subject);

  return (
    <FloatingWindow
      title={
        <>
          <span className="text-[#a371f7]">◇</span>
          <span className="truncate font-semibold text-github-text-primary">
            {view.title ?? view.id}
          </span>
          {label && <span className="shrink-0 text-github-text-muted">· {label}</span>}
        </>
      }
      initial={defaultRect(index)}
      onClose={onClose}
    >
      <div
        ref={diagramRef}
        className="relative isolate h-full"
        onMouseOver={onDiagramOver}
        onMouseLeave={() => setHot(null)}
      >
        <LikeC4ModelProvider likec4model={model}>
          <ReactLikeC4
            viewId={viewId}
            colorScheme={theme}
            background="transparent"
            enableElementDetails={false}
            enableRelationshipDetails={false}
            enableRelationshipBrowser={false}
            onNodeClick={(node) =>
              setSubject({ kind: 'element', fqn: node.modelRef ?? node.deploymentRef ?? node.id })
            }
            onEdgeClick={(edge) =>
              setSubject({
                kind: 'relationship',
                source: edge.source,
                target: edge.target,
                label: edge.label,
              })
            }
            onCanvasClick={() => setSubject(null)}
            style={{ width: '100%', height: '100%' }}
          />
        </LikeC4ModelProvider>
        {onComment && subject && (
          <div className="absolute inset-x-2 bottom-2 z-10 rounded-md border border-github-border bg-github-bg-primary shadow-lg">
            <CommentForm
              key={JSON.stringify(subject)}
              title={`Comment on ${describeSubject(subject)}`}
              onSubmit={async (body) => {
                await onComment(
                  subjectLine ?? 1,
                  subjectLine ? body : `On \`${describeSubject(subject)}\`:\n\n${body}`,
                );
                setSubject(null);
              }}
              onCancel={() => setSubject(null)}
            />
          </div>
        )}
      </div>
    </FloatingWindow>
  );
}
