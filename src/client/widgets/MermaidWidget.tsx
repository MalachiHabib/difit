import { MermaidDiagram } from '../components/MermaidDiagram';

import type { WidgetProps } from './registry';

/** Renders Mermaid diagram text, such as a context map, class diagram or sequence diagram. */
export function MermaidWidget({ source }: WidgetProps) {
  return <MermaidDiagram chart={source} />;
}
