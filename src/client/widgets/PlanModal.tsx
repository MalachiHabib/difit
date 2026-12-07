import { FileText, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';

import type { CommentThread, ReviewWidget } from '../../types/diff';
import { CommentForm } from '../components/CommentForm';
import { CommentThreadCard } from '../components/CommentThreadCard';

import type { WidgetComments } from './ReviewOverview';

/** The page elements that take comments. */
const BLOCK_SELECTOR = 'h1, h2, h3, p, li, tr, figure, pre';
const SNAPSHOT_LENGTH = 300;

/** Returns true if the widget is a plan page, which opens from the Plan button rather than the overview. */
export function isPlanWidget(widget: ReviewWidget): boolean {
  return widget.type === 'html';
}

/** Returns the file path comments on a plan page are stored under, `plan:` followed by the page title. */
export function planThreadPath(plan: ReviewWidget, index: number): string {
  return `plan:${planLabel(plan, index)}`;
}

/**
 * Numbers a page's commentable blocks in document order from 1 and returns them. A block inside
 * another block, such as a paragraph in a list item, is left out.
 */
export function numberPlanBlocks(doc: Document): HTMLElement[] {
  const blocks = [...doc.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)].filter(
    (block) => !block.parentElement?.closest(BLOCK_SELECTOR),
  );
  blocks.forEach((block, index) => block.setAttribute('data-difit-block', String(index + 1)));
  return blocks;
}

/** Which page to open on, and the block to scroll to once it loads. */
export type PlanFocus = { page: number; line?: number };

type PlanModalProps = {
  plans: ReviewWidget[];
  onClose: () => void;
  /** Thread actions, so the page's blocks take comments. */
  comments?: WidgetComments;
  focus?: PlanFocus;
  /** Controls shown in the header next to the close button. */
  actions?: ReactNode;
};

