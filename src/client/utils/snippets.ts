import type { LookSpot } from '../../review/model';

export type BodyPart = { type: 'text'; content: string } | ({ type: 'code' } & LookSpot);

const REFERENCE = /^\s*`?([\w@./()[\]-]+\.\w+):L?(\d+)(?:-L?(\d+))?`?\s*$/;

/** Splits a message where a line is only a place in the code, like `src/app.ts:4-9`, so the page can draw that code. Fenced blocks stay as they are. */
export function splitSnippets(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let text: string[] = [];
  let isFenced = false;
  const flush = () => {
    if (text.some((line) => line.trim())) parts.push({ type: 'text', content: text.join('\n') });
    text = [];
  };
  for (const line of body.split('\n')) {
    if (/^\s*(?:```|~~~)/.test(line)) isFenced = !isFenced;
    const [, file, from, to] = (!isFenced && REFERENCE.exec(line)) || [];
    if (!file || !from) {
      text.push(line);
      continue;
    }
    flush();
    const start = Number(from);
    parts.push({ type: 'code', file, start, end: Math.max(start, Number(to ?? from)) });
  }
  flush();
  return parts;
}
