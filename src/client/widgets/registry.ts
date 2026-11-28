import type { ComponentType } from 'react';

import type { DiffFile } from '../../types/diff';

import { MermaidWidget } from './MermaidWidget';

export type WidgetProps = {
  source: string;
  /** The files in the diff, so a widget can link to them. */
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  /** True when shown in the fullscreen view, where the widget should fill its container. */
  fullscreen?: boolean;
};

// Add a widget type by writing a component that takes WidgetProps and listing it here.
const widgets: Record<string, ComponentType<WidgetProps>> = {
  mermaid: MermaidWidget,
};

/** Returns the component that renders a widget type. If the type is unknown, returns undefined. */
export function getWidgetComponent(type: string): ComponentType<WidgetProps> | undefined {
  return widgets[type];
}
