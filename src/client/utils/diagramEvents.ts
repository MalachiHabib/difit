const OPEN_DIAGRAM = 'difit:open-diagram';

/** Which diagram view to open, and for an earlier round, the diagram source as it was then. */
export type OpenDiagramRequest = { viewId: string; source?: string; label?: string };

/** Opens a diagram view in a floating window, the same as its ◇ Diagram chip on the code. */
export function openDiagram(request: OpenDiagramRequest) {
  window.dispatchEvent(new CustomEvent<OpenDiagramRequest>(OPEN_DIAGRAM, { detail: request }));
}

/** Calls `onOpen` whenever something asks to open a diagram view. Returns the unsubscribe. */
export function onOpenDiagram(onOpen: (request: OpenDiagramRequest) => void) {
  const listener = (event: Event) => onOpen((event as CustomEvent<OpenDiagramRequest>).detail);
  window.addEventListener(OPEN_DIAGRAM, listener);
  return () => window.removeEventListener(OPEN_DIAGRAM, listener);
}

/** One view's text in a LikeC4 source, keyed by view id. */
export function viewsOf(source: string): Map<string, string> {
  const views = new Map<string, string>();
  const pattern = /\b(?:dynamic\s+|deployment\s+)?view\s+(\w+)[^{]*\{/g;
  for (const match of source.matchAll(pattern)) {
    const id = match[1];
    if (!id) continue;
    let depth = 1;
    let index = (match.index ?? 0) + match[0].length;
    while (index < source.length && depth > 0) {
      if (source[index] === '{') depth += 1;
      else if (source[index] === '}') depth -= 1;
      index += 1;
    }
    views.set(id, source.slice(match.index, index).replace(/\s+/g, ' ').trim());
  }
  return views;
}

/** Compares two versions of the diagrams: the views added, and the views whose text changed. */
export function diagramChanges(before: string, after: string) {
  const old = viewsOf(before);
  const next = viewsOf(after);
  const added: string[] = [];
  const changed: string[] = [];
  for (const [id, text] of next) {
    if (!old.has(id)) added.push(id);
    else if (old.get(id) !== text) changed.push(id);
  }
  // A change to the model outside any view can change every view; show it as one line.
  const modelChanged =
    stripViews(before).replace(/\s+/g, ' ').trim() !==
    stripViews(after).replace(/\s+/g, ' ').trim();
  return { added, changed, modelChanged };
}

function stripViews(source: string) {
  let rest = source;
  for (const text of viewsOf(source).values()) rest = rest.replace(text, '');
  return rest.replace(/^\s*\/\/.*$/gm, '');
}
