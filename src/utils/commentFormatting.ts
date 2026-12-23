import type { CommentThread, DiffSide } from '../types/diff';

import { hasSuggestionBlock, parseSuggestionBlocks } from './suggestionUtils.js';

function getLineInfo(line: number | number[]): string {
  return typeof line === 'number' ? `L${line}` : `L${line[0]}-L${line[1]}`;
}

/** The file path of a review comment that is not tied to any file. */
export const GENERAL_THREAD_PATH = 'general';

/** Returns true if the path belongs to a comment on a plan page, written as `plan:<page title>`. */
export function isPlanThreadPath(path: string): boolean {
  return path.startsWith('plan:');
}

/**
 * Formats a comment's location as file and line. If it is on a plan page, adds the block's text
 * below as a quote. If it is a general comment, returns "General".
 */
function formatCommentLocation(
  file: string,
  line: number | number[],
  side?: DiffSide,
  codeContent?: string,
): string {
  if (file === GENERAL_THREAD_PATH) return 'General';
  const filePath = file || '<unknown file>';
  const location = `${filePath}:${getLineInfo(line)}${side === 'old' ? ' (old)' : ''}`;
  if (!isPlanThreadPath(filePath) || !codeContent) return location;
  return `${location}\n${codeContent.replace(/^/gm, '> ')}`;
}

function formatCommentContent(body: string, codeContent?: string): string {
  if (hasSuggestionBlock(body)) {
    const suggestions = parseSuggestionBlocks(body);
    if (suggestions.length > 0) {
      let result = '';
      let lastIndex = 0;

      for (const suggestion of suggestions) {
        const textBefore = body.slice(lastIndex, suggestion.startIndex).trim();
        if (textBefore) {
          result += `${result ? '\n' : ''}${textBefore}`;
        }

        if (codeContent) {
          result += `${result ? '\n' : ''}ORIGINAL:\n\`\`\`\n${codeContent}\n\`\`\``;
        }
        result += `${result ? '\n' : ''}SUGGESTED:\n\`\`\`\n${suggestion.suggestedCode}\n\`\`\``;
        lastIndex = suggestion.endIndex;
      }

      const textAfter = body.slice(lastIndex).trim();
      if (textAfter) {
        result += `${result ? '\n' : ''}${textAfter}`;
      }

      return result;
    }
  }

  return body;
}

export function formatCommentThreadPrompt(thread: CommentThread): string {
  const sections: string[] = [
    formatCommentLocation(thread.file, thread.line, thread.side, thread.codeContent),
  ];

  thread.messages.forEach((message, index) => {
    if (index === 0) {
      sections.push(formatCommentContent(message.body, thread.codeContent));
      return;
    }

    const replyIndex = index;
    const authorLabel = message.author?.trim() || 'Unknown';
    sections.push(`Reply ${replyIndex} (${authorLabel})`);
    sections.push(formatCommentContent(message.body, thread.codeContent));
  });

  return sections.filter(Boolean).join('\n');
}

export function formatCommentsOutput(threads: CommentThread[]): string {
  const allPrompts = threads.map(formatCommentThreadPrompt).join('\n=====\n');

  return [
    '\n📝 Comments from review session:',
    '='.repeat(50),
    allPrompts,
    '='.repeat(50),
    `Total comments: ${threads.length}\n`,
  ].join('\n');
}
