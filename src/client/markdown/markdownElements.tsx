import type { ReactNode } from 'react';

import type { AppearanceSettings } from '../settings/appearanceSettings';
import { extractMarkdownText, isElementWithCodeProps, isSafeUrl } from './markdownUtils';

import { PrismSyntaxHighlighter } from '../syntax/PrismSyntaxHighlighter';

/** Elements that look the same in a comment and in a Markdown file. Type sizes differ, so each keeps its own text elements. */
export const sharedMarkdownElements = {
  a: ({ href, children }: { href?: string; children?: ReactNode }) => {
    const safeHref = href ?? '';
    if (!safeHref || !isSafeUrl(safeHref)) {
      return <span>{children}</span>;
    }
    const isExternal = safeHref.startsWith('http');
    return (
      <a
        href={safeHref}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noreferrer' : undefined}
        className="text-sky-400 hover:text-sky-300 underline underline-offset-4"
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }: { src?: string; alt?: string }) => {
    const safeSrc = src ?? '';
    if (!safeSrc || !isSafeUrl(safeSrc)) {
      return null;
    }
    return (
      <img
        src={safeSrc}
        alt={alt ?? ''}
        loading="lazy"
        className="max-w-full rounded border border-github-border"
      />
    );
  },
  thead: ({ children }: { children?: ReactNode }) => (
    <thead className="bg-github-bg-secondary">{children}</thead>
  ),
  tbody: ({ children }: { children?: ReactNode }) => <tbody>{children}</tbody>,
  tr: ({ children }: { children?: ReactNode }) => (
    <tr className="border-b border-github-border">{children}</tr>
  ),
};

/** Reads a fenced code block's language and text from what react-markdown puts in its `pre`. */
export function readCodeBlock(children: ReactNode) {
  const nodes = Array.isArray(children) ? children : [children];
  const codeElement = nodes.find(isElementWithCodeProps);
  const language = /language-(\S+)/.exec(codeElement?.props.className ?? '')?.[1];
  const code = extractMarkdownText(codeElement ?? children).replace(/\n$/, '');
  return { language, code };
}

/** A code block in the user's code colours. */
export function MarkdownCodeBlock({
  className,
  syntaxTheme,
  children,
}: {
  className: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  children?: ReactNode;
}) {
  const { language, code } = readCodeBlock(children);
  return (
    <pre className={className}>
      {code.trim() ? (
        <PrismSyntaxHighlighter
          code={code}
          language={language}
          syntaxTheme={syntaxTheme}
          className="font-mono text-github-text-primary"
        />
      ) : (
        children
      )}
    </pre>
  );
}
