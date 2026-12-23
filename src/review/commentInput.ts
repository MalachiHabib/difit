import { WHOLE_REVIEW } from './comments.js';
import { type Comment, ReviewError } from './model.js';

/** A comment or a reply to add, once its JSON has been checked. */
export type NewComment = {
  isReply: boolean;
  id?: string;
  /** The comment to reply to, for when several share a place. */
  threadId?: string;
  on?: Comment['on'];
  body: string;
  author?: string;
  at?: string;
  code?: string;
};

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isLine = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0;

function fail(field: string): never {
  throw new ReviewError('invalid', `Invalid comment import field: ${field}`);
}

function optionalText(value: unknown, field: string): string | undefined {
  if (value !== undefined && typeof value !== 'string') fail(field);
  return value;
}

function parsePlace(filePath: unknown, position: unknown): Comment['on'] {
  if (typeof filePath !== 'string' || !filePath.trim()) fail('filePath');
  if (!isRecord(position)) fail('position');
  const { side, line } = position;
  if (side !== 'old' && side !== 'new') fail('position.side');
  const { start, end } = isRecord(line) ? line : { start: line, end: line };
  if (!isLine(start) || !isLine(end) || start > end) fail('position.line');
  return filePath === WHOLE_REVIEW ? 'review' : { file: filePath, side, start, end };
}

function parseComment(value: unknown): NewComment {
  if (!isRecord(value)) throw new ReviewError('invalid', 'Comment import must be an object');
  const { type, body, createdAt, codeSnapshot } = value;
  if (type !== 'thread' && type !== 'reply') fail('type');
  if (typeof body !== 'string' || !body.trim()) fail('body');
  const at = optionalText(createdAt, 'createdAt');
  if (at !== undefined && Number.isNaN(Date.parse(at))) fail('createdAt');
  const threadId = optionalText(value.threadId, 'threadId');
  if (codeSnapshot !== undefined && !isRecord(codeSnapshot)) fail('codeSnapshot');
  const isReply = type === 'reply';
  return {
    isReply,
    id: optionalText(value.id, 'id'),
    threadId,
    on: isReply && threadId ? undefined : parsePlace(value.filePath, value.position),
    body: body.trim(),
    author: optionalText(value.author, 'author'),
    at,
    code: optionalText(codeSnapshot?.content, 'codeSnapshot'),
  };
}

/**
 * Checks comments given as JSON, one or a list. This is the format of `reins comment add` and of
 * the page's own calls. If something is wrong, throws and names the field.
 */
export const parseComments = (input: unknown): NewComment[] =>
  (Array.isArray(input) ? input : [input]).map(parseComment);
