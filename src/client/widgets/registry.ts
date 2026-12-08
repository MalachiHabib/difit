import { createElement, lazy, Suspense, type ComponentType } from 'react';

import type { DiffFile } from '../../types/diff';
import type { AppearanceSettings } from '../components/SettingsModal';

import { MarkdownWidget } from './MarkdownWidget';
import { MermaidWidget } from './MermaidWidget';

export type WidgetProps = {
  source: string;
  /** The files in the diff, so a widget can link to them. */
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  /** True when shown in the fullscreen view, where the widget should fill its container. */
  fullscreen?: boolean;
  /** Adds a comment on a line of the widget's source file. Absent when the widget has no file. */
  onComment?: (line: number, body: string) => Promise<void>;
  /** The user's code colours, for widgets that show code. */
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
};

// LikeC4 brings its own parser and renderer, so it loads only when a review uses it.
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

// Add a widget type by writing a component that takes WidgetProps and listing it here.
const widgets: Record<string, ComponentType<WidgetProps>> = {
  mermaid: MermaidWidget,
  likec4: LazyLikeC4Widget,
  markdown: MarkdownWidget,
};

/** Returns the component that renders a widget type. If the type is unknown, returns undefined. */
export function getWidgetComponent(type: string): ComponentType<WidgetProps> | undefined {
  return widgets[type];
}