/** Shows the review's plan pages in a dialog over the diff, one tab per page, with their comments beside them. */
export function PlanModal({ plans, onClose, comments, focus, actions }: PlanModalProps) {
  const [selected, setSelected] = useState(focus?.page ?? 0);
  const [frameDoc, setFrameDoc] = useState<Document | null>(null);
  const [draft, setDraft] = useState<{ line: number; snapshot: string } | null>(null);
  const pendingLine = useRef(focus?.line);
  const activeIndex = Math.min(selected, plans.length - 1);
  const active = plans[activeIndex];
  const filePath = active ? planThreadPath(active, activeIndex) : '';
  const threads = [...(comments?.threadsByFile.get(filePath) ?? [])].sort(
    (a, b) => threadLine(a) - threadLine(b),
  );
  const commentedLines = threads.map(threadLine).join(',');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape in a comment box cancels the comment rather than closing the plan.
      if (event.key === 'Escape' && !(event.target instanceof HTMLTextAreaElement)) {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const lines = new Set(commentedLines.split(','));
    frameDoc?.querySelectorAll<HTMLElement>('[data-difit-block]').forEach((block) => {
      block.toggleAttribute('data-difit-commented', lines.has(block.dataset.difitBlock ?? ''));
    });
  }, [frameDoc, commentedLines]);

  if (!active) return null;

  const selectPage = (index: number) => {
    setSelected(index);
    setFrameDoc(null);
    setDraft(null);
  };

  const handleLoad = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const doc = event.currentTarget.contentDocument;
    if (!doc || !comments) return;
    attachBlockComments(doc, (line, snapshot) => setDraft({ line, snapshot }));
    setFrameDoc(doc);
    if (pendingLine.current !== undefined) {
      flashBlock(doc, pendingLine.current);
      pendingLine.current = undefined;
    }
  };

  // Rendered into the body so no sticky header or diagram toolbar in the page can sit above it.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={planLabel(active, activeIndex)}
      className="fixed inset-0 z-[2000] flex bg-black/60 p-6"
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
          <PlanTabs plans={plans} active={active} onSelect={selectPage} />
          <div className="ml-auto flex items-center gap-2">
            {actions}
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close plan"
              className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
            >
              <X size={16} />
            </button>
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
          {/* No scripts in the page run, and its links stay inside the frame or open a new tab. */}
          <iframe
            title={planLabel(active, activeIndex)}
            srcDoc={active.source}
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            onLoad={handleLoad}
            className="min-h-0 min-w-0 flex-1 border-0 bg-github-bg-primary"
          />
          {comments && (
            <aside
              aria-label="Plan comments"
              className="w-96 shrink-0 space-y-3 overflow-y-auto border-l border-github-border bg-github-bg-secondary p-3"
            >
              {draft && (
                <div>
                  <blockquote className="mx-3 line-clamp-3 border-l-2 border-github-border pl-2 text-xs text-github-text-secondary">
                    {draft.snapshot}
                  </blockquote>
                  <CommentForm
                    onSubmit={async (body) => {
                      await comments.onAddComment(
                        filePath,
                        draft.line,
                        body,
                        draft.snapshot,
                        'new',
                      );
                      setDraft(null);
                    }}
                    onCancel={() => setDraft(null)}
                    syntaxTheme={comments.syntaxTheme}
                  />
                </div>
              )}
              {threads.map((thread) => (
                <CommentThreadCard
                  key={thread.id}
                  thread={thread}
                  location={`Block ${String(thread.line)}`}
                  showAuthorBadges={comments.showAuthorBadges}
                  onRemoveThread={comments.onRemoveThread}
                  onReplyToThread={comments.onReplyToThread}
                  onRemoveMessage={comments.onRemoveMessage}
                  onUpdateMessage={comments.onUpdateMessage}
                  onClick={() => frameDoc && flashBlock(frameDoc, threadLine(thread))}
                  syntaxTheme={comments.syntaxTheme}
                />
              ))}
              {!draft && threads.length === 0 && (
                <p className="text-xs text-github-text-muted">
                  Hover a heading, paragraph, list item or table row and press + to comment on it.
                </p>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Numbers the page's blocks and shows a + button beside the hovered one. Pressing it calls onAdd
 * with the block's number and its trimmed text, cut to 300 characters.
 */
function attachBlockComments(doc: Document, onAdd: (line: number, snapshot: string) => void) {
  const style = doc.createElement('style');
  style.textContent = frameStyle();
  doc.head.append(style);
  numberPlanBlocks(doc);

  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'difit-add';
  button.textContent = '+';
  button.title = 'Comment on this block';
  doc.body.append(button);

  let hovered: HTMLElement | null = null;
  let hideTimer: number | undefined;
  function hide() {
    button.style.display = 'none';
  }
  doc.addEventListener('mouseover', (event) => {
    window.clearTimeout(hideTimer);
    if (event.target === button) return;
    const block = (event.target as Element).closest<HTMLElement>('[data-difit-block]');
    // A short delay lets the pointer cross the gap between a block and its button.
    if (!block) {
      hideTimer = window.setTimeout(hide, 300);
      return;
    }
    hovered = block;
    const rect = block.getBoundingClientRect();
    button.style.display = 'block';
    button.style.top = `${rect.top}px`;
    button.style.left = `${Math.max(2, rect.left - 26)}px`;
  });
  doc.addEventListener('scroll', hide, true);
  button.addEventListener('click', () => {
    if (!hovered) return;
    onAdd(
      Number(hovered.dataset.difitBlock),
      (hovered.innerText || hovered.textContent || '').trim().slice(0, SNAPSHOT_LENGTH),
    );
  });
}

/** Builds the frame's style for the + button, commented blocks and the highlight, in the app's comment colours. */
function frameStyle(): string {
  const app = getComputedStyle(document.documentElement);
  function color(name: string, fallback: string): string {
    return app.getPropertyValue(name).trim() || fallback;
  }
  const accent = color('--color-yellow-btn-border', '#d4a72c');
  return `
    .difit-add { position: fixed; display: none; z-index: 2147483647; width: 22px; height: 22px;
      padding: 0; border-radius: 4px; cursor: pointer; font: 600 16px/20px system-ui, sans-serif;
      background: ${color('--color-yellow-btn-bg', '#fef3c7')}; color: ${color('--color-yellow-btn-text', '#92400e')};
      border: 1px solid ${accent}; }
    .difit-add:hover { transform: scale(1.1); }
    [data-difit-commented] { box-shadow: -6px 0 0 -2px ${accent}; }
    [data-difit-flash] { outline: 2px solid ${accent}; outline-offset: 2px; transition: outline-color 0.3s; }
  `;
}

/** Scrolls the page to a block and outlines it for a moment. If the block is missing, does nothing. */
function flashBlock(doc: Document, line: number) {
  const block = doc.querySelector<HTMLElement>(`[data-difit-block="${line}"]`);
  if (!block) return;
  block.scrollIntoView({ behavior: 'smooth', block: 'center' });
  block.setAttribute('data-difit-flash', '');
  window.setTimeout(() => block.removeAttribute('data-difit-flash'), 1500);
}

/** The block a thread points at. */
function threadLine(thread: CommentThread): number {
  return Array.isArray(thread.line) ? thread.line[0] : thread.line;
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
