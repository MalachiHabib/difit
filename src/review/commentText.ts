import { hasSuggestionBlock, parseSuggestionBlocks } from '../utils/suggestionUtils.js';

import { placeOf } from './comments.js';
import type { Comment } from './model.js';

/** Whether a path belongs to a comment on a plan page, written as `plan:<page title>`. */
export const isPlanPath = (path: string): boolean => path.startsWith('plan:');

/**
 * Formats a comment's place as file and line. On a plan page, adds the block's text below as a
 * quote. On the whole review, returns "General".
 */
function formatPlace({ on, code }: Comment): string {
  if (on === 'review') return 'General';
  const place = `${placeOf({ on })}${on.side === 'old' ? ' (old)' : ''}`;
  return isPlanPath(on.file) && code ? `${place}\n${code.replace(/^/gm, '> ')}` : place;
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

/** Formats one comment for the agent: its place, what it says, and the replies. */
export const formatComment = (comment: Comment): string =>
  [
    formatPlace(comment),
    ...comment.messages.flatMap(({ author, body }, index) => [
      ...(index > 0 ? [`Reply ${index} (${author?.trim() || 'Unknown'})`] : []),
      formatCommentContent(body, comment.code),
    ]),
  ].join('\n');

export const formatCommentsOutput = (comments: Comment[]): string =>
  [
    '\n📝 Comments from review session:',
    '='.repeat(50),
    comments.map(formatComment).join('\n=====\n'),
    '='.repeat(50),
    `Total comments: ${comments.length}\n`,
  ].join('\n');
