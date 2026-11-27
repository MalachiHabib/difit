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

  return {
    type: value.type.trim(),
    source: value.source,
    ...(isNonEmptyString(value.title) ? { title: value.title.trim() } : {}),
  };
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
    return [{ type: 'mermaid', source: content }];
  }
  return parseWidgetJson(content);
}
