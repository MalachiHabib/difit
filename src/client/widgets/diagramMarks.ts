import type { DiffFile } from '../../types/diff';

const DIAGRAM_MARKS = ['added', 'changed', 'removed', 'assumed'] as const;
export type DiagramMark = (typeof DIAGRAM_MARKS)[number];

const MARK_FOR_STATUS: Record<DiffFile['status'], DiagramMark> = {
  added: 'added',
  modified: 'changed',
  renamed: 'changed',
  deleted: 'removed',
};

export type DiagramSummary = {
  marks: DiagramMark[];
  hasLinks: boolean;
};

/** Maps each file name without its extension to its file. If two files share a name, neither is mapped. */
function indexFilesByName(files: DiffFile[]): Map<string, DiffFile> {
  const byName = new Map<string, DiffFile | null>();
  for (const file of files) {
    const name = file.path
      .split('/')
      .pop()
      ?.replace(/\.[^.]+$/, '');
    if (!name) continue;
    byName.set(name, byName.has(name) ? null : file);
  }
  return new Map([...byName].filter((entry): entry is [string, DiffFile] => entry[1] !== null));
}

/** Returns the Mermaid id of a flowchart node, class or sequence participant. If the element is none of those, returns null. */
function getDiagramNodeId(svg: SVGSVGElement, element: Element): string | null {
  const participant = element.querySelector(':scope > rect.actor[name]');
  if (participant) return participant.getAttribute('name');

  const localId = element.id.startsWith(`${svg.id}-`) ? element.id.slice(svg.id.length + 1) : '';
  return /^(?:flowchart|classId)-(.+)-\d+$/.exec(localId)?.[1] ?? null;
}

/**
 * Links diagram nodes whose id matches a changed file's name, so clicking one opens that file,
 * and marks unmarked ones with the file's diff status. Returns the marks used and whether any node links.
 */
export function linkDiagramToFiles(
  svg: SVGSVGElement,
  files: DiffFile[],
  onOpenFile: (path: string) => void,
): DiagramSummary {
  const filesByName = indexFilesByName(files);
  let hasLinks = false;

  const candidates = [...svg.querySelectorAll('g.node, g:has(> rect.actor[name])')];
  for (const element of candidates) {
    const id = getDiagramNodeId(svg, element);
    const file = id ? filesByName.get(id) : undefined;
    if (!file) continue;

    hasLinks = true;
    if (!element.classList.contains('node')) element.classList.add('difit-actor');
    if (!DIAGRAM_MARKS.some((mark) => element.classList.contains(mark))) {
      element.classList.add(MARK_FOR_STATUS[file.status]);
    }
    element.classList.add('difit-file-link');
    element.setAttribute('role', 'link');
    element.setAttribute('tabindex', '0');
    element.setAttribute('aria-label', `Open ${file.path}`);
    const tooltip = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    tooltip.textContent = file.path;
    element.prepend(tooltip);
    element.addEventListener('click', () => onOpenFile(file.path));
    element.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Enter') onOpenFile(file.path);
    });
  }

  const marks = DIAGRAM_MARKS.filter((mark) => svg.querySelector(`.${mark}`));
  return { marks, hasLinks };
}
