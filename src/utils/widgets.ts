import type { ReviewWidget } from '../types/diff.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeWidget(value: unknown): ReviewWidget {
  if (!isRecord(value)) {
    throw new Error('Invalid --widget value: expected an object');
  }
  if (!isNonEmptyString(value.type)) {
    throw new Error('Invalid --widget field: type');
  }
  if (!isNonEmptyString(value.source)) {
    throw new Error('Invalid --widget field: source');
  }
  if (value.title !== undefined && typeof value.title !== 'string') {
    throw new Error('Invalid --widget field: title');
  }

  const type = value.type.trim();
  const lifted = type === 'mermaid' ? liftFrontMatterTitle(value.source) : { source: value.source };
  const title = isNonEmptyString(value.title) ? value.title.trim() : lifted.title;

  return { type, source: lifted.source, ...(title ? { title } : {}) };
}

/**
 * Moves a Mermaid front matter `title:` out of the diagram text, so the overview tab shows it once.
 * If there is no front matter title, returns the source unchanged.
 */
function liftFrontMatterTitle(source: string): { title?: string; source: string } {
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!frontMatter?.[1]) return { source };

  const lines = frontMatter[1].split(/\r?\n/);
  const titleIndex = lines.findIndex((line) => /^title:\s*\S/.test(line));
  const titleLine = lines[titleIndex];
  if (titleLine === undefined) return { source };

  const title = titleLine
    .replace(/^title:\s*/, '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
  lines.splice(titleIndex, 1);
  const rest = source.slice(frontMatter[0].length);
  const keptFrontMatter = lines.some((line) => line.trim())
    ? `---\n${lines.join('\n')}\n---\n`
    : '';
  return { title, source: keptFrontMatter + rest };
}

function parseWidgetJson(value: string): ReviewWidget[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Invalid --widget JSON');
  }
  return Array.isArray(parsed) ? parsed.map(normalizeWidget) : [normalizeWidget(parsed)];
}

/** Parses `--widget` JSON values, each a widget object or an array of them. If any value is invalid, throws. */
export function parseWidgetOptions(values: string[]): ReviewWidget[] {
  return values.flatMap(parseWidgetJson);
}

/** Parses a widget file's content: raw Mermaid for `.mmd` or `.mermaid`, otherwise widget JSON. If the content is invalid, throws. */
export function parseWidgetFile(path: string, content: string): ReviewWidget[] {
  if (/\.(mmd|mermaid)$/i.test(path)) {
    if (!content.trim()) {
      throw new Error('Mermaid file is empty');
    }
    return [{ ...normalizeWidget({ type: 'mermaid', source: content }), file: { path, content } }];
  }
  return parseWidgetJson(content);
}
