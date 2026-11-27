import type { ComponentType } from 'react';

import { MermaidWidget } from './MermaidWidget';

export type WidgetProps = {
  source: string;
};

// Add a widget type by writing a component that takes `source` and listing it here.
const widgets: Record<string, ComponentType<WidgetProps>> = {
  mermaid: MermaidWidget,
};

/** Returns the component that renders a widget type. If the type is unknown, returns undefined. */
export function getWidgetComponent(type: string): ComponentType<WidgetProps> | undefined {
  return widgets[type];
}
