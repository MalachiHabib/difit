import { toPng } from 'html-to-image';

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

/** Downloads an element as a PNG at twice its on-screen size, on its page background, without diagram controls. */
export async function saveElementAsPng(element: HTMLElement, fileName: string): Promise<void> {
  const restore = inlineSvgPaint(element);
  try {
    const dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: backgroundOf(element),
      filter: (node) =>
        !(node instanceof Element && CONTROL_SELECTORS.some((selector) => node.matches(selector))),
    });
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${fileName.replace(/[^\w.-]+/g, '-')}.png`;
    link.click();
  } finally {
    restore();
  }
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
