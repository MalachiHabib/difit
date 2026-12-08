import { toCanvas } from 'html-to-image';

export type Backdrop = { id: string; label: string; colours: [string, string] | null };

export const BACKDROPS: Backdrop[] = [
  { id: 'lavender', label: 'Lavender', colours: ['#e4dcff', '#cfe3ff'] },
  { id: 'peach', label: 'Peach', colours: ['#ffe0d2', '#fbcfe0'] },
  { id: 'mint', label: 'Mint', colours: ['#d6f5e3', '#c9ecf2'] },
  { id: 'sky', label: 'Sky', colours: ['#d4e9ff', '#dcf6f8'] },
  { id: 'lemon', label: 'Lemon', colours: ['#fff3c4', '#ffe0cc'] },
  { id: 'slate', label: 'Slate', colours: ['#e3e7ee', '#cfd6e2'] },
  { id: 'none', label: 'None', colours: null },
];

/** A diagram cut to its content, with the colour it sits on. */
export type DiagramCapture = { image: HTMLCanvasElement; background: string };

const SCALE = 2;

const CONTROL_SELECTORS = [
  '.react-flow__panel',
  '.react-flow__controls',
  '.likec4-navigation-panel__root',
  '[aria-label="Views"]',
];

const SVG_SHAPES = 'path, line, polyline, polygon, rect, circle, ellipse, text';

const SVG_PAINT = [
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-opacity',
  'fill',
  'fill-opacity',
  'opacity',
];

const FLOW_CONTENT =
  '.react-flow__node, .react-flow__edge path, .react-flow__edge text, .react-flow__edgelabel-renderer > *';

/** Draws the diagram in an element at twice its size, cut to its content whatever the zoom. If the element has no diagram, draws the whole element. */
export async function captureDiagram(element: HTMLElement): Promise<DiagramCapture> {
  const background = backgroundOf(element);
  const restore = inlineSvgPaint(element);
  try {
    const viewport = findDeep(element, '.react-flow__viewport');
    const svg = element.querySelector('svg');
    const image = viewport
      ? await captureFlow(viewport)
      : await toCanvas((svg ?? element) as HTMLElement, { pixelRatio: SCALE, filter: notControl });
    return { image, background };
  } finally {
    restore();
  }
}

/** Draws a captured diagram on a rounded card inside a pastel border. If the backdrop is none, draws only the card on a transparent background. */
export function frameDiagram(capture: DiagramCapture, backdrop: Backdrop): HTMLCanvasElement {
  const { image } = capture;
  const width = image.width / SCALE;
  const height = image.height / SCALE;
  const margin = backdrop.colours ? 56 : 0;
  const band = backdrop.colours ? 22 : 0;
  const padding = 28;
  const cardWidth = width + padding * 2;
  const cardHeight = height + padding * 2;
  const totalWidth = cardWidth + (margin + band) * 2;
  const totalHeight = cardHeight + (margin + band) * 2;

  const canvas = document.createElement('canvas');
  canvas.width = totalWidth * SCALE;
  canvas.height = totalHeight * SCALE;
  const context = canvas.getContext('2d');
  if (!context) return image;
  context.scale(SCALE, SCALE);

  if (backdrop.colours) {
    const [from, to] = backdrop.colours;
    const fill = context.createLinearGradient(0, 0, totalWidth, totalHeight);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(0, 0, totalWidth, totalHeight, 28);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.55)';
    context.beginPath();
    context.roundRect(margin, margin, cardWidth + band * 2, cardHeight + band * 2, 24);
    context.fill();
  }

  context.fillStyle = capture.background;
  context.beginPath();
  context.roundRect(margin + band, margin + band, cardWidth, cardHeight, 14);
  context.fill();
  context.drawImage(image, margin + band + padding, margin + band + padding, width, height);
  return canvas;
}

/** Downloads a canvas as a PNG named after the given text. */
export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string): void {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${fileName.replace(/[^\w.-]+/g, '-')}.png`;
  link.click();
}

/** Draws a React Flow viewport at zoom 1, cut to the boxes, lines and labels it holds. */
async function captureFlow(viewport: HTMLElement): Promise<HTMLCanvasElement> {
  const zoom = new DOMMatrix(getComputedStyle(viewport).transform).a || 1;
  const origin = viewport.getBoundingClientRect();
  const rects = [...viewport.querySelectorAll(FLOW_CONTENT)]
    .map((node) => node.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0);
  const edge = 8;
  const x = Math.min(...rects.map((rect) => (rect.left - origin.left) / zoom)) - edge;
  const y = Math.min(...rects.map((rect) => (rect.top - origin.top) / zoom)) - edge;
  const right = Math.max(...rects.map((rect) => (rect.right - origin.left) / zoom)) + edge;
  const bottom = Math.max(...rects.map((rect) => (rect.bottom - origin.top) / zoom)) + edge;
  const width = Math.ceil(right - x);
  const height = Math.ceil(bottom - y);
  return toCanvas(viewport, {
    pixelRatio: SCALE,
    width,
    height,
    filter: notControl,
    style: {
      width: `${String(width)}px`,
      height: `${String(height)}px`,
      transform: `translate(${String(-x)}px, ${String(-y)}px) scale(1)`,
    },
  });
}

function notControl(node: Node): boolean {
  return !(node instanceof Element && CONTROL_SELECTORS.some((selector) => node.matches(selector)));
}

/** Finds the first element matching the selector under the root, including inside shadow roots. If none matches, returns null. */
function findDeep(root: ParentNode, selector: string): HTMLElement | null {
  const found = root.querySelector<HTMLElement>(selector);
  if (found) return found;
  for (const host of root.querySelectorAll('*')) {
    const inShadow = host.shadowRoot && findDeep(host.shadowRoot, selector);
    if (inShadow) return inShadow;
  }
  return null;
}

/** Sets each SVG shape's computed stroke and fill as its inline style, including inside shadow roots, and returns a function that restores the original styles. */
function inlineSvgPaint(element: HTMLElement): () => void {
  const originals = svgShapes(element).map((shape) => {
    const original = shape.getAttribute('style');
    const computed = getComputedStyle(shape);
    for (const property of SVG_PAINT) {
      shape.style.setProperty(property, computed.getPropertyValue(property));
    }
    return { shape, original };
  });
  return () => {
    for (const { shape, original } of originals) {
      if (original === null) shape.removeAttribute('style');
      else shape.setAttribute('style', original);
    }
  };
}

/** Finds every SVG shape under the root, including inside shadow roots. */
function svgShapes(root: ParentNode): SVGElement[] {
  const shapes = [...root.querySelectorAll<SVGElement>(SVG_SHAPES)];
  for (const host of root.querySelectorAll('*')) {
    if (host.shadowRoot) shapes.push(...svgShapes(host.shadowRoot));
  }
  return shapes;
}

/** Finds the first solid background colour on the element or its ancestors. If there is none, returns white. */
function backgroundOf(element: HTMLElement): string {
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    const colour = getComputedStyle(current).backgroundColor;
    if (colour && colour !== 'transparent' && colour !== 'rgba(0, 0, 0, 0)') return colour;
  }
  return '#ffffff';
}
