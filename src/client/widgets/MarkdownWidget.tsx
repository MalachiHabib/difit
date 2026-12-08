import { CommentBodyRenderer } from '../components/CommentBodyRenderer';

import type { WidgetProps } from './registry';

/** Renders a markdown page, with code blocks in the user's code colours, for pseudocode and design notes. */
export function MarkdownWidget({ source, fullscreen, syntaxTheme }: WidgetProps) {
  return (
    <div className={`overflow-auto ${fullscreen ? 'h-full' : 'max-h-[70vh]'}`}>
      {/* Comment-sized type is too small for a page, so headings, text and code are scaled up here. */}
      <div className="mx-auto max-w-4xl px-8 py-6 text-[15px] leading-relaxed text-github-text-primary [&_h1]:mb-3 [&_h1]:text-2xl [&_h2]:mb-3 [&_h2]:mt-2 [&_h2]:text-lg [&_hr]:my-8 [&_li]:my-1 [&_ol]:my-3 [&_p]:my-3 [&_pre]:my-3 [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:leading-6">
        <CommentBodyRenderer body={source} syntaxTheme={syntaxTheme} />
      </div>
    </div>
  );
}
