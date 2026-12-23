import { useEffect, useId, useRef, useState } from 'react';

import { getResolvedTheme, type ResolvedTheme } from '../settings/appearanceTheme';

import { ZoomPane } from './DiagramZoom';

type MermaidDiagramProps = {
  chart: string;
  /** Replaces the default bordered frame classes. */
  className?: string;
  /** Called with the rendered SVG, for example to link nodes to files. */
  onRender?: (svg: SVGSVGElement) => void;
};

type MermaidModule = typeof import('mermaid');

let mermaidModulePromise: Promise<MermaidModule> | null = null;

const loadMermaid = () => {
  mermaidModulePromise ??= import('mermaid');
  return mermaidModulePromise;
};

const DEFAULT_FRAME_CLASSES = 'rounded border border-github-border bg-github-bg-secondary p-3';

const readPaletteKey = () => {
  const root = document.documentElement;
  return `${getResolvedTheme()}:${root.getAttribute('data-color-vision') ?? ''}:${root.getAttribute('data-palette') ?? ''}`;
};

/** Builds Mermaid theme variables from reins' colour variables. If they are not set, returns null. */
function getReinsThemeVariables(theme: ResolvedTheme): Record<string, string | boolean> | null {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const bgPrimary = read('--color-github-bg-primary');
  const bgSecondary = read('--color-github-bg-secondary');
  const bgTertiary = read('--color-github-bg-tertiary');
  const border = read('--color-github-border');
  const textPrimary = read('--color-github-text-primary');
  const textSecondary = read('--color-github-text-secondary');
  const textMuted = read('--color-github-text-muted');
  if (!bgPrimary || !textPrimary || !border) return null;

  return {
    darkMode: theme === 'dark',
    background: bgPrimary,
    fontFamily: read('--app-font-family') || 'sans-serif',
    fontSize: '14px',
    primaryColor: bgTertiary,
    primaryTextColor: textPrimary,
    primaryBorderColor: textMuted,
    secondaryColor: bgSecondary,
    tertiaryColor: bgSecondary,
    mainBkg: bgTertiary,
    nodeBorder: textMuted,
    clusterBkg: bgSecondary,
    clusterBorder: border,
    lineColor: textSecondary,
    textColor: textPrimary,
    titleColor: textPrimary,
    edgeLabelBackground: bgPrimary,
    noteBkgColor: read('--color-comment-bg') || bgSecondary,
    noteTextColor: read('--color-comment-text') || textPrimary,
    noteBorderColor: read('--color-comment-border') || border,
    actorBkg: bgTertiary,
    actorBorder: textMuted,
    actorTextColor: textPrimary,
    actorLineColor: border,
    signalColor: textSecondary,
    signalTextColor: textPrimary,
    labelBoxBkgColor: bgTertiary,
    labelBoxBorderColor: border,
    labelTextColor: textPrimary,
    loopTextColor: textPrimary,
    activationBkgColor: bgSecondary,
    activationBorderColor: textMuted,
  };
}

export function MermaidDiagram({ chart, className, onRender }: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const diagramId = useId().replace(/:/g, '-');
  const [paletteKey, setPaletteKey] = useState(readPaletteKey);
  const [error, setError] = useState<string | null>(null);
  const onRenderRef = useRef(onRender);
  onRenderRef.current = onRender;

  useEffect(() => {
    const root = document.documentElement;
    const updatePalette = () => {
      const next = readPaletteKey();
      setPaletteKey((current) => (current === next ? current : next));
    };

    updatePalette();

    const observer = new MutationObserver(updatePalette);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-color-vision', 'data-palette'],
    });

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;
    const container = containerRef.current;

    const renderDiagram = async () => {
      if (!container) return;

      container.innerHTML = '';
      setError(null);

      try {
        const { default: mermaid } = await loadMermaid();
        const theme = getResolvedTheme();
        const themeVariables = getReinsThemeVariables(theme);
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          ...(themeVariables
            ? { theme: 'base', themeVariables }
            : { theme: theme === 'light' ? 'default' : 'dark' }),
        });

        const { svg, bindFunctions } = await mermaid.render(`mermaid-diagram-${diagramId}`, chart);

        if (isCancelled) return;

        container.innerHTML = svg;
        bindFunctions?.(container);
        const svgElement = container.querySelector('svg');
        if (svgElement) onRenderRef.current?.(svgElement);
      } catch (error) {
        if (isCancelled) return;

        container.innerHTML = '';

        setError(error instanceof Error ? error.message : 'Failed to render Mermaid diagram');
      }
    };

    void renderDiagram();

    return () => {
      isCancelled = true;
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [chart, diagramId, paletteKey]);

  if (error) {
    return (
      <div className="space-y-2">
        <div className="text-sm text-github-danger" title={error}>
          Unable to render Mermaid diagram.
        </div>
        <pre className="markdown-preview-code whitespace-pre-wrap border border-github-border bg-github-bg-secondary p-3 overflow-x-auto text-sm font-mono text-github-text-primary">
          {chart}
        </pre>
      </div>
    );
  }

  return (
    <ZoomPane className={className ?? DEFAULT_FRAME_CLASSES}>
      <div ref={containerRef} aria-label="Mermaid diagram" className="mermaid-diagram h-full" />
    </ZoomPane>
  );
}
