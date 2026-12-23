import { ArrowLeft } from 'lucide-react';
import { useEffect, type ComponentProps, type ReactNode, type RefObject } from 'react';

import type { AppearanceSettings } from '../settings/appearanceSettings';

export type SyntaxTheme = AppearanceSettings['syntaxTheme'];

const TONES = {
  main: 'bg-github-accent text-white',
  look: 'bg-[#8957e5] text-white',
  plain: 'bg-github-bg-tertiary text-github-text-primary',
};

/** The only kind of button on a phone: full width, one thumb high. */
export function BigButton({
  tone = 'plain',
  className = '',
  ...props
}: ComponentProps<'button'> & { tone?: keyof typeof TONES }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-semibold active:opacity-80 disabled:opacity-40 ${TONES[tone]} ${className}`}
    />
  );
}

/** A big block. With `onClick`, all of it is the target. */
export function Block({
  onClick,
  className = '',
  children,
}: {
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const look = `block w-full rounded-2xl bg-github-bg-secondary p-4 text-left text-base text-github-text-primary ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${look} active:opacity-80`}>
      {children}
    </button>
  ) : (
    <div className={look}>{children}</div>
  );
}

/** A screen: a title with a way back, content that scrolls, and what to do next under the thumb. */
export function Screen({
  title,
  subtitle,
  onBack,
  action,
  progress,
  scrollRef,
  footer,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  /** Goes at the end of the title row. */
  action?: ReactNode;
  /** How far along you are, 0 to 1. */
  progress?: number;
  /** Passed for a long page of code, which then goes from edge to edge. */
  scrollRef?: RefObject<HTMLElement | null>;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-github-bg-primary">
      <header className="flex min-h-16 shrink-0 items-center gap-2 px-4 pt-[env(safe-area-inset-top)]">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="-ml-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-github-text-primary active:bg-github-bg-tertiary"
          >
            <ArrowLeft size={24} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold text-github-text-primary">{title}</h1>
          {subtitle && <p className="truncate text-sm text-github-text-muted">{subtitle}</p>}
        </div>
        {action}
      </header>
      {progress !== undefined && (
        <div className="mx-4 mb-3 h-1.5 shrink-0 overflow-hidden rounded-full bg-github-bg-tertiary">
          <div
            className="h-full rounded-full bg-github-accent transition-[width]"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
      <main
        ref={scrollRef}
        className={`min-h-0 flex-1 overflow-y-auto pb-6 ${scrollRef ? '' : 'space-y-3 px-4'}`}
      >
        {children}
      </main>
      {footer && (
        <footer className="shrink-0 space-y-2 border-t border-github-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {footer}
        </footer>
      )}
    </div>
  );
}

/** A panel that comes up from the bottom. Tapping outside or Escape puts it away. */
export function Sheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 !m-0 flex flex-col justify-end">
      <button type="button" aria-label="Close" onClick={onClose} className="flex-1 bg-black/50" />
      <section
        role="dialog"
        aria-label={label}
        className="-mt-4 max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-3xl bg-github-bg-primary p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {children}
      </section>
    </div>
  );
}

/** Text to write in. 16px, or iOS zooms the page. */
export function BigText(props: ComponentProps<'textarea'>) {
  return (
    <textarea
      rows={3}
      {...props}
      className="w-full rounded-2xl border border-github-border bg-github-bg-primary p-4 text-base leading-6 text-github-text-primary focus:border-github-accent focus:outline-none"
    />
  );
}
