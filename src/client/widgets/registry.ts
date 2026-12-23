import { createElement, lazy, Suspense, type ComponentType } from 'react';

import type { DiffFile } from '../../types/diff';
import type { AppearanceSettings } from '../settings/appearanceSettings';

import { MarkdownWidget } from './MarkdownWidget';
import { MermaidWidget } from './MermaidWidget';

export type WidgetProps = {
  source: string;
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  onComment?: (line: number, body: string) => Promise<void>;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
};

const LikeC4Widget = lazy(() => import('./LikeC4Widget'));

function LazyLikeC4Widget(props: WidgetProps) {
  return createElement(
    Suspense,
    {
      fallback: createElement(
        'div',
        { className: 'p-4 text-sm text-github-text-secondary' },
        'Loading LikeC4…',
      ),
    },
    createElement(LikeC4Widget, props),
  );
}

const widgets: Record<string, ComponentType<WidgetProps>> = {
  mermaid: MermaidWidget,
  likec4: LazyLikeC4Widget,
  markdown: MarkdownWidget,
};

export function getWidgetComponent(type: string): ComponentType<WidgetProps> | undefined {
  return widgets[type];
}
