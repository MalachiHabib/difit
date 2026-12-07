import { FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { ReviewWidget } from '../../types/diff';

/** Returns true if the widget is a plan page, which opens from the Plan button rather than the overview. */
export function isPlanWidget(widget: ReviewWidget): boolean {
  return widget.type === 'html';
}

type PlanModalProps = {
  plans: ReviewWidget[];
  onClose: () => void;
};

/** Shows the review's plan pages in a dialog over the diff, one tab per page. */
export function PlanModal({ plans, onClose }: PlanModalProps) {
  const [selected, setSelected] = useState(0);
  const active = plans[Math.min(selected, plans.length - 1)];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  if (!active) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={planLabel(active, selected)}
      className="fixed inset-0 z-50 flex bg-black/60 p-6"
      onClick={onClose}
    >
      <div
        className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-github-border bg-github-bg-primary"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-github-border bg-github-bg-secondary px-5 py-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-github-text-primary">
            <FileText size={16} className="text-github-accent" />
            Plan
          </span>
          <PlanTabs plans={plans} active={active} onSelect={setSelected} />
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close plan"
            className="ml-auto rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
          >
            <X size={16} />
          </button>
        </header>
        {/* No scripts run in the page, and its links stay inside the frame or open a new tab. */}
        <iframe
          title={planLabel(active, selected)}
          srcDoc={active.source}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className="min-h-0 w-full flex-1 border-0 bg-github-bg-primary"
        />
      </div>
    </div>
  );
}

function PlanTabs({
  plans,
  active,
  onSelect,
}: {
  plans: ReviewWidget[];
  active: ReviewWidget;
  onSelect: (index: number) => void;
}) {
  if (plans.length === 1) {
    return <span className="text-sm text-github-text-secondary">{planLabel(active, 0)}</span>;
  }

  return (
    <div role="tablist" aria-label="Plans" className="flex flex-wrap items-center gap-1">
      {plans.map((plan, index) => (
        <button
          key={index}
          type="button"
          role="tab"
          aria-selected={plan === active}
          onClick={() => onSelect(index)}
          className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
            plan === active
              ? 'bg-github-bg-tertiary text-github-text-primary'
              : 'text-github-text-secondary hover:text-github-text-primary'
          }`}
        >
          {planLabel(plan, index)}
        </button>
      ))}
    </div>
  );
}

function planLabel(plan: ReviewWidget, index: number): string {
  return plan.title ?? `Plan ${index + 1}`;
}
