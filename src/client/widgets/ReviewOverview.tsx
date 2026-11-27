import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import type { ReviewWidget } from '../../types/diff';

import { getWidgetComponent } from './registry';

export const REVIEW_OVERVIEW_ID = 'review-overview';

type ReviewOverviewProps = {
  widgets: ReviewWidget[];
};

/** Shows the review's widgets in a collapsible section above the changed files. */
export function ReviewOverview({ widgets }: ReviewOverviewProps) {
  const [isOpen, setIsOpen] = useState(true);
  const Chevron = isOpen ? ChevronDown : ChevronRight;

  return (
    <section
      id={REVIEW_OVERVIEW_ID}
      aria-label="Review overview"
      className="mb-6 border border-github-border rounded-md bg-github-bg-primary"
    >
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="w-full flex items-center gap-2 px-4 py-2 bg-github-bg-secondary text-sm font-semibold text-github-text-primary hover:bg-github-bg-tertiary rounded-t-md"
      >
        <Chevron size={16} />
        Overview
        <span className="text-github-text-muted font-normal">({widgets.length})</span>
      </button>
      {isOpen && (
        <div className="p-4 space-y-4">
          {widgets.map((widget, index) => (
            <WidgetCard key={index} widget={widget} />
          ))}
        </div>
      )}
    </section>
  );
}

function WidgetCard({ widget }: { widget: ReviewWidget }) {
  const Widget = getWidgetComponent(widget.type);

  return (
    <figure className="m-0">
      {widget.title && (
        <figcaption className="mb-2 text-sm font-medium text-github-text-primary">
          {widget.title}
        </figcaption>
      )}
      {Widget ? (
        <Widget source={widget.source} />
      ) : (
        <div className="space-y-2">
          <div className="text-sm text-github-danger">Unknown widget type "{widget.type}".</div>
          <pre className="whitespace-pre-wrap border border-github-border bg-github-bg-secondary p-3 text-sm font-mono text-github-text-primary">
            {widget.source}
          </pre>
        </div>
      )}
    </figure>
  );
}
